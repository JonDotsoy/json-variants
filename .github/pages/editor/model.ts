// Modelo del editor: convierte los documentos override/behavior y override/entity en el
// estado que edita la interfaz, y vuelve a armarlos. Los cálculos los hace override.js.
import { override, type Behavior, type Entity, type Operation, type OverrideResult } from "../../../packages/override/src/override.ts";

export type EditorType = "text" | "textarea" | "number" | "boolean" | "date" | "color" | "url" | "json";
export const EDITOR_TYPES: EditorType[] = ["text", "textarea", "number", "boolean", "date", "color", "url", "json"];
export const OPERATIONS: Operation[] = ["override", "replace", "sum", "subtract", "multiply", "divide", "customize"];

export interface OptionDraft {
  value: string;
  label: string;
  available?: false;
}

/** Un campo del editor: una propiedad de la entrada o una dimensión del behavior. */
export interface Field {
  uid: string;
  key: string;
  label: string;
  /** Tipo de dato del formulario. Es solo del editor: no se guarda en el JSON. */
  editorType: EditorType;
  isDimension: boolean;
  // Propiedad
  defaultValue?: unknown;
  // Dimensión
  behavior?: Operation;
  min?: number;
  max?: number;
  default?: string[];
  operations?: Record<string, Operation>;
  options?: OptionDraft[];
  type?: string;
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
  fields: Field[];
  overrides: Rule[];
  /** Opciones elegidas por dimensión. Un arreglo vacío es «modo default». */
  picked: Record<string, string[]>;
}

export type Selection = Record<string, string[]>;

let seq = 0;
export const uid = () => `f${Date.now().toString(36)}${(seq++).toString(36)}`;
export const KEY_RE = /^[A-Za-z0-9]+(-[A-Za-z0-9]+)*$/;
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

export function fromDocuments(behavior: Partial<Behavior> | null, entity: Partial<Entity> | null): EditorState {
  const fields: Field[] = [];
  for (const [key, value] of Object.entries(entity?.defaults ?? {})) {
    fields.push({ uid: uid(), key, label: key, editorType: inferEditorType(key, value), isDimension: false, defaultValue: clone(value) });
  }
  for (const d of behavior?.dimensions ?? []) {
    fields.push({
      uid: uid(),
      key: d.key,
      label: d.label ?? d.key,
      editorType: "text",
      isDimension: true,
      behavior: typeof d.behavior === "string" ? d.behavior : "override",
      min: d.min ?? 0,
      max: d.max ?? 1,
      default: [...(d.default ?? [])],
      operations: Object.fromEntries(Object.entries(d.operations ?? {}).filter(([, v]) => typeof v === "string")) as Record<string, Operation>,
      options: (d.options ?? []).map((o) => ({ value: o.value, label: o.label ?? o.value, ...(o.available === false ? { available: false as const } : {}) })),
      ...(typeof d.type === "string" ? { type: d.type } : {}),
      ...((d as { description?: string }).description ? { description: (d as { description?: string }).description } : {}),
    });
  }
  const picked: Selection = {};
  for (const d of behavior?.dimensions ?? []) picked[d.key] = [];
  return {
    id: behavior?.id ?? "new",
    label: behavior?.label ?? "",
    entryId: entity?.id ?? "new-entry",
    fields,
    overrides: clone(entity?.overrides ?? []) as Rule[],
    picked,
  };
}

export const dims = (s: EditorState) => s.fields.filter((f) => f.isDimension);
export const props = (s: EditorState) => s.fields.filter((f) => !f.isDimension);

export function toBehavior(s: EditorState): Behavior {
  return {
    kind: "override/behavior",
    id: s.id,
    ...(s.label ? { label: s.label } : {}),
    dimensions: dims(s).map((d) => ({
      key: d.key,
      label: d.label,
      ...((d as { description?: string }).description ? { description: (d as { description?: string }).description } : {}),
      ...(d.type ? { type: d.type } : {}),
      behavior: d.behavior ?? "override",
      ...(d.behavior !== "customize" && d.operations && Object.keys(d.operations).length ? { operations: d.operations } : {}),
      min: d.min ?? 0,
      max: d.max ?? 1,
      ...(d.default && d.default.length ? { default: d.default } : {}),
      options: (d.options ?? []).map((o) => ({ value: o.value, label: o.label, ...(o.available === false ? { available: false } : {}) })),
    })),
  } as Behavior;
}

export function toEntity(s: EditorState): Entity {
  const defaults: Record<string, unknown> = {};
  for (const p of props(s)) defaults[p.key] = p.defaultValue;
  const overrides = s.overrides.filter((o) => Object.keys(o.when).length && Object.keys(o.values).length);
  return { kind: "override/entity", id: s.entryId, behavior: s.id, defaults, ...(overrides.length ? { overrides } : {}) } as Entity;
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

/** Selección explícita para override.js: las dimensiones sin elegir van vacías (modo default). */
export function selectionFor(s: EditorState, picked = s.picked): Selection {
  const sel: Selection = {};
  for (const d of dims(s)) sel[d.key] = [...(picked[d.key] ?? [])];
  return sel;
}

export interface Computed {
  result: OverrideResult | null;
  error: string | null;
}

/** Resuelve la entrada con override.js para una selección. */
export function compute(s: EditorState, picked = s.picked): Computed {
  try {
    return { result: override(toEntity(s), toBehavior(s), selectionFor(s, picked)), error: null };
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

/** Validación rápida del editor. Un valor fuera de las opciones es una advertencia: las opciones no son estrictas. */
export function validate(s: EditorState, t: (es: string, en: string) => string): Issue[] {
  const out: Issue[] = [];
  const err = (es: string, en: string) => out.push({ level: "error", message: t(es, en) });
  const warn = (es: string, en: string) => out.push({ level: "warning", message: t(es, en) });
  if (!KEY_RE.test(s.id)) err(`El id del behavior «${s.id}» no es una clave válida.`, `Behavior id "${s.id}" is not a valid key.`);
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
  const pk = new Set(props(s).map((p) => p.key));
  s.overrides.forEach((o, i) => {
    for (const k in o.when) {
      const d = dims(s).find((x) => x.key === k);
      if (!d) err(`Override ${i + 1}: when usa «${k}», que no es una dimensión.`, `Override ${i + 1}: when uses "${k}", which is not a dimension.`);
      else if (!(d.options ?? []).some((x) => x.value === o.when[k]))
        warn(
          `Override ${i + 1}: «${o.when[k]}» no está entre las opciones de «${k}». Es un valor extra válido, pero override.js lo descarta hasta que lo agregues a options.`,
          `Override ${i + 1}: "${o.when[k]}" is not one of the options of "${k}". It is a valid extra value, but override.js discards it until you add it to options.`,
        );
    }
    for (const k in o.values) if (!pk.has(k)) err(`Override ${i + 1}: values usa «${k}», que no es una propiedad.`, `Override ${i + 1}: values uses "${k}", which is not a property.`);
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
