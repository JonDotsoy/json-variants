// Compilador de tablas: carga de CSV y Excel, dimensiones en el encabezado y entidad resultante.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { serve, launch } from "./helpers.mjs";

let srv, b;
before(async () => ((srv = await serve()), (b = await launch())));
after(async () => (await b.browser.close(), await srv.close()));

const fixture = fileURLToPath(new URL("./fixtures/tazas.xlsx", import.meta.url));
const openCompiler = async (lang = "es") => {
  await b.page.goto(`${srv.base}/${lang}/compiler/`);
  await b.page.waitForSelector(".cp-drop");
};
const upload = async (name, content) => {
  await b.page.setInputFiles("input[type=file]", { name, mimeType: "text/csv", buffer: Buffer.from(content) });
  await b.page.waitForFunction((n) => document.querySelector(".cp-drop strong")?.textContent === n, name);
};
const toggle = (key) => b.page.click(`.cp-table th button[data-key="${key}"]`);
const pressed = () => b.page.$$eval(".cp-table th button[aria-pressed=true]", (all) => all.map((x) => x.dataset.key));
const entity = async () => JSON.parse(await b.page.textContent(".cp-json"));

test("arrastrar y soltar un CSV, y cambiar las dimensiones desde el encabezado", async () => {
  await openCompiler();
  const data = await b.page.evaluateHandle(() => {
    const dt = new DataTransfer();
    dt.items.add(new File(["sabor,envase,precio\nmenta,caja,100\nmenta,bolsa,80\nlimon,caja,100\nlimon,bolsa,80\n"], "te-verde.csv", { type: "text/csv" }));
    return dt;
  });
  await b.page.dispatchEvent("body", "dragover", { dataTransfer: data });
  assert.equal(await b.page.locator(".cp-drop.over").count(), 1);
  await b.page.dispatchEvent("body", "drop", { dataTransfer: data });
  await b.page.waitForSelector(".cp-table");
  assert.equal(await b.page.locator(".cp-drop.over").count(), 0);

  // Ninguna columna tiene un nombre conocido: pide elegir.
  assert.deepEqual(await pressed(), []);
  assert.match(await b.page.textContent(".cp-notice"), /Elige al menos una dimensión/);

  // Con una sola dimensión hay dos filas para «menta» y dice cuáles, por su línea en el archivo.
  await toggle("sabor");
  assert.match(await b.page.textContent(".cp-notice.warn"), /filas 2 y 3 .*«envase»/);
  assert.equal(await b.page.locator(".cp-table tr.conflict").count(), 2);

  await toggle("envase");
  assert.deepEqual(await entity(), {
    kind: "json-variants/entity",
    id: "te-verde",
    defaults: { precio: 100 },
    overrides: [{ when: { envase: "bolsa" }, values: { precio: 80 } }],
  });
  await toggle("envase");
  assert.equal(await b.page.locator(".cp-json").count(), 0);
});

test("Excel: elige la hoja, respeta los tipos y ajusta los nombres al formato", async () => {
  await openCompiler();
  await b.page.setInputFiles("input[type=file]", fixture);
  await b.page.waitForSelector(".cp-table");
  // La hoja sin filas no aparece.
  assert.deepEqual(await b.page.$$eval(".cp-field select option", (o) => o.map((x) => x.textContent)), ["Tazas", "Planes"]);
  assert.deepEqual(await pressed(), ["Color", "Tamano"]);
  assert.deepEqual(await entity(), {
    kind: "json-variants/entity",
    id: "tazas",
    defaults: { Precio_base: 5990, Desde: "2026-12-24", Activo: true },
    overrides: [{ when: { Tamano: "Extra-grande" }, values: { Precio_base: 7490 } }],
  });
  assert.match(await b.page.textContent(".cp-renames"), /Azul marino → Azul-marino/);

  await b.page.selectOption(".cp-field select", { label: "Planes" });
  await toggle("plan");
  assert.deepEqual((await entity()).defaults, { gigas: 50 });
});

test("CSV de Excel en español: punto y coma, windows-1252, números y códigos con ceros", async () => {
  await openCompiler();
  const text = "talla;título;código;precio;miles;peso\r\nS;Polerón;007;9990;9.990;1.5\r\nM;Polerón;008;10990;10.990;2\r\n";
  await upload("poleron.csv", Buffer.from(text, "latin1"));
  assert.deepEqual((await entity()).defaults, { titulo: "Polerón", codigo: "007", precio: 9990, miles: "9.990", peso: 1.5 });
});

test("descarga el JSON y lo abre en el editor con sus dimensiones", async () => {
  await openCompiler();
  await b.page.getByRole("button", { name: "Polera", exact: true }).click();
  await b.page.fill(".cp-field input", "mi-polera");
  const expected = await entity();
  assert.equal(expected.id, "mi-polera");
  const [download] = await Promise.all([b.page.waitForEvent("download"), b.page.getByRole("button", { name: "Descargar JSON" }).click()]);
  assert.equal(download.suggestedFilename(), "mi-polera.json");
  assert.deepEqual(JSON.parse(await readFile(await download.path(), "utf8")), expected);

  await b.page.getByRole("link", { name: "Abrir en el editor" }).click();
  await b.page.waitForSelector(".oe-tabs");
  await b.page.click("#oe-t-variations");
  await b.page.waitForSelector(".oe-table");
  assert.equal(await b.page.locator(".editor-source.bad, .oe-errors").count(), 0);
});

test("el ejemplo de Shopify abre con sus opciones marcadas y todas sus variantes", async () => {
  await openCompiler();
  await b.page.getByRole("button", { name: "Botas de Shopify" }).click();
  // option3 está vacía en todas las variantes: no se marca.
  assert.deepEqual(await pressed(), ["option1", "option2"]);
  assert.equal(await b.page.locator(".cp-table tbody tr").count(), 6);
  const { defaults, overrides } = await entity();
  assert.equal(defaults.price, 11900);
  assert.equal(defaults.available, true);
  assert.deepEqual(overrides[0], { when: { option1: "white" }, values: { price: 13900, compare_at_price: 24900 } });
  assert.match(await b.page.getByRole("link", { name: /datos de prueba de Shopify/ }).getAttribute("href"), /Shopify\/liquid/);
});

test("un archivo que no se puede leer muestra un error y conserva la tabla", async () => {
  await openCompiler();
  await upload("a.csv", "talla,precio\nS,1\n");
  await b.page.setInputFiles("input[type=file]", { name: "foto.png", mimeType: "image/png", buffer: Buffer.from("x") });
  await b.page.waitForSelector(".cp-notice.bad");
  assert.match(await b.page.textContent(".cp-notice.bad"), /foto\.png.*\.csv o \.xlsx/);
  await b.page.setInputFiles("input[type=file]", { name: "roto.xlsx", mimeType: "x", buffer: Buffer.from("no es zip") });
  await b.page.waitForFunction(() => /roto\.xlsx.*dañado/.test(document.querySelector(".cp-notice.bad")?.textContent));
  assert.equal(await b.page.locator(".cp-table").count(), 1);
});

test("en inglés, desde la página principal y sin desbordar en un celular", async () => {
  await b.page.goto(`${srv.base}/en/`);
  await b.page.locator("#compilar a.button").click();
  await b.page.setViewportSize({ width: 390, height: 844 });
  await b.page.getByRole("button", { name: "T-shirt" }).click();
  assert.deepEqual(await pressed(), ["color", "size"]);
  assert.equal(await b.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
});

test("sin errores de JavaScript", () => assert.deepEqual(b.errors, []));
