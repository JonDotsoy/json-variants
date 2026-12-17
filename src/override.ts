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

export interface OverrideResult {
  values: Record<string, any>;
  selection: Selection;
  customization: Selection;
  complete: boolean;
  incomplete: string[];
  soldOut: boolean;
}

const NUMERIC = new Set(["money", "number", "integer"]);
const ARITHMETIC = new Set<string>(["sum", "subtract", "multiply", "divide"]);
const isObject = (x: unknown): x is Record<string, unknown> =>
  x !== null && typeof x === "object" && !Array.isArray(x);

function completeSelection(behavior: Behavior, picked: Selection) {
  const selection: Selection = {};
  const incomplete: string[] = [];
  for (const d of behavior.dimensions) {
    const valid = (v: string) => d.options.some((o) => o.value === v && o.available !== false);
    const chosen = [...new Set(picked[d.key] ?? d.default ?? [])].filter(valid);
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
  const { selection, incomplete } = completeSelection(behavior, picked);
  const values: Record<string, any> = structuredClone(entity.defaults);

  const matched = (entity.overrides ?? [])
    .map((ov, index) => ({ ov, index }))
    .filter(({ ov }) => Object.entries(ov.when).every(([k, v]) => selection[k]?.includes(v)));

  // Fase 1: override/replace, de menos a más condiciones; empate por orden de lista.
  const bySpecificity = [...matched].sort(
    (a, b) => Object.keys(a.ov.when).length - Object.keys(b.ov.when).length || a.index - b.index,
  );
  for (const { ov } of bySpecificity) {
    for (const [k, v] of Object.entries(ov.values)) {
      const op = operationFor(entity, behavior, ov, k);
      if (op === "replace") values[k] = structuredClone(v);
      else if (op === "override") {
        values[k] = isObject(values[k]) && isObject(v) ? { ...values[k], ...structuredClone(v) } : structuredClone(v);
      }
    }
  }

  // Fases 2 y 3: aritmética, en orden de lista; los agregados se acumulan.
  for (const phase of [["multiply", "divide"], ["sum", "subtract"]]) {
    for (const { ov } of matched) {
      for (const [k, v] of Object.entries(ov.values)) {
        const op = operationFor(entity, behavior, ov, k);
        if (!phase.includes(op)) continue;
        const n = v as number;
        if (op === "multiply") values[k] *= n;
        else if (op === "divide") values[k] /= n;
        else if (op === "sum") values[k] += n;
        else values[k] -= n;
      }
    }
  }

  const customization: Selection = {};

  for (const d of behavior.dimensions) {
    if (d.behavior === "customize") customization[d.key] = selection[d.key];
  }

  return {
    values,
    selection,
    customization,
    complete: incomplete.length === 0,
    incomplete,
    soldOut: typeof values.stock === "number" && values.stock <= 0,
  };
}

export default override;
