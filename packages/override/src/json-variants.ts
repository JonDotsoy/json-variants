// json-variants: resuelve una entidad json-variants/entity con su documento json-variants/dimensions
// siguiendo el algoritmo de la sección 8 del estándar v1.

import { matcherFor, defaultMatchers, type Matcher } from "./matchers.ts";

export { literal, locale, PlainDate, PlainDateTime, ZonedDateTime, PlainYearMonth, PlainMonthDay, PlainTime, PlainZoned, semver, matcherFor, withLogic, defaultMatchers, type Matcher } from "./matchers.ts";
export { compile, type CompileOptions, type Row } from "./compile.ts";

/** Cómo se combina una propiedad: `override` sobrescribe, `push` agrega a una lista y `merge` aplica un JSON Merge Patch. */
export type Operation = "override" | "push" | "merge";

export interface Option {
  value: string;
  label?: string;
  available?: boolean;
}

/** Algo que se elige: tiene `options`, y sus `key` se usan en los `when`. */
export interface SelectionDimension {
  key: string;
  label?: string;
  description?: string;
  /**
   * Extensión exclusiva de json-variants (no es parte del estándar).
   * Elige el matcher de la dimensión: `"locale"` (Intl.Locale: `es-CL` hace match
   * con `es`), `"PlainDate"`, `"PlainDateTime"`, `"ZonedDateTime"`, `"PlainYearMonth"`, `"PlainMonthDay"`, `"PlainTime"` (como Temporal, con rangos y operadores), `"PlainZoned"` (compara solo la zona) y `"semver"` (versiones y rangos de semver), directamente
   * una función `Matcher` propia (solo en código: no es JSON).
   * Sin `type`, la comparación es literal.
   */
  type?: string | Matcher;
  /** Mínimo de opciones a elegir. Por defecto 1. */
  min?: number;
  /** Máximo de opciones a elegir. Por defecto 1. */
  max?: number;
  default?: string[];
  options: Option[];
  operation?: undefined;
}

/** No se elige: declara la operación de la propiedad que se llama igual que `key`. */
export interface PropertyDimension {
  key: string;
  label?: string;
  description?: string;
  operation: Operation;
  options?: undefined;
}

export type Dimension = SelectionDimension | PropertyDimension;

/** Documento `json-variants/dimensions`. */
export interface Dimensions {
  kind: "json-variants/dimensions";
  id: string;
  label?: string;
  description?: string;
  dimensions: Dimension[];
}

export interface OverrideRule {
  when: Record<string, string>;
  values: Record<string, unknown>;
}

/** Documento `json-variants/entity`. */
export interface Entity {
  kind: "json-variants/entity";
  id: string;
  /** `id` del documento de dimensiones. Sin este campo, todo se sobrescribe. */
  dimensions?: string;
  defaults: Record<string, any>;
  overrides?: OverrideRule[];
}

export type Selection = Record<string, string[]>;

/** Un paso de la resolución: cómo se obtuvo cada valor seleccionado o calculado. */
export type TraceStep =
  | {
      step: "selection";
      dimension: string;
      /** De dónde salió la elección: lo pedido, los `default` de la dimensión o nada. */
      source: "picked" | "default" | "none";
      requested: string[];
      chosen: string[];
      discarded: { value: string; reason: "unknown" | "unavailable" }[];
    }
  | { step: "defaults"; keys: string[] }
  /** Propiedades con `push`: su valor por defecto pasa a ser una lista. */
  | { step: "list"; keys: string[] }
  | {
      step: Operation;
      key: string;
      when: Record<string, string>;
      /** Posición del override en `entity.overrides`. */
      index: number;
      operand: unknown;
      from: unknown;
      to: unknown;
    };

export interface OverrideResult {
  /** Valores finales. Una propiedad con `push` siempre es una lista. */
  values: Record<string, any>;
  /** Selección completada, incluidas las elecciones que ningún override usa. */
  selection: Selection;
  complete: boolean;
  incomplete: string[];
  soldOut: boolean;
  /** Pasos en el orden en que se aplicaron. */
  trace: TraceStep[];
}

const isObj = (x: unknown): x is Record<string, unknown> => x !== null && typeof x === "object" && !Array.isArray(x);
const isSelection = (d: Dimension): d is SelectionDimension => d.options !== undefined;
const toList = (x: unknown): unknown[] => (Array.isArray(x) ? x : [x]);

// Toda clave es un dato, también `constructor` o `__proto__`: se leen solo propiedades
// propias y se escribe sin pasar por el setter del prototipo.
const get = <V>(o: Record<string, V>, k: string): V | undefined => (Object.hasOwn(o, k) ? o[k] : undefined);
const put = <V>(o: Record<string, V>, k: string, value: V) =>
  void Object.defineProperty(o, k, { value, writable: true, enumerable: true, configurable: true });

/** Sobrescribe `a` con `b`. Dos objetos se combinan clave a clave, en un solo nivel. */
const combine = (a: unknown, b: unknown) => (isObj(a) && isObj(b) ? { ...a, ...structuredClone(b) } : structuredClone(b));

/**
 * JSON Merge Patch (RFC 7396): un objeto se combina en todos sus niveles y un campo con `null`
 * se elimina. Cualquier otro valor de `patch` (lista, texto, número o `null`) reemplaza a `target`.
 */
function mergePatch(target: unknown, patch: unknown): unknown {
  if (!isObj(patch)) return structuredClone(patch);
  const out: Record<string, unknown> = isObj(target) ? { ...target } : {};
  for (const [k, v] of Object.entries(patch)) {
    if (v === null) delete out[k];
    else put(out, k, mergePatch(get(out, k), v));
  }
  return out;
}

const OFF = new Set(["0", "false", "off", "no"]);

/**
 * El trace está activo por defecto. Se apaga con `OVERRIDE_TRACE=0|false|off|no`:
 * como variable de ambiente (Node, Bun) o como `globalThis.OVERRIDE_TRACE` (navegador).
 * Con el trace apagado, `result.trace` es `[]`.
 */
function traceEnabled(): boolean {
  const g = globalThis as any;
  const raw = g.OVERRIDE_TRACE ?? g.process?.env?.OVERRIDE_TRACE;
  return raw === undefined || raw === null || !(raw === false || OFF.has(String(raw).toLowerCase()));
}

function completeSelection(dimensions: SelectionDimension[], picked: Selection, emit: (s: TraceStep) => void) {
  const selection: Selection = {};
  const incomplete: string[] = [];
  for (const d of dimensions) {
    const isOpt = (o: Option, v: string) => matcherFor(d.type)(o.value, v);
    const valid = (v: string) => d.options.some((o) => isOpt(o, v) && o.available !== false);
    const asked = get(picked, d.key);
    const requested = [...new Set(asked ?? d.default ?? [])];
    const chosen = requested.filter(valid);
    emit({
      step: "selection",
      dimension: d.key,
      source: asked ? "picked" : d.default ? "default" : "none",
      requested,
      chosen,
      discarded: requested
        .filter((v) => !valid(v))
        .map((value) => ({
          value,
          reason: d.options.some((o) => isOpt(o, value)) ? ("unavailable" as const) : ("unknown" as const),
        })),
    });
    const max = d.max ?? 1;
    if (chosen.length > max) {
      throw new RangeError(`${d.key}: se eligieron ${chosen.length} opciones y el máximo es ${max}`);
    }
    if (chosen.length < (d.min ?? 1)) incomplete.push(d.key);
    put(selection, d.key, chosen);
  }
  return { selection, incomplete };
}

/**
 * Dimensiones que usa la entidad. Si declara `dimensions`, el documento es obligatorio: sin él,
 * una propiedad con `push` o `merge` se sobrescribiría y el resultado sería incorrecto.
 */
function dimensionsOf(entity: Entity, doc: Dimensions | null | undefined): Dimension[] | null {
  for (const d of [entity, doc]) {
    const kind: string = d?.kind ?? "";
    if (kind.startsWith("override/")) {
      throw new Error(`${d!.id}: el kind «${kind}» ya no existe: usa «${kind.replace("override/", "json-variants/")}»`);
    }
  }
  if ("behavior" in entity) {
    throw new Error(`la entidad ${entity.id} usa «behavior», que ya no existe: declara «dimensions» con un documento json-variants/dimensions`);
  }
  if (entity.dimensions === undefined) return null;
  if (!doc) throw new Error(`la entidad ${entity.id} necesita el documento de dimensiones ${entity.dimensions}`);
  if (entity.dimensions !== doc.id) {
    throw new Error(`la entidad ${entity.id} usa el documento de dimensiones ${entity.dimensions}, no ${doc.id}`);
  }
  return doc.dimensions;
}

/**
 * Resuelve una variación de `entity` con las opciones elegidas en `picked`. `dimensions` es el
 * documento que la entidad nombra; si no nombra ninguno, se omite (`undefined` o `null`).
 */
export function override(entity: Entity, dimensions?: Dimensions | null, picked: Selection = {}): OverrideResult {
  const all = dimensionsOf(entity, dimensions);
  const trace: TraceStep[] = [];
  const emit = traceEnabled() ? (s: TraceStep) => void trace.push(s) : () => {};
  const selectable = (all ?? []).filter(isSelection);
  const { selection, incomplete } = all
    ? completeSelection(selectable, picked, emit)
    : { selection: structuredClone(picked), incomplete: [] };
  const values: Record<string, any> = structuredClone(entity.defaults);
  emit({ step: "defaults", keys: Object.keys(values) });

  const types = new Map(selectable.map((d) => [d.key, d.type]));
  const push = new Set((all ?? []).filter((d) => d.operation === "push").map((d) => d.key));

  // El valor por defecto de una propiedad con `push` pasa a ser una lista.
  for (const key of push) put(values, key, Object.hasOwn(values, key) ? toList(values[key]) : []);
  if (push.size) emit({ step: "list", keys: [...push] });
  const patched = new Set((all ?? []).filter((d) => d.operation === "merge").map((d) => d.key));

  // Cada override que coincide se aplica en el orden de la lista: en cada clave queda el último
  // valor, las propiedades con `push` los acumulan todos y las de `merge` se parchan una tras otra.
  for (const [index, ov] of (entity.overrides ?? []).entries()) {
    const matches = Object.entries(ov.when).every(([k, v]) => get(selection, k)?.some((c) => matcherFor(types.get(k))(v, c)));
    if (!matches) continue;
    for (const [key, operand] of Object.entries(ov.values)) {
      const step: Operation = push.has(key) ? "push" : patched.has(key) ? "merge" : "override";
      const from = get(values, key);
      const to = step === "push" ? [...(from as unknown[]), ...structuredClone(toList(operand))] : step === "merge" ? mergePatch(from, operand) : combine(from, operand);
      put(values, key, to);
      emit({ step, key, when: ov.when, index, operand, from, to: structuredClone(to) });
    }
  }

  const stock = get(values, "stock");
  return {
    values,
    selection,
    complete: incomplete.length === 0,
    incomplete,
    soldOut: typeof stock === "number" && stock <= 0,
    trace,
  };
}

/** Los matchers incluidos por nombre: `override.matchers.literal`, `override.matchers.semver`… (mismo objeto que `defaultMatchers`). */
override.matchers = defaultMatchers;

export default override;
