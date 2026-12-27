// Errores y advertencias de override() (README del paquete, «Errores y advertencias»).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readJSON } from "./helpers.js";

import { override, Diagnostic, DimensionsMismatchError, LegacyDocumentError, MissingDimensionsError, UnknownMatcherError } from "../src/json-variants.ts";

const ropa = readJSON("examples/dimensions/ropa.json");
const hamburguesa = readJSON("examples/dimensions/hamburguesa.json");
const polera = readJSON("examples/entities/polera-basica.json");
const clasica = readJSON("examples/entities/hamburguesa-clasica.json");

const opciones = (...values: string[]) => values.map((value) => ({ value }));
const doc = (...dimensions: any[]): any => ({ kind: "json-variants/dimensions", id: "d", dimensions });
const entidad = (overrides: any[]): any => ({ kind: "json-variants/entity", id: "e", dimensions: "d", defaults: { titulo: "base" }, overrides });
const codes = (r: { diagnostics: Diagnostic[] }) => r.diagnostics.map((d) => d.code);

test("los ejemplos del repositorio no tienen advertencias", () => {
  assert.deepEqual(override(polera, ropa).diagnostics, []);
  assert.deepEqual(override(clasica, hamburguesa).diagnostics, []);
});

test("un valor fuera de las opciones se descarta con una advertencia en inglés", () => {
  const r = override(polera, ropa, { talla: ["xxxl"] });
  assert.deepEqual(codes(r), ["unknown-option", "incomplete-selection"]);
  const [w] = r.diagnostics;
  assert.ok(w instanceof Diagnostic && w instanceof Error);
  assert.equal(w.level, "warning");
  assert.equal(w.dimension, "talla");
  assert.equal(w.value, "xxxl");
  assert.equal(w.message, '"xxxl" is not an option of "talla"; discarded');
  assert.deepEqual(r.selection.talla, []);
});

test("una opción con available: false avisa unavailable-option", () => {
  assert.deepEqual(codes(override(polera, ropa, { talla: ["XXL"] })), ["unavailable-option", "incomplete-selection"]);
});

test("picked y when con algo que no es una dimensión con options", () => {
  const d = doc({ key: "color", min: 0, options: opciones("rojo") }, { key: "titulo", operation: "override" });
  const r = override(entidad([{ when: { titulo: "x" }, values: { titulo: "y" } }]), d, { otra: ["a"] });
  assert.deepEqual(codes(r), ["unknown-dimension", "when-unknown-dimension"]);
  assert.equal(r.diagnostics[1].index, 0);
  assert.equal(r.values.titulo, "base");
});

test("un when con un valor que no es una opción avisa when-unknown-option", () => {
  const d = doc({ key: "color", min: 0, options: opciones("rojo", "verde") });
  const r = override(entidad([{ when: { color: "rojo" }, values: {} }, { when: { color: "azul" }, values: {} }]), d);
  assert.deepEqual(r.diagnostics.map((x) => [x.code, x.value, x.index]), [["when-unknown-option", "azul", 1]]);
});

test("un when más específico que la opción, o con rangos, no avisa", () => {
  const idioma = doc({ key: "idioma", type: "locale", min: 0, options: opciones("es") });
  assert.deepEqual(codes(override(entidad([{ when: { idioma: "es-CL" }, values: {} }]), idioma)), []);
  const fecha = doc({ key: "fecha", type: "PlainDate", min: 0, options: opciones(">=2026-01-01") });
  assert.deepEqual(codes(override(entidad([{ when: { fecha: ">=2026-12-01" }, values: {} }]), fecha)), []);
});

test("when con 3 opciones, max 2 y picked con 3: aplica el override y avisa max-exceeded", () => {
  const d = doc({ key: "color", min: 0, max: 2, options: opciones("rojo", "verde", "azul") });
  const e = entidad([{ when: { color: "rojo||verde||azul" }, values: { titulo: "tres colores" } }]);
  const r = override(e, d, { color: ["rojo", "verde", "azul"] });
  assert.equal(r.values.titulo, "tres colores");
  assert.deepEqual(r.selection.color, ["rojo", "verde", "azul"]);
  assert.deepEqual(r.diagnostics.map((x) => [x.level, x.code, x.dimension]), [["warning", "max-exceeded", "color"]]);
});

test("una entidad sin documento de dimensiones no tiene advertencias", () => {
  const { dimensions, ...libre } = entidad([{ when: { color: "azul" }, values: { titulo: "azul" } }]);
  assert.deepEqual(override(libre, null, { color: ["azul"], otra: ["x"] }).diagnostics, []);
});

test("los errores extienden Diagnostic y traen su code", () => {
  const casos: [() => unknown, Function, string][] = [
    [() => override(polera), MissingDimensionsError, "missing-dimensions"],
    [() => override(polera, hamburguesa), DimensionsMismatchError, "dimensions-mismatch"],
    [() => override({ ...polera, behavior: "ropa" }), LegacyDocumentError, "legacy-document"],
    [() => override({ ...polera, kind: "override/entity" }), LegacyDocumentError, "legacy-document"],
    [() => override(entidad([]), doc({ key: "color", type: "nada", options: opciones("rojo") }), { color: ["rojo"] }), UnknownMatcherError, "unknown-matcher"],
  ];
  for (const [run, type, code] of casos) {
    assert.throws(run, (e: any) => e instanceof type && e instanceof Diagnostic && e.name === type.name && e.level === "error" && e.code === code);
  }
});

test("las advertencias no dependen del trace", () => {
  const g = globalThis as any;
  g.OVERRIDE_TRACE = false;
  try {
    const r = override(polera, ropa, { talla: ["xxxl"] });
    assert.deepEqual(r.trace, []);
    assert.equal(r.diagnostics.length, 2);
  } finally {
    delete g.OVERRIDE_TRACE;
  }
});
