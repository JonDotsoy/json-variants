// Pestañas Entrada y Output: selector de dimensiones, modo default, overrides, valores extra y cálculo.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { serve, launch, openEditor, tab, pick, behaviorDoc, entityDoc, withDocs } from "./helpers.mjs";

let srv, b;
before(async () => ((srv = await serve()), (b = await launch())));
after(async () => (await b.browser.close(), await srv.close()));
const reload = async (path) => (await openEditor(b.page, srv.base, path), await tab(b.page, "entry"));
const output = async () => (await tab(b.page, "output"), JSON.parse(await b.page.locator(".oe-json pre").first().textContent()));

test("sin opciones elegidas es modo default y el output son los defaults", async () => {
  await reload(withDocs(behaviorDoc(), entityDoc()));
  assert.match(await b.page.textContent(".oe-picker-bar"), /default/);
  assert.match(await b.page.textContent(".oe-notice"), /Modo default/);
  assert.deepEqual(await output(), { title: "Cup", price: 10 });
});

test("elegir una opción aplica el override y el resultado se calcula con override.js", async () => {
  await reload(withDocs(behaviorDoc(), entityDoc()));
  await pick(b.page, "L");
  assert.match(await b.page.textContent(".oe-when"), /"size":"l"/);
  assert.deepEqual(await output(), { title: "Cup", price: 20 }); // 10 × 2 (la dimensión usa multiply)
});

test("la hamburguesa doble con queso aplica multiply y sum por fases", async () => {
  await reload("/es/editor/");
  await pick(b.page, "Doble", "Queso cheddar");
  const out = await output();
  assert.equal(out.precio, 11275); // 6990 × 1.5 + 790
  assert.equal(out.calorias, 1215); // 650 × 1.7 + 110
});

test("se puede volver a default aunque la dimensión tenga min 1", async () => {
  await reload("/es/editor/");
  await pick(b.page, "Doble");
  await b.page.getByRole("button", { name: "Volver a default" }).click();
  assert.match(await b.page.textContent(".oe-when"), /modo default/);
});

test("editar un valor en una selección crea un override y «hereda» muestra el default", async () => {
  await reload(withDocs(behaviorDoc(), entityDoc()));
  await pick(b.page, "XL");
  const row = b.page.locator(".oe-row", { hasText: "price" });
  assert.match(await row.textContent(), /hereda/);
  await row.getByRole("button", { name: /Sobrescribir|Override/ }).click();
  await row.locator("input").first().fill("99");
  assert.deepEqual(await output(), { title: "Cup", price: 990 }); // 99 × 10 (multiply sobre el default)
  await tab(b.page, "json");
  const entity = JSON.parse(await b.page.locator(".oe-json pre").first().textContent());
  assert.deepEqual(entity.overrides.find((o) => o.when.size === "xl").values, { price: 99 });
});

test("un valor extra fuera de las opciones es warning, no error", async () => {
  await reload(withDocs(behaviorDoc(), entityDoc()));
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

test("la preview no aparece si no hay portada ni título", async () => {
  await openEditor(b.page, srv.base, withDocs(behaviorDoc(), entityDoc({ defaults: { price: 10 }, overrides: [] })));
  await tab(b.page, "output");
  assert.equal(await b.page.locator(".pv").count(), 0);
});

test("sin errores de JavaScript", () => assert.deepEqual(b.errors, []));
