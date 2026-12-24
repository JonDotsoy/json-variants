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
