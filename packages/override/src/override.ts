// override.js: resuelve una entidad override/entity con su override/behavior
// siguiendo el algoritmo del README (secciones «Paso 1» a «Paso 6»).

import { matcherFor, defaultMatchers, type Matcher } from "./matchers.ts";

export { literal, locale, PlainDate, PlainDateTime, ZonedDateTime, PlainYearMonth, PlainMonthDay, PlainTime, PlainZoned, semver, matcherFor, withLogic, defaultMatchers, type Matcher } from "./matchers.ts";

export type Operation = "override" | "replace" | "sum" | "subtract" | "multiply" | "divide" | "customize";

/**
 * Reducer propio de una dimensión (solo en código: no es JSON). Recibe el valor acumulado
 * y el operando del override, y devuelve el nuevo valor.
 */
export type Reducer = (current: any, operand: any, ctx: ReducerContext) => unknown;

export interface ReducerContext {
  key: string;
  /** Tipo simbólico declarado en `entity.types`. */
  type: string | undefined;
  when: Record<string, string>;
}

export interface Option {
  value: string;
  label?: string;
  available?: boolean;
}

export interface Dimension {
  key: string;
  label?: string;
  /**
   * Extensión exclusiva de override.js (no es parte del estándar).
   * Elige el matcher de la dimensión: `"locale"` (Intl.Locale: `es-CL` hace match
   * con `es`), `"PlainDate"`, `"PlainDateTime"`, `"ZonedDateTime"`, `"PlainYearMonth"`, `"PlainMonthDay"`, `"PlainTime"` (como Temporal, con rangos y operadores), `"PlainZoned"` (compara solo la zona) y `"semver"` (versiones y rangos de semver), directamente
   * una función `Matcher` propia (solo en código: no es JSON).
   * Sin `type`, la comparación es literal.
   */
  type?: string | Matcher;
  /** Operación estándar, o un reducer `(a, b) => c` propio (extensión de override.js). */
  behavior: Operation | Reducer;
  operations?: Record<string, Operation | Reducer>;
  min: number;
  max: number;
  default?: string[];
  options: Option[];
}

export interface Behavior {
  kind: "override/behavior";
  id: string;
  label?: string;
  dimensions: Dimension[];
}

export interface OverrideRule {
  when: Record<string, string>;
  values: Record<string, unknown>;
}

export interface Entity {
  kind: "override/entity";
  id: string;
  behavior: string;
  /**
   * Pista simbólica del tipo de cada clave. Los tipos conocidos son `money`, `number`,
   * `integer`, `text`, `color`, `image`, `boolean`, `list` y `object`, pero puede ser
   * cualquier nombre que defina la app (p. ej. `currency` para un valor
   * `{ "$type": "currency", "currency": "CLP", "value": 50000 }`).
   */
  types?: Record<string, string>;
  defaults: Record<string, any>;
  overrides?: OverrideRule[];
}

export type Selection = Record<string, string[]>;

/** Un paso de la resolución: cómo se obtuvo cada valor seleccionado o calculado. */
export type TraceStep =
  | {
      step: "selection";
      dimension: string;
      /** De dónde salió la elección: lo pedido, los `default` del comportamiento o nada. */
      source: "picked" | "default" | "none";
      requested: string[];
      chosen: string[];
      discarded: { value: string; reason: "unknown" | "unavailable" }[];
    }
  | { step: "defaults"; keys: string[] }
  | {
      step: "override" | "replace" | "sum" | "subtract" | "multiply" | "divide";
      key: string;
      when: Record<string, string>;
      /** Posición del override en `entity.overrides`. */
      index: number;
      operand: unknown;
      from: unknown;
      to: unknown;
    }
  | { step: "reducer"; key: string; when: Record<string, string>; index: number; operand: unknown; from: unknown; to: unknown }
  | { step: "customization"; dimension: string; chosen: string[] };

export interface OverrideResult {
  values: Record<string, any>;
  selection: Selection;
  customization: Selection;
  complete: boolean;
  incomplete: string[];
  soldOut: boolean;
  /** Pasos en el orden en que se aplicaron. */
  trace: TraceStep[];
}

const PLAIN = new Set(["text", "color", "image", "boolean", "list", "object"]);

export type ArithmeticOperation = "sum" | "subtract" | "multiply" | "divide";

const isObj = (x: unknown): x is Record<string, unknown> => x !== null && typeof x === "object" && !Array.isArray(x);

/**
 * Operaciones estándar como reducers: `override.behaviors.sum`, etc. Se pueden usar como
 * `behavior` de una dimensión, componer dentro de un reducer propio o llamar directo.
 * Usadas como `behavior`, el motor las trata igual que su nombre (`"sum"`).
 */
export const behaviors = {
  override: (a: any, b: any) => (isObj(a) && isObj(b) ? { ...a, ...structuredClone(b) } : structuredClone(b)),
  replace: (_a: any, b: any) => structuredClone(b),
  sum: (a: any, b: any) => defaultOperate("sum", a, b, "sum"),
  subtract: (a: any, b: any) => defaultOperate("subtract", a, b, "subtract"),
  multiply: (a: any, b: any) => defaultOperate("multiply", a, b, "multiply"),
  divide: (a: any, b: any) => defaultOperate("divide", a, b, "divide"),
} satisfies Record<Exclude<Operation, "customize">, Reducer>;

const NAME_OF = new Map<Function, Operation>(Object.entries(behaviors).map(([n, f]) => [f, n as Operation]));

function defaultOperate(op: ArithmeticOperation, a: unknown, b: unknown, strict?: string): any {
  if (typeof a !== "number" || typeof b !== "number") {
    if (strict) throw new TypeError(`${strict} requiere números`);
    return undefined;
  }
  return op === "multiply" ? a * b : op === "divide" ? a / b : op === "sum" ? a + b : a - b;
}
const ARITHMETIC = new Set<string>(["sum", "subtract", "multiply", "divide"]);
const isObject = (x: unknown): x is Record<string, unknown> =>
  x !== null && typeof x === "object" && !Array.isArray(x);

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

function completeSelection(
  behavior: Behavior,
  picked: Selection,
  emit: (s: TraceStep) => void,
) {
  const selection: Selection = {};
  const incomplete: string[] = [];
  for (const d of behavior.dimensions) {
    const isOpt = (o: Option, v: string) => matcherFor(d.type)(o.value, v);
    const valid = (v: string) => d.options.some((o) => isOpt(o, v) && o.available !== false);
    const source = picked[d.key] ? "picked" : d.default ? "default" : "none";
    const requested = [...new Set(picked[d.key] ?? d.default ?? [])];
    const chosen = requested.filter(valid);
    emit({
      step: "selection",
      dimension: d.key,
      source,
      requested,
      chosen,
      discarded: requested
        .filter((v) => !valid(v))
        .map((value) => ({
          value,
          reason: d.options.some((o) => isOpt(o, value)) ? ("unavailable" as const) : ("unknown" as const),
        })),
    });
    if (chosen.length > d.max) {
      throw new RangeError(`${d.key}: se eligieron ${chosen.length} opciones y el máximo es ${d.max}`);
    }
    if (chosen.length < d.min) incomplete.push(d.key);
    selection[d.key] = chosen;
  }
  return { selection, incomplete };
}

function operationFor(entity: Entity, behavior: Behavior, ov: OverrideRule, key: string): Operation | Reducer {
  const ops = Object.keys(ov.when).map((dk) => {
    const d = behavior.dimensions.find((x) => x.key === dk)!;
    const op = d.operations?.[key] ?? d.behavior;
    return typeof op === "function" ? NAME_OF.get(op) ?? op : op;
  });
  // Un reducer propio manda sobre las operaciones estándar.
  const reducer = ops.find((o): o is Reducer => typeof o === "function");
  if (reducer) return reducer;
  const arithmetic = ops.find((o) => ARITHMETIC.has(o as string)) as Operation | undefined;
  const type = entity.types?.[key];
  // Numéricos y tipos personalizados admiten aritmética; text, color, etc. no.
  if (arithmetic && type !== undefined && !PLAIN.has(type)) return arithmetic;
  return ops.includes("replace") ? "replace" : "override";
}

/** Resuelve una variación de `entity` según `behavior` y las opciones elegidas en `picked`. */
export function override(entity: Entity, behavior: Behavior, picked: Selection = {}): OverrideResult {
  if (entity.behavior !== behavior.id) {
    throw new Error(`la entidad ${entity.id} usa el comportamiento ${entity.behavior}, no ${behavior.id}`);
  }
  const trace: TraceStep[] = [];
  const emit = traceEnabled() ? (s: TraceStep) => void trace.push(s) : () => {};
  const { selection, incomplete } = completeSelection(behavior, picked, emit);
  const values: Record<string, any> = structuredClone(entity.defaults);
  emit({ step: "defaults", keys: Object.keys(values) });

  const matched = (entity.overrides ?? [])
    .map((ov, index) => ({ ov, index }))
    .filter(({ ov }) =>
      Object.entries(ov.when).every(([k, v]) => {
        const d = behavior.dimensions.find((x) => x.key === k);
        return selection[k]?.some((c) => matcherFor(d?.type)(v, c));
      }),
    );

  // Fase 1: override/replace, de menos a más condiciones; empate por orden de lista.
  const bySpecificity = [...matched].sort(
    (a, b) => Object.keys(a.ov.when).length - Object.keys(b.ov.when).length || a.index - b.index,
  );
  for (const { ov, index } of bySpecificity) {
    for (const [k, v] of Object.entries(ov.values)) {
      const op = operationFor(entity, behavior, ov, k);
      if (typeof op === "function") continue;
      const from = structuredClone(values[k]);
      if (op === "replace") values[k] = structuredClone(v);
      else if (op === "override") {
        values[k] = isObject(values[k]) && isObject(v) ? { ...values[k], ...structuredClone(v) } : structuredClone(v);
      } else continue;
      emit({ step: op, key: k, when: ov.when, index, operand: v, from, to: structuredClone(values[k]) });
    }
  }

  // Fases 2 y 3: aritmética, en orden de lista; los agregados se acumulan.
  for (const phase of [["multiply", "divide"], ["sum", "subtract"]]) {
    for (const { ov, index } of matched) {
      for (const [k, v] of Object.entries(ov.values)) {
        const op = operationFor(entity, behavior, ov, k);
        if (typeof op === "function" || !phase.includes(op)) continue;
        const from = values[k];
        const type = entity.types?.[k];
        const to = defaultOperate(op as ArithmeticOperation, from, v);
        if (to === undefined) {
          throw new TypeError(
            `${k}${type ? ` (${type})` : ""}: ${op} requiere números; usa un reducer (behavior como función) para valores de este tipo`,
          );
        }
        values[k] = to;
        emit({ step: op as "sum", key: k, when: ov.when, index, operand: v, from, to: values[k] });
      }
    }
  }

  // Fase 4: reducers propios, en orden de lista, sobre el resultado de las fases anteriores.
  for (const { ov, index } of matched) {
    for (const [k, v] of Object.entries(ov.values)) {
      const op = operationFor(entity, behavior, ov, k);
      if (typeof op !== "function") continue;
      const from = values[k];
      values[k] = op(from, v, { key: k, type: entity.types?.[k], when: ov.when });
      emit({ step: "reducer", key: k, when: ov.when, index, operand: v, from, to: values[k] });
    }
  }

  const customization: Selection = {};

  for (const d of behavior.dimensions) {
    if (d.behavior === "customize") {
      customization[d.key] = selection[d.key];
      emit({ step: "customization", dimension: d.key, chosen: selection[d.key] });
    }
  }

  return {
    values,
    selection,
    customization,
    complete: incomplete.length === 0,
    incomplete,
    soldOut: typeof values.stock === "number" && values.stock <= 0,
    trace,
  };
}

override.behaviors = behaviors;
/** Los matchers incluidos por nombre: `override.matchers.literal`, `override.matchers.semver`… (mismo objeto que `defaultMatchers`). */
override.matchers = defaultMatchers;

export default override;
