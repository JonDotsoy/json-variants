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
  assert.match(await pv.locator(".pv-price").textContent(), /6\.990/);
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

test("la preview no aparece si no hay portada ni título", async () => {
  await openEditor(b.page, srv.base, withDocs(dimensionsDoc(), entityDoc({ defaults: { price: 10 }, overrides: [] })));
  await tab(b.page, "output");
  assert.equal(await b.page.locator(".pv").count(), 0);
});

test("sin errores de JavaScript", () => assert.deepEqual(b.errors, []));
