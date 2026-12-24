// Pestañas Entrada y Output: selector de dimensiones, modo default, overrides, valores extra y cálculo.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { serve, launch, openEditor, tab, pick, dimensionsDoc, entityDoc, withDocs } from "./helpers.mjs";

let srv, b;
before(async () => ((srv = await serve()), (b = await launch())));
after(async () => (await b.browser.close(), await srv.close()));
const reload = async (path) => (await openEditor(b.page, srv.base, path), await tab(b.page, "entry"));
const output = async () => (await tab(b.page, "output"), JSON.parse(await b.page.locator(".oe-json pre").first().textContent()));

test("sin opciones elegidas es modo default y el output son los defaults", async () => {
  await reload(withDocs(dimensionsDoc(), entityDoc()));
  assert.match(await b.page.textContent(".oe-picker-bar"), /default/);
  assert.match(await b.page.textContent(".oe-notice"), /Modo default/);
  assert.deepEqual(await output(), { title: "Cup", price: 10, extra_price: [0] });
});

test("elegir una opción aplica el override y el resultado se calcula con json-variants", async () => {
  await reload(withDocs(dimensionsDoc(), entityDoc()));
  await pick(b.page, "L");
  assert.match(await b.page.textContent(".oe-when"), /"size":"l"/);
  assert.deepEqual(await output(), { title: "Cup", price: 20, extra_price: [0, 5] }); // price sobrescribe, extra_price agrega
});

test("la hamburguesa doble con queso sobrescribe el factor y agrega el extra", async () => {
  await reload("/es/editor/");
  await pick(b.page, "Doble", "Queso cheddar");
  const out = await output();
  assert.equal(out.precio_base, 6990);
  assert.equal(out.factor_precio, 1.5);
  assert.deepEqual(out.precio_extras, [0, 790]);
  assert.deepEqual(out.calorias_extras, [0, 110]);
});

test("se puede volver a default aunque la dimensión tenga min 1", async () => {
  await reload("/es/editor/");
  await pick(b.page, "Doble");
  await b.page.getByRole("button", { name: "Volver a default" }).click();
  assert.match(await b.page.textContent(".oe-when"), /modo default/);
});

test("editar un valor en una selección crea un override y «hereda» muestra el default", async () => {
  await reload(withDocs(dimensionsDoc(), entityDoc()));
  await pick(b.page, "XL");
  const row = b.page.locator(".oe-row", { has: b.page.getByText("price", { exact: true }) });
  assert.match(await row.textContent(), /hereda/);
  await row.getByRole("button", { name: /Sobrescribir|Override/ }).click();
  await row.locator("input").first().fill("99");
  assert.deepEqual(await output(), { title: "Cup", price: 99, extra_price: [0] });
  await tab(b.page, "json");
  const entity = JSON.parse(await b.page.locator(".oe-json pre").first().textContent());
  assert.deepEqual(entity.overrides.find((o) => o.when.size === "xl").values, { price: 99 });
});

test("en una propiedad con push se agrega un valor y el resultado es una lista", async () => {
  await reload(withDocs(dimensionsDoc(), entityDoc()));
  await pick(b.page, "XL");
  const row = b.page.locator(".oe-row", { hasText: "extra_price" });
  assert.equal(await row.locator(".oe-type").last().textContent(), "push");
  await row.getByRole("button", { name: "Agregar valor" }).click();
  await row.locator("input").first().fill("7");
  assert.match(await row.textContent(), /resultado: \[0,7\]/);
  assert.deepEqual((await output()).extra_price, [0, 7]);
});

test("un valor extra fuera de las opciones es warning, no error", async () => {
  await reload(withDocs(dimensionsDoc(), entityDoc()));
  await b.page.click(".oe-picker-bar");
  await b.page.locator(".oe-add input[type=text]").first().fill("xxl");
  await b.page.locator(".oe-add").first().getByRole("button").last().click();
  assert.match(await b.page.textContent(".oe-notice.warn"), /xxl/);
  await tab(b.page, "json");
  assert.equal(await b.page.locator(".oe-errors").count(), 0);
});

test("la preview infiere el tipo y muestra título y precio", async () => {
  await reload("/es/editor/");
  await tab(b.page, "output");
  const pv = b.page.locator(".pv");
  assert.match(await pv.locator(".pv-kind").textContent(), /comida/);
  assert.equal(await pv.locator(".pv-title").textContent(), "Hamburguesa clásica");
  assert.match(await pv.locator(".pv-price").textContent(), /8\.318/);
});

test("la preview muestra si la variación está disponible según available o disponible", async () => {
  await openEditor(b.page, srv.base, "/es/editor/?profile=shopify");
  await tab(b.page, "output");
  assert.equal(await b.page.textContent(".pv-avail"), "Disponible");
  assert.match(await b.page.textContent(".pv-note"), /disponibilidad ← available/);
  await pick(b.page, "white", "44");
  await b.page.waitForFunction(() => document.querySelector(".pv-avail")?.textContent === "No disponible");
  assert.equal(await b.page.locator(".pv-card.off").count(), 1);

  const show = async (values) => {
    await openEditor(b.page, srv.base, withDocs(dimensionsDoc(), entityDoc({ defaults: { title: "Taza", ...values }, overrides: [] })));
    await tab(b.page, "output");
    return b.page.$$eval(".pv-avail", (all) => all.map((x) => x.textContent));
  };
  assert.deepEqual(await show({ disponible: false }), ["No disponible"]);
  // Sin la propiedad, o con un valor que no es sí o no, la tarjeta no dice nada.
  assert.deepEqual(await show({}), []);
  assert.deepEqual(await show({ available: "2026-12-31" }), []);
});

test("la tarjeta infiere el IVA y muestra el total", async () => {
  await openEditor(b.page, srv.base, "/es/editor/?profile=hamburguesa");
  await tab(b.page, "output");
  const card = b.page.locator(".pv-card");
  const text = (sel) => card.locator(sel).textContent();
  assert.match(await text(".pv-tax"), /IVA incluido \(19\s?%\) · neto \$6\.990/);
  // El ejemplo de la documentación: doble, Argentina, tocino y queso = 12.565 neto, 15.203,65 con IVA.
  for (const name of ["Doble", "Argentina", "Tocino", "Queso cheddar"]) await card.getByRole("button", { name }).click();
  assert.match(await text(".pv-price"), /15\.204/);
  assert.match(await text(".pv-tax"), /\(21\s?%\) · neto \$12\.565/);
  assert.match(await b.page.textContent(".pv-note"), /IVA ← iva/);

  const show = async (values) => {
    await openEditor(b.page, srv.base, withDocs(dimensionsDoc(), entityDoc({ defaults: { title: "Taza", ...values }, overrides: [] })));
    await tab(b.page, "output");
    return [(await text(".pv-price")).replace(/\D/g, ""), await card.locator(".pv-tax").count()];
  };
  assert.deepEqual(await show({ price: 1000, vat: 19 }), ["1190", 1]);
  assert.deepEqual(await show({ price: 1000 }), ["1000", 0]);
  assert.deepEqual(await show({ price: 1000, iva: "exento" }), ["1000", 0]);
});

test("la variación se elige en la misma tarjeta y queda sincronizada con el selector", async () => {
  await openEditor(b.page, srv.base, "/es/editor/?profile=shopify");
  await tab(b.page, "output");
  const card = b.page.locator(".pv-card");
  const option = (name) => card.getByRole("button", { name });
  // Sin elegir nada, se ven marcadas las opciones por defecto.
  assert.deepEqual(await card.locator(".pv-opt[aria-pressed=true] > span:first-of-type").allTextContents(), ["black", "42"]);
  await option("white").click();
  // El título solo existe para la combinación completa: la talla sin elegir usa su valor por defecto.
  assert.equal(await card.locator(".pv-title").textContent(), "white / 42");
  assert.match(await card.locator(".pv-price").textContent(), /13\.900/);
  assert.match(await b.page.textContent(".oe-picker-bar"), /Color: white/);
  // Con «white», la talla 44 no está disponible: se marca, pero se puede ver.
  assert.deepEqual(await card.locator(".pv-opt.na").evaluateAll((all) => all.map((x) => x.querySelector("span").textContent)), ["44"]);
  await option("44").click();
  assert.equal(await card.locator(".pv-title").textContent(), "white / 44");
  assert.equal(await card.locator(".pv-avail").textContent(), "No disponible");
  await option("black").click();
  assert.equal(await card.locator(".pv-title").textContent(), "black / 44");
  assert.equal(await card.locator(".pv-avail").textContent(), "Disponible");
  await option("black").click();
  assert.equal(await card.locator(".pv-title").textContent(), "black / 44");
});

test("la tarjeta muestra el color de cada opción, las apagadas y lo agotado por stock", async () => {
  await openEditor(b.page, srv.base, "/es/editor/?profile=polera");
  await tab(b.page, "output");
  const card = b.page.locator(".pv-card");
  const group = (name) => card.getByRole("group", { name });
  assert.equal(await group("Color").locator(".pv-dot").count(), 3);
  assert.equal(await group("Talla").locator(".pv-dot").count(), 0);
  assert.equal(await group("Talla").getByRole("button", { name: "XXL" }).isDisabled(), true);
  await group("Color").getByRole("button", { name: "Negro" }).click();
  await group("Talla").getByRole("button", { name: /^S/ }).click();
  assert.equal(await card.locator(".pv-avail").textContent(), "Agotado");
});

test("la tarjeta compacta resume la variación sin dejar cambiarla", async () => {
  await openEditor(b.page, srv.base, "/es/editor/?profile=shopify");
  await tab(b.page, "output");
  const card = b.page.locator(".pv-card");
  const format = (name) => b.page.locator(".pv-format").getByRole("button", { name });
  assert.equal(await format("Completa").getAttribute("aria-pressed"), "true");
  await card.getByRole("button", { name: "white" }).click();
  await format("Compacta").click();
  assert.equal(await card.getByRole("button").count(), 0);
  assert.deepEqual(await card.locator(".pv-chip").allTextContents(), ["white", "42"]);
  assert.match(await card.locator(".pv-price").textContent(), /13\.900/);
  // El formato se conserva al cambiar de pestaña.
  await tab(b.page, "entry");
  await tab(b.page, "output");
  assert.equal(await card.getByRole("button").count(), 0);
  await format("Completa").click();
  assert.equal(await card.getByRole("button", { name: "white" }).getAttribute("aria-pressed"), "true");
});

test("en la tarjeta, una dimensión con varias opciones respeta su máximo", async () => {
  await openEditor(b.page, srv.base, withDocs(
    dimensionsDoc({ dimensions: [{ key: "extras", label: "Extras", min: 0, max: 2, options: ["a", "b", "c"].map((v) => ({ value: v, label: v })) }] }),
    entityDoc({ defaults: { title: "Taza" }, overrides: [] }),
  ));
  await tab(b.page, "output");
  const option = (name) => b.page.locator(".pv-card").getByRole("button", { name, exact: true });
  await option("a").click();
  await option("b").click();
  assert.equal(await option("c").isDisabled(), true);
  await option("a").click();
  assert.equal(await option("c").isDisabled(), false);
  assert.match(await b.page.textContent(".pv-choice-l"), /Extras: b/);
});

test("en Output, la tarjeta va antes del JSON", async () => {
  await openEditor(b.page, srv.base, "/es/editor/?profile=shopify");
  await tab(b.page, "output");
  const top = async (sel) => (await b.page.locator(`#oe-p-output ${sel}`).first().boundingBox()).y;
  assert.ok((await top(".pv-card")) < (await top("pre")));
});

test("los estilos y scripts del sitio llevan la versión del despliegue en la URL", async () => {
  for (const path of ["/es/", "/es/editor/", "/en/compiler/"]) {
    const html = await (await fetch(srv.base + path)).text();
    const urls = [...html.matchAll(/(?:href|src)="(\.[^"]+\.(?:css|js)(?:\?[^"]*)?)"/g)].map((m) => m[1]);
    assert.ok(urls.length >= 2, path);
    const versions = new Set(urls.map((u) => u.match(/\?v=([0-9a-f]{10})$/)?.[1]));
    assert.equal(versions.size, 1, `${path}: ${urls}`);
    assert.ok(![...versions].includes(undefined), `${path}: ${urls}`);
  }
});

test("la preview no aparece si no hay portada ni título", async () => {
  await openEditor(b.page, srv.base, withDocs(dimensionsDoc(), entityDoc({ defaults: { price: 10 }, overrides: [] })));
  await tab(b.page, "output");
  assert.equal(await b.page.locator(".pv").count(), 0);
});

test("sin errores de JavaScript", () => assert.deepEqual(b.errors, []));
