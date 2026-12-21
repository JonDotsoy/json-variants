// La página principal: enlaza al editor y conserva el evaluador de patterns.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { serve, launch } from "./helpers.mjs";

let srv, b;
before(async () => ((srv = await serve()), (b = await launch())));
after(async () => (await b.browser.close(), await srv.close()));

for (const lang of ["es", "en"]) {
  test(`/${lang}/: la demo anterior ya no existe y #demo enlaza al editor`, async () => {
    await b.page.goto(`${srv.base}/${lang}/`);
    assert.equal(await b.page.locator("#demo-app, #editor, #add-dimension").count(), 0);
    assert.equal(await b.page.locator("#demo a[href='editor/']").count() > 0, true);
    assert.equal(await b.page.locator("#editor-query").count(), 1);
  });
  test(`/${lang}/: el enlace de ejemplo abre el editor`, async () => {
    await b.page.goto(`${srv.base}/${lang}/`);
    await b.page.locator("#demo a[href='editor/?profile=polera']").click();
    await b.page.waitForSelector(".oe-tabs");
    assert.match(b.page.url(), new RegExp(`/${lang}/editor/`));
  });
}

test("el evaluador de patterns sigue funcionando", async () => {
  await b.page.goto(`${srv.base}/es/`);
  await b.page.waitForFunction(() => document.querySelector("#eval-result")?.textContent);
  assert.match(await b.page.textContent("#eval-result"), /Coincide/);
});

test("sin errores de JavaScript", () => assert.deepEqual(b.errors, []));
