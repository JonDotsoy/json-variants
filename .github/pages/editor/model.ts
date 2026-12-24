// Modelo del editor: convierte los documentos json-variants/dimensions y json-variants/entity en el
// estado que edita la interfaz, y vuelve a armarlos. Los cálculos los hace json-variants.
import { override, type Dimensions, type Entity, type Operation, type OverrideResult, type PropertyDimension, type SelectionDimension } from "../../../packages/override/src/json-variants.ts";

export type EditorType = "text" | "textarea" | "number" | "boolean" | "date" | "color" | "url" | "json";
export const EDITOR_TYPES: EditorType[] = ["text", "textarea", "number", "boolean", "date", "color", "url", "json"];
export const OPERATIONS: Operation[] = ["override", "push", "merge"];

export interface OptionDraft {
  value: string;
  label: string;
  available?: false;
}

/** Un campo del editor: una propiedad de la entrada o una dimensión que se elige. */
export interface Field {
  uid: string;
  key: string;
  label: string;
  /** Tipo de dato del formulario. Es solo del editor: no se guarda en el JSON. */
  editorType: EditorType;
  isDimension: boolean;
  // Propiedad
  defaultValue?: unknown;
  /** Operación declarada en el documento de dimensiones. Sin ella, la propiedad se sobrescribe. */
  operation?: Operation;
  // Dimensión
  min?: number;
  max?: number;
  default?: string[];
  options?: OptionDraft[];
  type?: string;
  // Ambas
  description?: string;
}

export interface Rule {
  when: Record<string, string>;
  values: Record<string, unknown>;
}

export interface EditorState {
  id: string;
  label: string;
  entryId: string;
  /** La entrada nombra un documento de dimensiones, aunque todavía no declare ninguna. */
  linked: boolean;
  fields: Field[];
  overrides: Rule[];
  /** Opciones elegidas por dimensión. Un arreglo vacío es «modo default». */
  picked: Record<string, string[]>;
}

export type Selection = Record<string, string[]>;

let seq = 0;
export const uid = () => `f${Date.now().toString(36)}${(seq++).toString(36)}`;
export const KEY_RE = /^[A-Za-z0-9_-]+$/;
const clone = <T,>(x: T): T => (x === undefined ? x : JSON.parse(JSON.stringify(x)));

/** Deduce el tipo de editor de una propiedad por su nombre y su valor. */
export function inferEditorType(key: string, value: unknown): EditorType {
  if (typeof value === "boolean") return "boolean";
  if (typeof value === "number") return "number";
  if (value !== null && typeof value === "object") return "json";
  if (typeof value === "string") {
    if (/^#[0-9a-f]{6}$/i.test(value)) return "color";
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return "date";
    if (/^(https?:|data:)/.test(value) || /(url|image|imagen|cover|portada|foto)$/i.test(key)) return "url";
    if (value.length > 60) return "textarea";
  }
  return "text";
}

export function fromDocuments(doc: Partial<Dimensions> | null, entity: Partial<Entity> | null): EditorState {
  const all = doc?.dimensions ?? [];
  const selection = all.filter((d): d is SelectionDimension => d.options !== undefined);
  const property = new Map(all.filter((d): d is PropertyDimension => d.options === undefined).map((d) => [d.key, d]));
  const defaults = new Map(Object.entries(entity?.defaults ?? {}));
  const fields: Field[] = [];
  // Una propiedad puede estar en defaults, declarada en las dimensiones, o en ambos.
  for (const key of new Set([...defaults.keys(), ...property.keys()])) {
    const value = defaults.get(key), d = property.get(key);
    fields.push({
      uid: uid(),
      key,
      label: d?.label ?? key,
      editorType: inferEditorType(key, value),
      isDimension: false,
      ...(defaults.has(key) ? { defaultValue: clone(value) } : {}),
      ...(d ? { operation: d.operation } : {}),
      ...(d?.description ? { description: d.description } : {}),
    });
  }
  for (const d of selection) {
    fields.push({
      uid: uid(),
      key: d.key,
      label: d.label ?? d.key,
      editorType: "text",
      isDimension: true,
      min: d.min ?? 0,
      max: d.max ?? 1,
      default: [...(d.default ?? [])],
      options: d.options.map((o) => ({ value: o.value, label: o.label ?? o.value, ...(o.available === false ? { available: false as const } : {}) })),
      ...(typeof d.type === "string" ? { type: d.type } : {}),
      ...(d.description ? { description: d.description } : {}),
    });
  }
  const picked: Selection = {};
  for (const d of selection) picked[d.key] = [];
  return {
    id: doc?.id ?? entity?.dimensions ?? "new",
    label: doc?.label ?? "",
    entryId: entity?.id ?? "new-entry",
    linked: !entity || entity.dimensions !== undefined,
    fields,
    overrides: clone(entity?.overrides ?? []) as Rule[],
    picked,
  };
}

export const dims = (s: EditorState) => s.fields.filter((f) => f.isDimension);
export const props = (s: EditorState) => s.fields.filter((f) => !f.isDimension);

export function toDimensions(s: EditorState): Dimensions {
  return {
    kind: "json-variants/dimensions",
    id: s.id,
    ...(s.label ? { label: s.label } : {}),
    dimensions: [
      ...dims(s).map((d) => ({
        key: d.key,
        label: d.label,
        ...(d.description ? { description: d.description } : {}),
        ...(d.type ? { type: d.type } : {}),
        min: d.min ?? 0,
        max: d.max ?? 1,
        ...(d.default?.length ? { default: d.default } : {}),
        options: (d.options ?? []).map((o) => ({ value: o.value, label: o.label, ...(o.available === false ? { available: false } : {}) })),
      })),
      ...props(s)
        .filter((p) => p.operation)
        .map((p) => ({
          key: p.key,
          ...(p.label && p.label !== p.key ? { label: p.label } : {}),
          ...(p.description ? { description: p.description } : {}),
          operation: p.operation!,
        })),
    ],
  };
}

export function toEntity(s: EditorState): Entity {
  const defaults = Object.fromEntries(props(s).filter((p) => p.defaultValue !== undefined).map((p) => [p.key, p.defaultValue]));
  const overrides = s.overrides.filter((o) => Object.keys(o.when).length && Object.keys(o.values).length);
  const linked = s.linked || s.fields.some((f) => f.isDimension || f.operation);
  return { kind: "json-variants/entity", id: s.entryId, ...(linked ? { dimensions: s.id } : {}), defaults, ...(overrides.length ? { overrides } : {}) };
}

/** `when` de la selección actual: una sola opción por dimensión (el formato no admite más). */
export function currentWhen(s: EditorState, picked = s.picked): Record<string, string> {
  const w: Record<string, string> = {};
  for (const d of dims(s)) {
    const p = picked[d.key] ?? [];
    if (p.length === 1) w[d.key] = p[0];
  }
  return w;
}

const sameWhen = (a: Record<string, string>, b: Record<string, string>) => {
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => a[k] === b[k]);
};
export const findRule = (s: EditorState, when: Record<string, string>) => s.overrides.find((o) => sameWhen(o.when, when));

/**
 * El override de `when`; si no existe, se crea. Como gana el último de la lista, uno nuevo va
 * antes del primer override que pide lo mismo y algo más, para no pisar esas excepciones.
 */
export function ensureRule(s: EditorState, when: Record<string, string>): Rule {
  const found = findRule(s, when);
  if (found) return found;
  const rule: Rule = { when: { ...when }, values: {} };
  const at = s.overrides.findIndex((o) => Object.entries(when).every(([k, v]) => o.when[k] === v));
  s.overrides.splice(at < 0 ? s.overrides.length : at, 0, rule);
  return rule;
}

/** Selección explícita para json-variants: las dimensiones sin elegir van vacías (modo default). */
export function selectionFor(s: EditorState, picked = s.picked): Selection {
  const sel: Selection = {};
  for (const d of dims(s)) sel[d.key] = [...(picked[d.key] ?? [])];
  return sel;
}

/**
 * Lo que recibe la aplicación: una dimensión obligatoria (`min` ≥ 1) sin elegir usa su `default`, como en json-variants.
 * Así una combinación se resuelve completa: «white» sola es «white / 42», no el título de los defaults con el precio de «white».
 */
export function pickedOrDefault(s: EditorState, picked = s.picked): Record<string, string[]> {
  return Object.fromEntries(
    dims(s).map((d) => {
      const own = picked[d.key] ?? [];
      return [d.key, !own.length && d.min ? [...(d.default ?? [])] : own];
    }),
  );
}

/** Lo elegido en una dimensión tras tocar `value`: lo quita, lo cambia si admite una sola opción, o lo suma si queda cupo. */
export function toggleValue(d: Field, current: string[], value: string): string[] {
  if (current.includes(value)) return current.filter((x) => x !== value);
  const max = d.max ?? 1;
  if (max === 1) return [value];
  return current.length < max ? [...current, value] : current;
}

export interface Computed {
  result: OverrideResult | null;
  error: string | null;
}

/** Resuelve la entrada con json-variants para una selección. */
export function compute(s: EditorState, picked = s.picked): Computed {
  try {
    return { result: override(toEntity(s), toDimensions(s), selectionFor(s, picked)), error: null };
  } catch (e) {
    return { result: null, error: (e as Error).message };
  }
}

/** Valores de una dimensión: sus opciones disponibles más los valores extra elegidos o usados en un when. */
export function dimensionValues(s: EditorState, d: Field): { value: string; label: string; extra?: boolean }[] {
  const out: { value: string; label: string; extra?: boolean }[] = (d.options ?? []).filter((o) => o.available !== false).map((o) => ({ value: o.value, label: o.label }));
  const known = new Set((d.options ?? []).map((o) => o.value));
  const add = (v?: string) => {
    if (v && !known.has(v)) {
      known.add(v);
      out.push({ value: v, label: v, extra: true });
    }
  };
  (s.picked[d.key] ?? []).forEach(add);
  for (const o of s.overrides) add(o.when[d.key]);
  return out;
}

/** Selecciones válidas de una dimensión: subconjuntos con tamaño entre min y max (vacío si min es 0). */
export function dimensionChoices(s: EditorState, d: Field): string[][] {
  const values = dimensionValues(s, d).map((v) => v.value);
  const lo = Math.max(0, d.min ?? 0), hi = Math.min(values.length, Math.max(1, d.max ?? 1));
  const out: string[][] = [];
  const rec = (start: number, acc: string[]) => {
    if (acc.length >= lo && acc.length <= hi) out.push([...acc]);
    if (acc.length === hi) return;
    for (let i = start; i < values.length; i++) {
      acc.push(values[i]);
      rec(i + 1, acc);
      acc.pop();
    }
  };
  rec(0, []);
  return out.length ? out : [[]];
}

export const variationCount = (s: EditorState) => dims(s).reduce((n, d) => n * dimensionChoices(s, d).length, 1);

export function variations(s: EditorState, limit: number): Selection[] {
  const ds = dims(s), ch = ds.map((d) => dimensionChoices(s, d)), rows: Selection[] = [];
  const rec = (i: number, acc: Selection) => {
    if (rows.length >= limit) return;
    if (i === ds.length) {
      rows.push(clone(acc));
      return;
    }
    for (const c of ch[i]) {
      acc[ds[i].key] = c;
      rec(i + 1, acc);
      if (rows.length >= limit) return;
    }
  };
  rec(0, {});
  return rows;
}

export interface Issue {
  level: "error" | "warning";
  message: string;
}

const jsonType = (v: unknown) => (v === null ? "null" : Array.isArray(v) ? "array" : typeof v);

/** Validación rápida del editor. Un valor fuera de las opciones es una advertencia: las opciones no son estrictas. */
export function validate(s: EditorState, t: (es: string, en: string) => string): Issue[] {
  const out: Issue[] = [];
  const err = (es: string, en: string) => out.push({ level: "error", message: t(es, en) });
  const warn = (es: string, en: string) => out.push({ level: "warning", message: t(es, en) });
  if (!KEY_RE.test(s.id)) err(`El id de las dimensiones «${s.id}» no es una clave válida.`, `Dimensions id "${s.id}" is not a valid key.`);
  if (!KEY_RE.test(s.entryId)) err(`El id de la entrada «${s.entryId}» no es una clave válida.`, `Entry id "${s.entryId}" is not a valid key.`);
  const seen = new Set<string>();
  for (const f of s.fields) {
    if (!KEY_RE.test(f.key)) err(`Clave inválida: «${f.key}».`, `Invalid key: "${f.key}".`);
    if (seen.has(f.key)) err(`Clave duplicada: «${f.key}».`, `Duplicated key: "${f.key}".`);
    seen.add(f.key);
  }
  for (const d of dims(s)) {
    if (!(d.options ?? []).length) err(`La dimensión «${d.key}» no tiene opciones.`, `Dimension "${d.key}" has no options.`);
    if ((d.min ?? 0) > (d.max ?? 1)) err(`La dimensión «${d.key}» tiene min mayor que max.`, `Dimension "${d.key}" has min greater than max.`);
  }
  for (const p of props(s))
    if (p.operation === "push" && p.defaultValue === undefined)
      warn(`«${p.key}» declara push y no tiene valor por defecto: el resultado parte de una lista vacía.`, `"${p.key}" declares push and has no default value: the result starts from an empty list.`);
  const byKey = new Map(props(s).map((p) => [p.key, p]));
  s.overrides.forEach((o, i) => {
    for (const k in o.when) {
      const d = dims(s).find((x) => x.key === k);
      // Sin documento de dimensiones los when son libres: la selección se usa tal como llega.
      if (!d) (toEntity(s).dimensions === undefined ? warn : err)(`Override ${i + 1}: when usa «${k}», que no es una dimensión.`, `Override ${i + 1}: when uses "${k}", which is not a dimension.`);
      else if (!(d.options ?? []).some((x) => x.value === o.when[k]))
        warn(
          `Override ${i + 1}: «${o.when[k]}» no está entre las opciones de «${k}». Es un valor extra válido, pero json-variants lo descarta hasta que lo agregues a options.`,
          `Override ${i + 1}: "${o.when[k]}" is not one of the options of "${k}". It is a valid extra value, but json-variants discards it until you add it to options.`,
        );
    }
    for (const [k, v] of Object.entries(o.values)) {
      const p = byKey.get(k);
      if (!p) {
        err(`Override ${i + 1}: values usa «${k}», que no es una propiedad.`, `Override ${i + 1}: values uses "${k}", which is not a property.`);
        continue;
      }
      const from = jsonType(p.defaultValue), to = jsonType(v);
      if (p.operation !== "push" && p.defaultValue !== undefined && from !== to && from !== "null" && to !== "null")
        err(`Override ${i + 1}: «${k}» cambia de tipo, de ${from} a ${to}.`, `Override ${i + 1}: "${k}" changes type, from ${from} to ${to}.`);
    }
  });
  return out;
}

/** Peso de un texto en bytes UTF-8, con unidad B, KB, MB o GB. */
export function byteSize(text: string, locale: string): string {
  let b = new TextEncoder().encode(text).length;
  const units = ["B", "KB", "MB", "GB"];
  let i = 0;
  while (b >= 1024 && i < units.length - 1) {
    b /= 1024;
    i++;
  }
  return `${i ? b.toLocaleString(locale, { maximumFractionDigits: 1 }) : b} ${units[i]}`;
}
