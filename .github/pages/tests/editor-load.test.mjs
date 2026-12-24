// Carga de documentos: perfiles, query params (JSON en línea y URL), errores y redirección.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { serve, launch, openEditor, tab, dimensionsDoc, entityDoc, withDocs } from "./helpers.mjs";

let srv, b;
before(async () => ((srv = await serve()), (b = await launch())));
after(async () => (await b.browser.close(), await srv.close()));

test("abre con el perfil hamburguesa y las 5 pestañas", async () => {
  await openEditor(b.page, srv.base);
  assert.deepEqual(await b.page.$$eval(".oe-tabs [role=tab]", (a) => a.map((x) => x.textContent.replace(/^\d · /, ""))), ["Dimensiones", "Entrada", "Output", "Variaciones", "JSON"]);
  assert.deepEqual(await b.page.$$eval(".oe-profiles .oe-chip[aria-pressed=true]", (a) => a.map((x) => x.textContent)), ["Hamburguesa"]);
  assert.equal(await b.page.locator(".editor-source").count(), 0);
  assert.deepEqual(b.errors, []);
});

test("?profile= carga un ejemplo", async () => {
  await openEditor(b.page, srv.base, "/es/editor/?profile=polera");
  assert.deepEqual(await b.page.$$eval(".oe-profiles .oe-chip[aria-pressed=true]", (a) => a.map((x) => x.textContent)), ["Polera"]);
});

test("el perfil de Shopify muestra las 6 variantes sin errores", async () => {
  await openEditor(b.page, srv.base);
  await b.page.getByRole("button", { name: "Botas de Shopify" }).click();
  await tab(b.page, "variations");
  await b.page.waitForFunction(() => document.querySelectorAll(".oe-table tbody tr").length === 6);
  assert.match(await b.page.textContent(".oe-table tbody"), /white \/ 44/);
  await tab(b.page, "json");
  assert.equal(await b.page.locator(".oe-errors, .oe-warnings").count(), 0);
});

test("?dimensions= y ?entry= aceptan URLs", async () => {
  await openEditor(b.page, srv.base, "/en/editor/?dimensions=../../examples/dimensions/ropa.json&entry=../../examples/entities/polera-basica.json");
  assert.match(await b.page.textContent(".editor-source"), /Loaded from the URL: dimensions and entry/);
  await tab(b.page, "json");
  const json = await b.page.locator(".oe-json pre").nth(1).textContent();
  assert.equal(JSON.parse(json).id, "ropa");
});

test("?dimensions= y ?entry= aceptan JSON en línea, y ?entity= es alias de ?entry=", async () => {
  await openEditor(b.page, srv.base, withDocs(dimensionsDoc(), entityDoc()));
  assert.match(await b.page.textContent(".editor-source"), /dimensions y entry/);
  await tab(b.page, "variations");
  assert.deepEqual(await b.page.$$eval(".oe-table tbody tr", (r) => r.map((x) => x.textContent)), ["1defaultCup10[0]Editar", "2LCup20[0,5]Editar", "3XLCup10[0]Editar"]);
  const alias = `/es/editor/?entity=${encodeURIComponent(JSON.stringify(entityDoc()))}`;
  await openEditor(b.page, srv.base, alias);
  assert.match(await b.page.textContent(".editor-source"), /entry/);
});

test("un documento con kind equivocado muestra un error", async () => {
  await openEditor(b.page, srv.base, withDocs(dimensionsDoc({ kind: "json-variants/entity" }), entityDoc()));
  assert.match(await b.page.textContent(".editor-source.bad"), /json-variants\/dimensions/);
});

test("los documentos de la definición anterior muestran qué cambió", async () => {
  await openEditor(b.page, srv.base, "/es/editor/?behavior=x.json");
  assert.match(await b.page.textContent(".editor-source.bad"), /«behavior» ya no existe/);
  const { dimensions, ...old } = entityDoc();
  await openEditor(b.page, srv.base, `/es/editor/?entry=${encodeURIComponent(JSON.stringify({ ...old, behavior: "x" }))}`);
  assert.match(await b.page.textContent(".editor-source.bad"), /«behavior» ya no existe/);
});

test("una entrada sin dimensions se conserva sin dimensions", async () => {
  const { dimensions, ...free } = entityDoc();
  await openEditor(b.page, srv.base, `/es/editor/?entry=${encodeURIComponent(JSON.stringify(free))}`);
  await tab(b.page, "json");
  assert.deepEqual(JSON.parse(await b.page.locator(".oe-json pre").first().textContent()), free);
  assert.equal(await b.page.locator(".oe-errors").count(), 0);
});

test("una URL inexistente muestra un error y el editor sigue usable", async () => {
  await openEditor(b.page, srv.base, "/es/editor/?dimensions=nope.json");
  assert.match(await b.page.textContent(".editor-source.bad"), /No se pudo leer «dimensions».*404/);
  await tab(b.page, "json");
});

test("/editor/ redirige conservando los query params", async () => {
  await b.page.goto(srv.base + "/editor/?profile=polera");
  await b.page.waitForSelector(".oe-tabs");
  assert.match(b.page.url(), /\/(es|en)\/editor\/\?profile=polera$/);
});

test("sin errores de JavaScript durante las cargas", () => assert.deepEqual(b.errors, []));
