// Implementación de referencia del algoritmo del README, solo para verificar
// que las reglas de prioridad descritas producen los resultados documentados.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readJSON } from "./helpers.js";

const NUMERIC = new Set(["money", "number", "integer"]);
const ARITH = new Set(["sum", "subtract", "multiply", "divide"]);
const isObj = (x) => x && typeof x === "object" && !Array.isArray(x);

function opFor(entity, behavior, override, key) {
  const ops = Object.keys(override.when).map((k) => {
    const d = behavior.dimensions.find((x) => x.key === k);
    return d.operations?.[key] ?? d.behavior;
  });
  const arith = ops.find((o) => ARITH.has(o));
  if (arith && NUMERIC.has(entity.types?.[key])) return arith;
  return ops.includes("replace") ? "replace" : "override";
}

function resolve(entity, behavior, picked) {
  const sel = {};
  for (const d of behavior.dimensions) {
    const ok = (v) => d.options.some((o) => o.value === v && o.available !== false);
    sel[d.key] = (picked[d.key] ?? d.default ?? []).filter(ok);
  }
  const vals = structuredClone(entity.defaults);
  const M = (entity.overrides ?? [])
    .map((o, i) => ({ o, i }))
    .filter(({ o }) => Object.entries(o.when).every(([k, v]) => sel[k]?.includes(v)));
  const phase1 = [...M].sort((a, b) => Object.keys(a.o.when).length - Object.keys(b.o.when).length || a.i - b.i);
  for (const { o } of phase1) for (const [k, v] of Object.entries(o.values)) {
    const op = opFor(entity, behavior, o, k);
    if (op === "override") vals[k] = isObj(vals[k]) && isObj(v) ? { ...vals[k], ...v } : v;
    if (op === "replace") vals[k] = v;
  }
  for (const phase of [["multiply", "divide"], ["sum", "subtract"]])
    for (const { o } of M) for (const [k, v] of Object.entries(o.values)) {
      const op = opFor(entity, behavior, o, k);
      if (!phase.includes(op)) continue;
      if (op === "multiply") vals[k] *= v;
      if (op === "divide") vals[k] /= v;
      if (op === "sum") vals[k] += v;
      if (op === "subtract") vals[k] -= v;
    }
  return vals;
}

const ropa = readJSON("examples/behaviors/ropa.json");
const hamburguesa = readJSON("examples/behaviors/hamburguesa.json");
const polera = readJSON("examples/entities/polera-basica.json");
const clasica = readJSON("examples/entities/hamburguesa-clasica.json");

test("sin elección se usan los defaults del comportamiento", () => {
  const v = resolve(polera, ropa, {});
  assert.equal(v.precio, 9990);
  assert.equal(v.titulo, "Polera básica blanca");
});

test("el override con más condiciones gana", () => {
  const e = structuredClone(polera);
  e.overrides.push({ when: { talla: "S" }, values: { stock: 20 } });
  const v = resolve(e, ropa, { color: ["negro"], talla: ["S"] });
  assert.equal(v.stock, 0);
  assert.equal(v.titulo, "Polera básica negra");
});

test("con empate gana el que está más abajo en la lista", () => {
  const e = structuredClone(polera);
  e.overrides.push({ when: { talla: "M" }, values: { titulo: "A" } });
  e.overrides.push({ when: { color: "blanco" }, values: { titulo: "B" } });
  assert.equal(resolve(e, ropa, { color: ["blanco"], talla: ["M"] }).titulo, "B");
});

test("solo compiten las claves compartidas", () => {
  const v = resolve(polera, ropa, { color: ["negro"], talla: ["XL"] });
  assert.equal(v.precio, 10990);
  assert.equal(v.sku, "POL-BAS-NEG");
});

test("override combina objetos clave a clave", () => {
  const v = resolve(polera, ropa, { talla: ["XL"] });
  assert.deepEqual(v.ficha, { material: "100% algodón", gramaje: "180 g/m²", largo: "76 cm" });
});

test("multiplicar va antes de sumar y las sumas se acumulan", () => {
  const v = resolve(clasica, hamburguesa, { tamano: ["doble"], extras: ["tocino", "queso"] });
  assert.equal(v.precio, 12565);
  assert.equal(v.calorias, 1395);
  assert.equal(v.titulo, "Hamburguesa clásica doble");
});

test("una opción no disponible no coincide", () => {
  assert.equal(resolve(clasica, hamburguesa, { extras: ["palta"] }).precio, 6990);
});
