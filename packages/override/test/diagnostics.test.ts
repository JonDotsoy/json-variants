import { test } from "node:test";
import assert from "node:assert/strict";
import { readJSON } from "./helpers.js";
import { override } from "../src/override.ts";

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
