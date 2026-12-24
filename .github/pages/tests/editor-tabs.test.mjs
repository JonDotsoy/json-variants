// Pestañas Dimensiones, Variaciones y JSON, perfiles, enlace copiado y vista móvil.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { serve, launch, openEditor, tab, pick, dimensionsDoc, entityDoc, withDocs } from "./helpers.mjs";

let srv, b;
before(async () => ((srv = await serve()), (b = await launch({ permissions: ["clipboard-read", "clipboard-write"] }))));
after(async () => (await b.browser.close(), await srv.close()));

test("Dimensiones: el resumen cuenta las variaciones y la clave se valida", async () => {
  await openEditor(b.page, srv.base);
  assert.equal(await b.page.locator(".oe-big").textContent(), "512");
  assert.match(await b.page.textContent(".oe-summary"), /2 × 2 × 16 × 8 = 512/);
  const key = b.page.locator(".oe-card").first().locator("input[type=text]").first();
  await key.fill("1 mala");
  await key.blur();
  assert.equal(await b.page.locator(".oe-card [role=alert]").count() > 0, true);
});

test("Dimensiones: agregar una dimensión actualiza el resumen y el JSON", async () => {
  await openEditor(b.page, srv.base, withDocs(dimensionsDoc(), entityDoc()));
  assert.equal(await b.page.locator(".oe-big").textContent(), "3");
  await b.page.locator(".oe-card").first().locator(".oe-switch").click(); // title/price no son dimensiones: la primera tarjeta pasa a dimensión
  await tab(b.page, "json");
  const doc = JSON.parse(await b.page.locator(".oe-json pre").nth(1).textContent());
  assert.deepEqual(doc.dimensions.map((d) => d.key), ["title", "size", "extra_price"]);
});

test("Dimensiones: cambiar la operación de una propiedad agrega o quita su dimensión", async () => {
  await openEditor(b.page, srv.base, withDocs(dimensionsDoc(), entityDoc()));
  const operation = (i) => b.page.locator(".oe-card").nth(i).locator("select").nth(1);
  assert.equal(await operation(2).inputValue(), "push");
  await operation(1).selectOption("push");
  await operation(2).selectOption("override");
  await tab(b.page, "json");
  const doc = JSON.parse(await b.page.locator(".oe-json pre").nth(1).textContent());
  assert.deepEqual(doc.dimensions.filter((d) => d.operation), [{ key: "price", operation: "push" }]);
});

test("Variaciones: filtros multi-selección, solo cambios y «Editar» lleva a Entrada", async () => {
  await openEditor(b.page, srv.base, withDocs(dimensionsDoc(), entityDoc()));
  await tab(b.page, "variations");
  assert.equal(await b.page.locator(".oe-table tbody tr").count(), 3);
  await b.page.locator(".oe-filter").getByRole("button", { name: "L", exact: true }).click();
  assert.equal(await b.page.locator(".oe-table tbody tr").count(), 1);
  await b.page.locator(".oe-filter").getByRole("button", { name: "XL", exact: true }).click();
  assert.equal(await b.page.locator(".oe-table tbody tr").count(), 2);
  await b.page.locator(".oe-table tbody tr", { hasText: "Cup20" }).getByRole("button").click();
  await b.page.waitForSelector("#oe-p-entry");
  await b.page.click(".oe-picker-bar");
  assert.match(await b.page.textContent(".oe-when"), /"size":"l"/);
});

test("JSON: muestra «Sin problemas», líneas y tamaño, y copia al portapapeles", async () => {
  await openEditor(b.page, srv.base);
  await tab(b.page, "json");
  assert.match(await b.page.textContent(".oe-ok"), /Sin problemas/);
  assert.match(await b.page.locator(".oe-json-head .oe-muted").first().textContent(), /líneas · [\d.,]+ (B|KB|MB)/);
  await b.page.locator(".oe-json-head .oe-btn").first().click();
  const copied = JSON.parse(await b.page.evaluate(() => navigator.clipboard.readText()));
  assert.equal(copied.kind, "json-variants/entity"); // el primer bloque es Entry JSON
});

test("JSON: un id de dimensiones inválido es un error", async () => {
  await openEditor(b.page, srv.base, withDocs(dimensionsDoc({ id: "1 mala" }), entityDoc()));
  await tab(b.page, "json");
  assert.equal(await b.page.locator(".oe-errors").count(), 1);
});

test("cambiar de perfil reemplaza los documentos", async () => {
  await openEditor(b.page, srv.base);
  await b.page.locator(".oe-profiles").getByRole("button", { name: "Vacío" }).click();
  await b.page.waitForFunction(() => document.querySelector(".oe-profiles .oe-chip[aria-pressed=true]")?.textContent === "Vacío");
  assert.match(await b.page.textContent(".oe-summary"), /Sin dimensiones/);
});

test("«Copiar enlace» arma una URL que reabre los mismos documentos", async () => {
  await openEditor(b.page, srv.base);
  await tab(b.page, "entry");
  await pick(b.page, "Doble");
  await b.page.getByRole("button", { name: /Copiar enlace/ }).click();
  const link = await b.page.evaluate(() => navigator.clipboard.readText());
  assert.match(link, /\?dimensions=.*&entry=/);
  await b.page.goto(link.replace(/^https?:\/\/[^/]+/, srv.base));
  await b.page.waitForSelector(".oe-tabs");
  assert.match(await b.page.textContent(".editor-source"), /Cargado desde la URL/);
  await tab(b.page, "json");
  assert.equal(JSON.parse(await b.page.locator(".oe-json pre").nth(1).textContent()).id, "hamburguesa");
});

test("teclado: las flechas cambian de pestaña", async () => {
  await openEditor(b.page, srv.base);
  await b.page.focus("#oe-t-dimensions");
  await b.page.keyboard.press("ArrowRight");
  await b.page.waitForSelector("#oe-t-entry[aria-selected=true]");
});

test("inglés: la página /en/editor/ está traducida", async () => {
  await openEditor(b.page, srv.base, "/en/editor/");
  assert.deepEqual(await b.page.$$eval(".oe-tabs [role=tab]", (a) => a.map((x) => x.textContent.replace(/^\d · /, ""))), ["Dimensions", "Entry", "Output", "Variations", "JSON"]);
});

test("móvil: sin desborde horizontal y con selector sticky", async () => {
  const m = await launch({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true });
  try {
    await openEditor(m.page, srv.base, "/es/editor/?profile=polera");
    assert.ok((await m.page.evaluate(() => document.documentElement.scrollWidth)) <= 390);
    await tab(m.page, "entry");
    assert.equal(await m.page.locator(".oe-picker").evaluate((el) => getComputedStyle(el).position), "sticky");
    assert.deepEqual(m.errors, []);
  } finally {
    await m.browser.close();
  }
});

test("móvil: la barra de pestañas no se mueve en vertical y muestra la pestaña activa", async () => {
  const m = await launch({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true });
  const visible = (id) =>
    m.page.waitForFunction((i) => {
      const [bar, el] = [".oe-tabs", `#oe-t-${i}`].map((s) => document.querySelector(s).getBoundingClientRect());
      return el.left >= bar.left - 1 && el.right <= bar.right + 1;
    }, id);
  try {
    await openEditor(m.page, srv.base);
    assert.equal(await m.page.locator(".oe-tabs").evaluate((el) => ((el.scrollTop = 50), el.scrollTop + el.scrollHeight - el.clientHeight)), 0);
    // Un clic desde código no desplaza la barra por sí solo, a diferencia del de Playwright.
    for (const id of ["variations", "json", "dimensions"]) {
      await m.page.locator(`#oe-t-${id}`).evaluate((el) => el.click());
      await visible(id);
    }
    assert.equal(await m.page.evaluate(() => scrollY), 0);
    assert.deepEqual(m.errors, []);
  } finally {
    await m.browser.close();
  }
});

test("sin errores de JavaScript", () => assert.deepEqual(b.errors, []));
