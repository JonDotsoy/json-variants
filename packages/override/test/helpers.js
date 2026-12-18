import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import Ajv2020 from "ajv/dist/2020.js";

const root = new URL("../../..", import.meta.url).pathname;
export const readJSON = (path) => JSON.parse(readFileSync(join(root, path), "utf8"));
export const listJSON = (dir) =>
  readdirSync(join(root, dir))
    .filter((f) => f.endsWith(".json"))
    .map((f) => join(dir, f));

const ajv = new Ajv2020({ allErrors: true, strict: true });
export const validateBehavior = ajv.compile(readJSON("schemas/behavior.schema.json"));
export const validateEntity = ajv.compile(readJSON("schemas/entity.schema.json"));

const NUMERIC = new Set(["money", "number", "integer"]);
const ARITHMETIC = new Set(["sum", "subtract", "multiply", "divide"]);

/**
 * Reglas del formato que JSON Schema no puede expresar (relaciones entre
 * campos y entre documentos). Devuelve la lista de errores encontrados.
 */
export function behaviorRules(b) {
  const errors = [];
  const keys = new Set();
  for (const d of b.dimensions) {
    if (keys.has(d.key)) errors.push(`dimensión repetida: ${d.key}`);
    keys.add(d.key);
    const values = new Set();
    for (const o of d.options) {
      if (values.has(o.value)) errors.push(`${d.key}: opción repetida ${o.value}`);
      values.add(o.value);
    }
    const available = d.options.filter((o) => o.available !== false).map((o) => o.value);
    if (d.min > d.max) errors.push(`${d.key}: min mayor que max`);
    if (d.max > d.options.length) errors.push(`${d.key}: max mayor que la cantidad de opciones`);
    if (d.min > available.length) errors.push(`${d.key}: min mayor que las opciones disponibles`);
    for (const v of d.default ?? []) {
      if (!available.includes(v)) errors.push(`${d.key}: default ${v} no existe o no está disponible`);
    }
    if ((d.default ?? []).length > d.max) errors.push(`${d.key}: default supera max`);
  }
  return errors;
}

export function entityRules(e, behaviors) {
  const errors = [];
  const b = behaviors.find((x) => x.id === e.behavior);
  if (!b) return [`comportamiento inexistente: ${e.behavior}`];
  const types = e.types ?? {};
  for (const k of Object.keys(types)) if (!(k in e.defaults)) errors.push(`types.${k} no existe en defaults`);
  for (const [k, t] of Object.entries(types)) {
    if (NUMERIC.has(t) && typeof e.defaults[k] !== "number") errors.push(`defaults.${k} debe ser numérico`);
  }
  (e.overrides ?? []).forEach((o, i) => {
    const arithmetic = new Map();
    for (const [dk, dv] of Object.entries(o.when)) {
      const d = b.dimensions.find((x) => x.key === dk);
      if (!d) { errors.push(`overrides[${i}]: dimensión inexistente ${dk}`); continue; }
      if (d.behavior === "customize") errors.push(`overrides[${i}]: ${dk} es customize y no puede ir en when`);
      if (!d.options.some((x) => x.value === dv)) errors.push(`overrides[${i}]: opción inexistente ${dk}=${dv}`);
      for (const k of Object.keys(o.values)) {
        const op = d.operations?.[k] ?? d.behavior;
        if (!ARITHMETIC.has(op)) continue;
        if (!NUMERIC.has(types[k])) continue;
        if (arithmetic.has(k) && arithmetic.get(k) !== op) {
          errors.push(`overrides[${i}]: operaciones aritméticas distintas para ${k}`);
        }
        arithmetic.set(k, op);
      }
    }
    for (const [k, v] of Object.entries(o.values)) {
      if (!(k in e.defaults)) errors.push(`overrides[${i}]: clave ${k} no existe en defaults`);
      if (arithmetic.has(k) && typeof v !== "number") errors.push(`overrides[${i}]: ${k} debe ser numérico`);
      if (arithmetic.get(k) === "divide" && v === 0) errors.push(`overrides[${i}]: división por cero en ${k}`);
    }
  });
  return errors;
}
