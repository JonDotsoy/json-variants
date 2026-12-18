// Verifica que src/override.js produce los resultados documentados en el README.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readJSON } from "./helpers.js";

import { override } from "../src/override.ts";

const resolve = (e: any, b: any, picked?: any) => override(e, b, picked).values;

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

test("la API entrega selección, personalización y disponibilidad", () => {
  const r = override(polera, ropa, { color: ["negro"], talla: ["S"], empaque: ["regalo"] });
  assert.equal(r.values.stock, 0);
  assert.equal(r.soldOut, true);
  assert.equal(r.complete, true);
  assert.deepEqual(r.customization, { empaque: ["regalo"] });
});

test("la variación queda incompleta si faltan opciones y no es inválida", () => {
  const r = override(polera, ropa, { talla: ["XXL"] });
  assert.equal(r.complete, false);
  assert.deepEqual(r.incomplete, ["talla"]);
});

test("más opciones que max lanza error", () => {
  assert.throws(() => override(polera, ropa, { color: ["negro", "rojo"] }), RangeError);
});

test("la entidad debe apuntar al comportamiento recibido", () => {
  assert.throws(() => override(polera, hamburguesa), /comportamiento/);
});

test("no muta los documentos de entrada", () => {
  const copy = structuredClone(polera);
  override(polera, ropa, { color: ["negro"] });
  assert.deepEqual(polera, copy);
});

test("trace explica cómo se obtuvo cada valor", () => {
  const e = structuredClone(polera);
  const r = override(e, ropa, { color: ["negro"], talla: ["XX"] });
  const sel = r.trace.filter((t: any) => t.step === "selection") as any[];
  assert.equal(sel.length, ropa.dimensions.length);
  assert.equal(sel.find((t) => t.dimension === "color").source, "picked");
  assert.deepEqual(sel.find((t) => t.dimension === "talla").discarded, [{ value: "XX", reason: "unknown" }]);
  assert.equal(r.trace.find((t: any) => t.step === "defaults")!.step, "defaults");
  const ov = r.trace.filter((t: any) => t.key === "titulo") as any[];
  assert.equal(ov.at(-1).to, "Polera básica negra");
});

test("OVERRIDE_TRACE apaga el trace (globalThis y process.env)", () => {
  const g = globalThis as any;
  try {
    g.OVERRIDE_TRACE = false;
    assert.deepEqual(override(polera, ropa, {}).trace, []);
    delete g.OVERRIDE_TRACE;
    process.env.OVERRIDE_TRACE = "0";
    const r = override(polera, ropa, { color: ["negro"] });
    assert.deepEqual(r.trace, []);
    assert.equal(r.values.titulo, "Polera básica negra");
  } finally {
    delete g.OVERRIDE_TRACE;
    delete process.env.OVERRIDE_TRACE;
  }
  assert.ok(override(polera, ropa, {}).trace.length > 0);
});

test("dimensión locale: es-CL hace match con es y con es-CL", () => {
  const b: any = {
    kind: "override/behavior", id: "i18n",
    dimensions: [{ key: "idioma", behavior: "override", type: "locale", min: 1, max: 1, default: ["es"],
      options: [{ value: "es" }, { value: "en" }, { value: "pt-BR", available: false }] }],
  };
  const e: any = {
    kind: "override/entity", id: "x", behavior: "i18n", defaults: { t: "?" },
    overrides: [
      { when: { idioma: "es" }, values: { t: "hola" } },
      { when: { idioma: "en" }, values: { t: "hi" } },
    ],
  };
  const r = override(e, b, { idioma: ["es-CL"] });
  assert.equal(r.values.t, "hola");
  assert.deepEqual(r.selection.idioma, ["es-CL"]);
  assert.equal(override(e, b, { idioma: ["en-US"] }).values.t, "hi");
  e.overrides.push({ when: { idioma: "es-MX" }, values: { t: "qué onda" } });
  assert.equal(override(e, b, { idioma: ["es-CL"] }).values.t, "hola");
  assert.equal(override(e, b, { idioma: ["es-MX"] }).values.t, "qué onda");
  assert.equal(override(e, b, { idioma: ["fr"] }).complete, false);
  assert.equal((override(e, b, { idioma: ["pt-BR"] }).trace[0] as any).discarded[0].reason, "unavailable");
  delete b.dimensions[0].type;
  assert.equal(override(e, b, { idioma: ["es-CL"] }).complete, false);
});

test("matchers propios por argumento", () => {
  const b: any = {
    kind: "override/behavior", id: "m",
    dimensions: [{ key: "sku", behavior: "override", type: "prefijo", min: 1, max: 1,
      options: [{ value: "POL" }] }],
  };
  const e: any = {
    kind: "override/entity", id: "x", behavior: "m", defaults: { t: "?" },
    overrides: [{ when: { sku: "POL" }, values: { t: "polera" } }],
  };
  const prefijo = (pattern: string, value: string) => value.startsWith(pattern);
  const r = override(e, b, { sku: ["POL-NEG"] }, { matchers: { prefijo } });
  assert.equal(r.values.t, "polera");
  assert.throws(() => override(e, b, { sku: ["POL-NEG"] }), /prefijo/);
  // un matcher propio puede pisar a locale
  b.dimensions[0].type = "locale";
  assert.equal(override(e, b, { sku: ["POL-NEG"] }, { matchers: { locale: prefijo } }).values.t, "polera");
});

test("type como función es un matcher propio", () => {
  const b: any = {
    kind: "override/behavior", id: "m",
    dimensions: [{ key: "sku", behavior: "override", min: 1, max: 1, options: [{ value: "POL" }],
      type: (p: string, v: string) => v.startsWith(p) }],
  };
  const e: any = {
    kind: "override/entity", id: "x", behavior: "m", defaults: { t: "?" },
    overrides: [{ when: { sku: "POL" }, values: { t: "polera" } }],
  };
  assert.equal(override(e, b, { sku: ["POL-NEG"] }).values.t, "polera");
});
