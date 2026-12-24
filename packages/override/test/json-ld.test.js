import { test } from "node:test";
import assert from "node:assert/strict";
import { readJSON } from "./helpers.js";

const group = readJSON("examples/json-ld/polera-basica.productgroup.json");
const entity = readJSON("examples/entities/polera-basica.json");
const dimensions = readJSON("examples/dimensions/ropa.json");

test("el ProductGroup corresponde a la entidad", () => {
  assert.equal(group["@type"], "ProductGroup");
  assert.equal(group.productGroupID, entity.id);
  assert.deepEqual(group.variesBy, ["https://schema.org/color", "https://schema.org/size"]);
});

test("hay una variante por cada combinación de opciones disponibles", () => {
  // Solo separan variantes las dimensiones que cambian algún valor: el empaque no lo hace.
  const used = new Set(entity.overrides.flatMap((o) => Object.keys(o.when)));
  const variantDims = dimensions.dimensions.filter((d) => used.has(d.key));
  const combos = variantDims
    .map((d) => d.options.filter((o) => o.available !== false).length)
    .reduce((a, b) => a * b, 1);
  assert.equal(group.hasVariant.length, combos);
});

test("cada variante tiene sku único y una oferta completa", () => {
  const skus = group.hasVariant.map((v) => v.sku);
  assert.equal(new Set(skus).size, skus.length);
  for (const v of group.hasVariant) {
    assert.equal(v["@type"], "Product");
    assert.equal(typeof v.offers.price, "number");
    assert.equal(v.offers.priceCurrency, "CLP");
    assert.match(v.offers.availability, /^https:\/\/schema\.org\/(InStock|OutOfStock)$/);
  }
});

test("los overrides se reflejan en las variantes", () => {
  const find = (sku) => group.hasVariant.find((v) => v.sku === sku);
  assert.equal(find("POL-BAS-BLA-M").offers.price, entity.defaults.precio);
  assert.equal(find("POL-BAS-BLA-XL").offers.price, 10990);
  assert.equal(find("POL-BAS-NEG-S").offers.availability, "https://schema.org/OutOfStock");
  assert.equal(find("POL-BAS-NEG-M").name, "Polera básica negra, talla M");
});
