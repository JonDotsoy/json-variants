// Carga de documentos: perfiles, query params (JSON en línea y URL), errores y redirección.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { serve, launch, openEditor, tab, behaviorDoc, entityDoc, withDocs } from "./helpers.mjs";

let srv, b;
before(async () => ((srv = await serve()), (b = await launch())));
after(async () => (await b.browser.close(), await srv.close()));

test("abre con el perfil hamburguesa y las 5 pestañas", async () => {
  await openEditor(b.page, srv.base);
  assert.deepEqual(await b.page.$$eval(".oe-tabs [role=tab]", (a) => a.map((x) => x.textContent.replace(/^\d · /, ""))), ["Behavior", "Entrada", "Output", "Variaciones", "JSON"]);
  assert.deepEqual(await b.page.$$eval(".oe-profiles .oe-chip[aria-pressed=true]", (a) => a.map((x) => x.textContent)), ["Hamburguesa"]);
  assert.equal(await b.page.locator(".editor-source").count(), 0);
  assert.deepEqual(b.errors, []);
});

test("?profile= carga un ejemplo", async () => {
  await openEditor(b.page, srv.base, "/es/editor/?profile=polera");
  assert.deepEqual(await b.page.$$eval(".oe-profiles .oe-chip[aria-pressed=true]", (a) => a.map((x) => x.textContent)), ["Polera"]);
});

test("?behavior= y ?entry= aceptan URLs", async () => {
  await openEditor(b.page, srv.base, "/en/editor/?behavior=../../examples/legacy/behaviors/ropa.json&entry=../../examples/legacy/entities/polera-basica.json");
  assert.match(await b.page.textContent(".editor-source"), /Loaded from the URL: behavior and entry/);
  await tab(b.page, "json");
  const json = await b.page.locator(".oe-json pre").nth(1).textContent();
  assert.equal(JSON.parse(json).id, "ropa");
});

test("?behavior= y ?entry= aceptan JSON en línea, y ?entity= es alias de ?entry=", async () => {
  await openEditor(b.page, srv.base, withDocs(behaviorDoc(), entityDoc()));
  assert.match(await b.page.textContent(".editor-source"), /behavior y entry/);
  await tab(b.page, "variations");
  assert.deepEqual(await b.page.$$eval(".oe-table tbody tr", (r) => r.map((x) => x.textContent)), ["1defaultCup10Editar", "2LCup20Editar", "3XLCup10Editar"]);
  const alias = `/es/editor/?entity=${encodeURIComponent(JSON.stringify(entityDoc()))}`;
  await openEditor(b.page, srv.base, alias);
  assert.match(await b.page.textContent(".editor-source"), /entry/);
});

test("un documento con kind equivocado muestra un error", async () => {
  await openEditor(b.page, srv.base, withDocs(behaviorDoc({ kind: "override/entity" }), entityDoc()));
  assert.match(await b.page.textContent(".editor-source.bad"), /override\/behavior/);
});

test("una URL inexistente muestra un error y el editor sigue usable", async () => {
  await openEditor(b.page, srv.base, "/es/editor/?behavior=nope.json");
  assert.match(await b.page.textContent(".editor-source.bad"), /No se pudo leer «behavior».*404/);
  await tab(b.page, "json");
});

test("/editor/ redirige conservando los query params", async () => {
  await b.page.goto(srv.base + "/editor/?profile=polera");
  await b.page.waitForSelector(".oe-tabs");
  assert.match(b.page.url(), /\/(es|en)\/editor\/\?profile=polera$/);
});

test("sin errores de JavaScript durante las cargas", () => assert.deepEqual(b.errors, []));
