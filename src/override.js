// override.js: resuelve una entidad override/entity con su override/behavior
// siguiendo el algoritmo del README (secciones «Paso 1» a «Paso 6»).

const NUMERIC = new Set(["money", "number", "integer"]);
const ARITHMETIC = new Set(["sum", "subtract", "multiply", "divide"]);
const isObject = (x) => x !== null && typeof x === "object" && !Array.isArray(x);

function completeSelection(behavior, picked) {
  const selection = {};
  const incomplete = [];
  for (const d of behavior.dimensions) {
    const valid = (v) => d.options.some((o) => o.value === v && o.available !== false);
    const chosen = [...new Set(picked[d.key] ?? d.default ?? [])].filter(valid);
    if (chosen.length > d.max) {
      throw new RangeError(`${d.key}: se eligieron ${chosen.length} opciones y el máximo es ${d.max}`);
    }
    if (chosen.length < d.min) incomplete.push(d.key);
    selection[d.key] = chosen;
  }
  return { selection, incomplete };
}

function operationFor(entity, behavior, ov, key) {
  const ops = Object.keys(ov.when).map((dk) => {
    const d = behavior.dimensions.find((x) => x.key === dk);
    return d.operations?.[key] ?? d.behavior;
  });
  const arithmetic = ops.find((o) => ARITHMETIC.has(o));
  if (arithmetic && NUMERIC.has(entity.types?.[key])) return arithmetic;
  return ops.includes("replace") ? "replace" : "override";
}

/**
 * Resuelve una variación.
 *
 * @param {object} entity    Documento `override/entity`.
 * @param {object} behavior  Documento `override/behavior` al que apunta la entidad.
 * @param {Record<string, string[]>} [picked]  Opciones elegidas por dimensión.
 * @returns {{ values: object, selection: object, customization: object,
 *             complete: boolean, incomplete: string[], soldOut: boolean }}
 */
export function override(entity, behavior, picked = {}) {
  if (entity.behavior !== behavior.id) {
    throw new Error(`la entidad ${entity.id} usa el comportamiento ${entity.behavior}, no ${behavior.id}`);
  }
  const { selection, incomplete } = completeSelection(behavior, picked);
  const values = structuredClone(entity.defaults);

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
        if (op === "multiply") values[k] *= v;
        else if (op === "divide") values[k] /= v;
        else if (op === "sum") values[k] += v;
        else values[k] -= v;
      }
    }
  }

  const customization = {};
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
