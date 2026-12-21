// Pestañas Behavior, Variaciones y JSON, perfiles, enlace copiado y vista móvil.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { serve, launch, openEditor, tab, pick, behaviorDoc, entityDoc, withDocs } from "./helpers.mjs";

let srv, b;
before(async () => ((srv = await serve()), (b = await launch({ permissions: ["clipboard-read", "clipboard-write"] }))));
after(async () => (await b.browser.close(), await srv.close()));

test("Behavior: el resumen cuenta las variaciones y la clave se valida", async () => {
  await openEditor(b.page, srv.base);
  assert.equal(await b.page.locator(".oe-big").textContent(), "768");
  assert.match(await b.page.textContent(".oe-summary"), /2 × 3 × 16 × 8 = 768/);
  const key = b.page.locator(".oe-card").first().locator("input[type=text]").first();
  await key.fill("1 mala");
  await key.blur();
  assert.equal(await b.page.locator(".oe-card [role=alert]").count() > 0, true);
});

test("Behavior: agregar una dimensión actualiza el resumen y el JSON", async () => {
  await openEditor(b.page, srv.base, withDocs(behaviorDoc(), entityDoc()));
  assert.equal(await b.page.locator(".oe-big").textContent(), "3");
  await b.page.locator(".oe-card").first().locator(".oe-switch").click(); // title/price no son dimensiones: la primera tarjeta pasa a dimensión
  await tab(b.page, "json");
  const behavior = JSON.parse(await b.page.locator(".oe-json pre").nth(1).textContent());
  assert.equal(behavior.dimensions.length, 2);
});

test("Variaciones: filtros multi-selección, solo cambios y «Editar» lleva a Entrada", async () => {
  await openEditor(b.page, srv.base, withDocs(behaviorDoc(), entityDoc()));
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
  assert.equal(copied.kind, "override/entity"); // el primer bloque es Entry JSON
});

test("JSON: un id de behavior inválido es un error", async () => {
  await openEditor(b.page, srv.base, withDocs(behaviorDoc({ id: "1 mala" }), entityDoc()));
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
  assert.match(link, /\?behavior=.*&entry=/);
  await b.page.goto(link.replace(/^https?:\/\/[^/]+/, srv.base));
  await b.page.waitForSelector(".oe-tabs");
  assert.match(await b.page.textContent(".editor-source"), /Cargado desde la URL/);
  await tab(b.page, "json");
  assert.equal(JSON.parse(await b.page.locator(".oe-json pre").nth(1).textContent()).id, "hamburguesa");
});

test("teclado: las flechas cambian de pestaña", async () => {
  await openEditor(b.page, srv.base);
  await b.page.focus("#oe-t-behavior");
  await b.page.keyboard.press("ArrowRight");
  await b.page.waitForSelector("#oe-t-entry[aria-selected=true]");
});

test("inglés: la página /en/editor/ está traducida", async () => {
  await openEditor(b.page, srv.base, "/en/editor/");
  assert.deepEqual(await b.page.$$eval(".oe-tabs [role=tab]", (a) => a.map((x) => x.textContent.replace(/^\d · /, ""))), ["Behavior", "Entry", "Output", "Variations", "JSON"]);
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

test("sin errores de JavaScript", () => assert.deepEqual(b.errors, []));
