// override.js: resuelve una entidad override/entity con su override/behavior
// siguiendo el algoritmo del README (secciones «Paso 1» a «Paso 6»).

export type Operation = "override" | "replace" | "sum" | "subtract" | "multiply" | "divide" | "customize";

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
   * `"locale"`: los valores se interpretan con `Intl.Locale` y un valor elegido
   * como `es-CL` hace match con las opciones y los `when` de `es` (y de `es-CL`).
   */
  type?: "locale";
  behavior: Operation;
  operations?: Record<string, Operation>;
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

const NUMERIC = new Set(["money", "number", "integer"]);
const ARITHMETIC = new Set<string>(["sum", "subtract", "multiply", "divide"]);
const isObject = (x: unknown): x is Record<string, unknown> =>
  x !== null && typeof x === "object" && !Array.isArray(x);

/** ¿`pattern` (p. ej. `es`) cubre a `value` (p. ej. `es-CL`)? Idioma igual y, si el patrón fija script o región, también iguales. */
export function localeMatches(pattern: string, value: string): boolean {
  if (pattern === value) return true;
  try {
    const p = new Intl.Locale(pattern);
    const v = new Intl.Locale(value);
    return p.language === v.language && (!p.script || p.script === v.script) && (!p.region || p.region === v.region);
  } catch {
    return false;
  }
}

const valueMatches = (d: Dimension | undefined, pattern: string, value: string) =>
  d?.type === "locale" ? localeMatches(pattern, value) : pattern === value;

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

function completeSelection(behavior: Behavior, picked: Selection, emit: (s: TraceStep) => void) {
  const selection: Selection = {};
  const incomplete: string[] = [];
  for (const d of behavior.dimensions) {
    const isOpt = (o: Option, v: string) => valueMatches(d, o.value, v);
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

function operationFor(entity: Entity, behavior: Behavior, ov: OverrideRule, key: string): Operation {
  const ops = Object.keys(ov.when).map((dk) => {
    const d = behavior.dimensions.find((x) => x.key === dk)!;
    return d.operations?.[key] ?? d.behavior;
  });
  const arithmetic = ops.find((o) => ARITHMETIC.has(o));
  if (arithmetic && NUMERIC.has(entity.types?.[key] ?? "")) return arithmetic;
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
        return selection[k]?.some((c) => valueMatches(d, v, c));
      }),
    );

  // Fase 1: override/replace, de menos a más condiciones; empate por orden de lista.
  const bySpecificity = [...matched].sort(
    (a, b) => Object.keys(a.ov.when).length - Object.keys(b.ov.when).length || a.index - b.index,
  );
  for (const { ov, index } of bySpecificity) {
    for (const [k, v] of Object.entries(ov.values)) {
      const op = operationFor(entity, behavior, ov, k);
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
        if (!phase.includes(op)) continue;
        const n = v as number;
        const from = values[k];
        if (op === "multiply") values[k] *= n;
        else if (op === "divide") values[k] /= n;
        else if (op === "sum") values[k] += n;
        else values[k] -= n;
        emit({ step: op as "sum", key: k, when: ov.when, index, operand: v, from, to: values[k] });
      }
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

export default override;
