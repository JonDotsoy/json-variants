// Utilidades de los tests e2e del editor: sirve el sitio compilado (_site/) y abre Chromium.
// Antes de correrlos: `bun run test:e2e` (desde .github/pages) compila el sitio y los ejecuta.
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = fileURLToPath(new URL("../../../_site/", import.meta.url));
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml" };

export async function serve() {
  const server = createServer(async (req, res) => {
    try {
      let path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^(\.\.[/\\])+/, "");
      let file = join(root, path);
      if ((await stat(file).catch(() => null))?.isDirectory()) file = join(file, "index.html");
      const body = await readFile(file);
      res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" }).end(body);
    } catch {
      res.writeHead(404).end("not found");
    }
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  return { base: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((ok) => server.close(ok)) };
}

/** Abre Chromium y una página; recoge los errores de JS para que cada test los revise. */
export async function launch(options = {}) {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, ...options });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  return { browser, context, page, errors };
}

export const openEditor = async (page, base, path = "/es/editor/") => {
  await page.goto(base + path);
  await page.waitForSelector(".oe-tabs");
};
export const tab = async (page, id) => {
  await page.click(`#oe-t-${id}`);
  await page.waitForFunction((i) => document.querySelector(`#oe-t-${i}`)?.getAttribute("aria-selected") === "true" && document.querySelector(`#oe-p-${i}`), id);
};
export const pick = async (page, ...names) => {
  if ((await page.getAttribute(".oe-picker-bar", "aria-expanded")) !== "true") await page.click(".oe-picker-bar");
  for (const n of names) await page.locator(".oe-picker-body").getByRole("button", { name: n, exact: true }).click();
};
export const dimensionsDoc = (extra = {}) => ({
  kind: "json-variants/dimensions",
  id: "x",
  dimensions: [{ key: "size", label: "Size", min: 0, max: 1, options: [{ value: "l", label: "L" }, { value: "xl", label: "XL" }] }, { key: "extra_price", operation: "push" }],
  ...extra,
});
export const entityDoc = (extra = {}) => ({
  kind: "json-variants/entity",
  id: "x1",
  dimensions: "x",
  defaults: { title: "Cup", price: 10, extra_price: 0 },
  overrides: [{ when: { size: "l" }, values: { price: 20, extra_price: 5 } }],
  ...extra,
});
export const withDocs = (d, e) => `/es/editor/?dimensions=${encodeURIComponent(JSON.stringify(d))}&entry=${encodeURIComponent(JSON.stringify(e))}`;
