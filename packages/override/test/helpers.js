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
export const validateDimensions = ajv.compile(readJSON("schemas/dimensions.schema.json"));
export const validateEntity = ajv.compile(readJSON("schemas/entity.schema.json"));

const jsonType = (v) => (v === null ? "null" : Array.isArray(v) ? "array" : typeof v);
const isSelection = (d) => d.options !== undefined;
const pushKeys = (doc) => new Set((doc?.dimensions ?? []).filter((d) => d.operation === "push").map((d) => d.key));

/**
 * Reglas del formato que JSON Schema no puede expresar (relaciones entre
 * campos y entre documentos). Devuelve la lista de errores encontrados.
 */
export function dimensionsRules(doc) {
  const errors = [];
  const keys = new Set();
  for (const d of doc.dimensions) {
    if (keys.has(d.key)) errors.push(`dimensión repetida: ${d.key}`);
    keys.add(d.key);
    if (!isSelection(d)) continue;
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

export function entityRules(e, documents) {
  const errors = [];
  const doc = documents.find((x) => x.id === e.dimensions);
  if (e.dimensions !== undefined && !doc) return [`documento de dimensiones inexistente: ${e.dimensions}`];
  const push = pushKeys(doc);
  for (const k of push) if (!(k in e.defaults)) errors.push(`${k} declara push y no existe en defaults`);
  (e.overrides ?? []).forEach((o, i) => {
    for (const [dk, dv] of doc ? Object.entries(o.when) : []) {
      const d = doc.dimensions.find((x) => x.key === dk);
      if (!d) errors.push(`overrides[${i}]: dimensión inexistente ${dk}`);
      else if (!isSelection(d)) errors.push(`overrides[${i}]: ${dk} es una dimensión de propiedad y no puede ir en when`);
      else if (!d.options.some((x) => x.value === dv)) errors.push(`overrides[${i}]: opción inexistente ${dk}=${dv}`);
    }
    for (const [k, v] of Object.entries(o.values)) {
      if (!(k in e.defaults)) { errors.push(`overrides[${i}]: clave ${k} no existe en defaults`); continue; }
      const [from, to] = [jsonType(e.defaults[k]), jsonType(v)];
      if (!push.has(k) && from !== to && from !== "null" && to !== "null") {
        errors.push(`overrides[${i}]: ${k} cambia de tipo ${from} a ${to}`);
      }
    }
  });
  return errors;
}

/**
 * Transcripción del algoritmo de la sección 8 del estándar v1. Sirve para comprobar los
 * ejemplos mientras override.js implementa la definición anterior.
 */
export function resolveV1(e, doc, picked = {}) {
  if (e.dimensions !== undefined && doc?.id !== e.dimensions) throw new Error(`falta el documento de dimensiones ${e.dimensions}`);
  const D = e.dimensions === undefined ? undefined : doc;
  const push = pushKeys(D);
  let selection = picked;
  if (D) {
    selection = {};
    for (const d of D.dimensions.filter(isSelection)) {
      const valid = d.options.filter((o) => o.available !== false).map((o) => o.value);
      selection[d.key] = [...new Set(picked[d.key] ?? d.default ?? [])].filter((v) => valid.includes(v));
      if (selection[d.key].length > d.max) throw new RangeError(`${d.key}: más opciones que max`);
    }
  }
  const merge = (a, b) => (jsonType(a) === "object" && jsonType(b) === "object" ? { ...a, ...b } : b);
  const list = (x) => (Array.isArray(x) ? x : [x]);
  const values = structuredClone(e.defaults);
  const matched = (e.overrides ?? []).filter((o) => Object.entries(o.when).every(([d, v]) => selection[d]?.includes(v)));
  const size = (o) => Object.keys(o.when).length;
  for (const o of matched.toSorted((a, b) => size(a) - size(b))) {
    for (const [k, v] of Object.entries(o.values)) if (!push.has(k)) values[k] = merge(values[k], v);
  }
  for (const k of push) {
    values[k] = [k in values ? list(values[k]) : [], ...matched.filter((o) => k in o.values).map((o) => list(o.values[k]))].flat();
  }
  return { values, selection };
}
