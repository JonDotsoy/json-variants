// Los documentos JSON Variants que aparecen en el README, las guías y el sitio son válidos.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { validateDimensions, validateEntity, dimensionsRules } from "./helpers.js";

const root = new URL("../../..", import.meta.url).pathname;
const markdown = ["README.md", "packages/override/README.md", ...readdirSync(join(root, "docs")).map((f) => `docs/${f}`)];
const pages = ["es", "en"].map((lang) => `.github/pages/${lang}/index.html`);
const entities = { "&lt;": "<", "&gt;": ">", "&amp;": "&", "&quot;": '"' };
const read = (path) => readFileSync(join(root, path), "utf8");
const parse = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined; // un extracto o código, no un documento
  }
};

function documentsIn(path) {
  const text = read(path);
  const blocks = path.endsWith(".html")
    ? [...text.matchAll(/<pre><code>([^]*?)<\/code><\/pre>/g)].map((m) => m[1].replace(/&\w+;/g, (e) => entities[e] ?? e))
    : [...text.matchAll(/```json\n([^]*?)```/g)].map((m) => m[1]);
  return blocks.map(parse).filter((doc) => doc?.kind);
}

for (const path of [...markdown, ...pages]) {
  test(`documentos de ejemplo en ${path}`, () => {
    // El paso a paso de la guía muestra documentos a medio escribir.
    const complete = documentsIn(path).filter((doc) => doc.dimensions && (doc.kind === "json-variants/dimensions" || doc.defaults));
    for (const doc of complete) {
      const validate = doc.kind === "json-variants/dimensions" ? validateDimensions : validateEntity;
      assert.ok(validate(doc), `${doc.id}: ${JSON.stringify(validate.errors)}`);
      if (doc.kind === "json-variants/dimensions") assert.deepEqual(dimensionsRules(doc), [], doc.id);
    }
  });
}

test("los enlaces relativos de la documentación existen", () => {
  for (const path of markdown) {
    for (const [, target] of read(path).matchAll(/\]\((\.[^)#\s]*)/g)) {
      assert.ok(existsSync(join(root, dirname(path), target)), `${path} → ${target}`);
    }
  }
});
