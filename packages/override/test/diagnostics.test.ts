import { test } from "node:test";
import assert from "node:assert/strict";
import { readJSON } from "./helpers.js";
import { override, Diagnostic, BehaviorMismatchError, NonNumericOperationError } from "../src/override.ts";

const ropa = readJSON("examples/behaviors/ropa.json");
const polera = readJSON("examples/entities/polera-basica.json");

test("valor fuera de las opciones: warning y se descarta", () => {
  const r = override(polera, ropa, { talla: ["xxl"] });
  const w = r.diagnostics.find((d) => d.code === "unknown-option");
  assert.equal(w?.dimension, "talla");
  assert.equal(w?.value, "xxl");
  assert.deepEqual(r.selection.talla, []);
});

test("sin problemas no hay diagnostics", () => {
  assert.deepEqual(override(polera, ropa, {}).diagnostics.filter((d) => d.code !== "incomplete-selection"), []);
});

test("dimensión desconocida y when inválido", () => {
  const e = structuredClone(polera);
  e.overrides.push({ when: { talla: "xxl" }, values: { stock: 1 } }, { when: { nada: "x" }, values: { stock: 1 } });
  const r = override(e, ropa, { zzz: ["a"] });
  const codes = r.diagnostics.map((d) => d.code);
  assert.ok(codes.includes("unknown-dimension"));
  assert.ok(codes.includes("when-unknown-option"));
  assert.ok(codes.includes("when-unknown-dimension"));
});

test("las advertencias son instancias de Diagnostic", () => {
  const w = override(polera, ropa, { talla: ["xxl"] }).diagnostics[0];
  assert.ok(w instanceof Diagnostic && w instanceof Error);
  assert.equal(w.level, "warning");
});

test("los errores extienden Diagnostic y traen code", () => {
  const r = override(polera, ropa, { color: ["negro", "rojo"] });
  const w = r.diagnostics.find((d) => d.code === "max-exceeded");
  assert.ok(w instanceof Diagnostic && w.level === "warning" && w.dimension === "color");
  assert.deepEqual(r.selection.color, ["negro", "rojo"]);
  const otro = { ...ropa, id: "otro" };
  assert.throws(() => override(polera, otro), (e: any) => e instanceof BehaviorMismatchError && e.code === "behavior-mismatch");
  assert.throws(() => override.behaviors.sum("a", 1, { key: "precio", when: {} }), (e: any) => e instanceof NonNumericOperationError && e.key === "precio");
});

test("when con 3 opciones (||), max 2 y picked con 3: aplica el override y avisa max-exceeded", () => {
  const behavior: any = {
    kind: "override/behavior",
    id: "colores",
    dimensions: [
      {
        key: "color",
        behavior: "override",
        min: 0,
        max: 2,
        options: [{ value: "rojo" }, { value: "verde" }, { value: "azul" }],
      },
    ],
  };
  const entity: any = {
    kind: "override/entity",
    id: "e",
    behavior: "colores",
    defaults: { titulo: "base" },
    overrides: [{ when: { color: "rojo||verde||azul" }, values: { titulo: "tres colores" } }],
  };
  const r = override(entity, behavior, { color: ["rojo", "verde", "azul"] });
  assert.equal(r.values.titulo, "tres colores");
  assert.deepEqual(r.selection.color, ["rojo", "verde", "azul"]);
  const w = r.diagnostics.find((d) => d.code === "max-exceeded");
  assert.equal(w?.level, "warning");
  assert.equal(w?.dimension, "color");
  assert.equal(r.diagnostics.some((d) => d.level !== "warning" || d.code.startsWith("when-")), false);
});
