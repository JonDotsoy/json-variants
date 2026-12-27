// Compila una tabla (Excel, CSV, base de datos) con una fila por variación en una sola entidad.

import { ConflictingRowsError, InvalidKeyError, UnknownColumnError } from "./diagnostics.ts";
import type { Entity, OverrideRule } from "./json-variants.ts";

/** Una fila de la tabla: nombre de columna → valor de la celda. */
export type Row = Record<string, unknown>;

export interface CompileOptions {
  /** `id` de la entidad. Por defecto, `"entity"`. */
  id?: string;
  /** `id` del documento de dimensiones que usará la entidad. Sin él, la entidad se resuelve sola. */
  dimensions?: string;
}

/** Una fila ya leída: sus dimensiones con valor y los valores de sus propiedades. */
interface Variation {
  /** Número de fila en la tabla, desde 1. */
  row: number;
  /** Opción por dimensión, en el orden de las dimensiones; `null` si la celda está vacía. */
  picks: (string | null)[];
  /** Cuántas dimensiones tienen valor. */
  size: number;
  data: Row;
}

/** Overrides parciales: hasta cuántas dimensiones se combinan al buscar valores compartidos. */
const MAX_SHARED = 3;
/** Regla de claves del estándar v1. */
const KEY = /^[A-Za-z0-9_-]+$/;

const isObj = (x: unknown): x is Row => x !== null && typeof x === "object" && !Array.isArray(x);
const isEmpty = (cell: unknown) => cell === undefined || cell === null || cell === "";
const put = (o: Row, key: string, value: unknown) =>
  void Object.defineProperty(o, key, { value, writable: true, enumerable: true, configurable: true });

/** Texto que identifica un valor JSON sin depender del orden de sus claves. */
const fingerprint = (value: unknown): string =>
  JSON.stringify(value, (_, v) => (isObj(v) ? Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)) : v)) ?? "null";

function assertKey(key: string, where: string, at?: { column?: string; rows?: number[] }) {
  if (!KEY.test(key)) throw new InvalidKeyError(key, where, at);
}

function readRows(rows: Row[], dimensions: string[]) {
  const columns = new Set(rows.flatMap((row) => Object.keys(row)));
  for (const column of columns) assertKey(column, "column", { column });
  for (const d of dimensions) {
    if (rows.length && !columns.has(d)) throw new UnknownColumnError(d);
  }
  const properties = [...columns].filter((c) => !dimensions.includes(c));

  const variations = new Map<string, Variation>();
  rows.forEach((source, i) => {
    const row = i + 1;
    const cell = (column: string) => (Object.hasOwn(source, column) ? source[column] : undefined);
    const picks = dimensions.map((d) => {
      const value = cell(d);
      if (isEmpty(value)) return null;
      assertKey(String(value), `row ${row}, ${d}`, { column: d, rows: [row] });
      return String(value);
    });
    // Un override no puede quitar una propiedad: la celda que falta vale null.
    const data: Row = {};
    for (const p of properties) put(data, p, cell(p) ?? null);

    const id = JSON.stringify(picks);
    const same = variations.get(id);
    if (!same) {
      variations.set(id, { row, picks, size: picks.filter((v) => v !== null).length, data });
      return;
    }
    const conflict = properties.find((p) => fingerprint(same.data[p]) !== fingerprint(data[p]));
    if (conflict) throw new ConflictingRowsError(same.row, row, conflict);
  });
  return { properties, variations: [...variations.values()] };
}

/** Combinaciones de `size` posiciones entre 0 y `n - 1`. */
function combinations(n: number, size: number, from = 0): number[][] {
  if (size === 0) return [[]];
  const out: number[][] = [];
  for (let i = from; i <= n - size; i++) for (const rest of combinations(n, size - 1, i + 1)) out.push([i, ...rest]);
  return out;
}

/** Filas que comparten las opciones de unas dimensiones: lo que cubre un `when`. */
interface Group {
  when: Record<string, string>;
  /** Posiciones en `variations`. */
  members: number[];
  /** Fila cuya selección completa es este `when`: ningún override posterior la corrige. */
  exact?: number;
}

function groupBy(variations: Variation[], dimensions: string[], subset: number[]): Group[] {
  const groups = new Map<string, Group>();
  variations.forEach((v, i) => {
    const picks = subset.map((d) => v.picks[d]!);
    if (picks.some((p) => p === null)) return;
    const id = JSON.stringify(picks);
    let group = groups.get(id);
    if (!group) {
      const when: Record<string, string> = {};
      subset.forEach((d, j) => put(when, dimensions[d]!, picks[j]));
      groups.set(id, (group = { when, members: [] }));
    }
    group.members.push(i);
    if (v.size === subset.length) group.exact = i;
  });
  return [...groups.values()];
}

/**
 * Niveles de `when`, de 1 dimensión a todas. En cada nivel van las combinaciones de dimensiones
 * que se prueban; sobre `MAX_SHARED` solo las que alguna fila usa como selección completa.
 */
function levelsOf(variations: Variation[], dimensions: string[]): Group[][][] {
  return dimensions.map((_, i) => {
    const size = i + 1;
    const full = variations.filter((v) => v.size === size).map((v) => v.picks.flatMap((p, d) => (p === null ? [] : [d])));
    const subsets = size <= MAX_SHARED ? combinations(dimensions.length, size) : [...new Map(full.map((s) => [s.join(), s])).values()];
    return subsets.map((subset) => groupBy(variations, dimensions, subset));
  });
}

/** El elemento más repetido; en un empate, el primero. */
function mostFrequent(items: string[]): { value: string; count: number } {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(item, (counts.get(item) ?? 0) + 1);
  let best = { value: items[0]!, count: 0 };
  for (const [value, count] of counts) if (count > best.count) best = { value, count };
  return best;
}

interface Assignment {
  when: Record<string, string>;
  value: string;
  /** Asignaciones de un mismo paso cubren filas distintas: entre ellas el orden da igual. */
  step: number;
}

interface Candidate {
  when: Record<string, string>;
  value: string;
  members: number[];
}

/**
 * Valores que asigna un grupo de `when` a una propiedad. `current` es lo que ya resuelve cada fila
 * y `target` lo que dice la tabla. Un `when` parcial entra si corrige más de una fila neta, o si
 * todas sus filas tienen el mismo valor; el `when` exacto de una fila entra siempre que haga falta.
 */
function assignmentsFor(groups: Group[], target: string[], current: string[]) {
  const assignments: Candidate[] = [];
  let score = 0;
  for (const { when, members, exact } of groups) {
    const right = members.filter((i) => current[i] === target[i]).length;
    if (right === members.length) continue;
    const targets = members.map((i) => target[i]!);
    const value = exact === undefined ? mostFrequent(targets).value : target[exact]!;
    const count = targets.filter((t) => t === value).length;
    const gain = count - right;
    const needed = exact !== undefined && current[exact] !== target[exact];
    if (!needed && gain < 2 && !(gain === 1 && count === members.length)) continue;
    assignments.push({ when, value, members });
    score += gain - 1;
  }
  return { assignments, score };
}

/** Lista ordenada de asignaciones por nivel que lleva cada fila desde `initial` a su valor. */
function solve(levels: Group[][][], target: string[], initial: string): Assignment[][] {
  const current = target.map(() => initial);
  return levels.map((level) => {
    const applied: Assignment[] = [];
    const pending = new Set(level);
    let step = 0;
    while (pending.size && current.some((value, i) => value !== target[i])) {
      let best: { groups: Group[]; assignments: Candidate[]; score: number } | undefined;
      for (const groups of pending) {
        const found = assignmentsFor(groups, target, current);
        if (found.assignments.length && (!best || found.score > best.score)) best = { groups, ...found };
      }
      if (!best) break;
      pending.delete(best.groups);
      for (const { when, value, members } of best.assignments) {
        applied.push({ when, value, step });
        for (const i of members) current[i] = value;
      }
      step++;
    }
    return applied;
  });
}

/** Dos objetos se combinan al sobrescribir: si no tienen las mismas claves, quedarían restos. */
function leavesResidue(values: unknown[]): boolean {
  return new Set(values.filter(isObj).map((v) => Object.keys(v).sort().join("\n"))).size > 1;
}

/**
 * Compila una tabla con una fila por variación en una sola entidad. `dimensions` nombra las
 * columnas que distinguen las variaciones; las demás son propiedades. `defaults` recibe el valor
 * más repetido de cada propiedad y `overrides` solo las diferencias, de lo general a lo particular.
 *
 * Resolver la entidad con las dimensiones de una fila entrega los valores de esa fila.
 * Si la tabla tiene un problema, lanza un `Diagnostic` que nombra la columna o la fila.
 */
export function compile(rows: Row[], dimensions: string[], options: CompileOptions = {}): Entity {
  const keys = [...new Set(dimensions)];
  const { properties, variations } = readRows(rows, keys);
  const id = options.id ?? "entity";
  assertKey(id, "id");

  const levels = levelsOf(variations, keys);
  const base = variations.find((v) => v.size === 0);
  const defaults: Row = {};
  // Overrides de cada nivel y, por `when`, las posiciones que ocupa en su lista.
  const overrides = levels.map(() => ({ list: [] as OverrideRule[], positions: new Map<string, number[]>() }));

  for (const property of properties) {
    const values = new Map(variations.map((v) => [fingerprint(v.data[property]), v.data[property]]));
    const target = variations.map((v) => fingerprint(v.data[property]));
    // Una fila sin dimensiones es la variación de partida; si no hay, manda el valor más repetido.
    const initial = base ? fingerprint(base.data[property]) : mostFrequent(target).value;
    put(defaults, property, structuredClone(values.get(initial)));

    const residue = leavesResidue([...values.values()]);
    solve(levels, target, initial).forEach((assignments, level) => {
      // Las propiedades comparten el override de un mismo `when`. Para que cada una conserve el
      // orden de sus pasos, un paso solo usa posiciones posteriores a las del paso anterior.
      const { list, positions } = overrides[level]!;
      const add = (when: Record<string, string>, value: unknown, from: number) => {
        const text = JSON.stringify(when);
        const taken = positions.get(text) ?? [];
        let at = taken.find((i) => i >= from);
        if (at === undefined) {
          at = list.push({ when: { ...when }, values: {} }) - 1;
          positions.set(text, [...taken, at]);
        }
        put(list[at]!.values, property, structuredClone(value));
        return at;
      };
      let step = 0;
      let from = 0;
      let last = -1;
      for (const assignment of assignments) {
        if (assignment.step !== step) {
          step = assignment.step;
          from = last + 1;
        }
        const operand = values.get(assignment.value);
        // `null` descarta el objeto anterior antes de escribir uno con otras claves.
        const start = residue && isObj(operand) ? add(assignment.when, null, from) + 1 : from;
        last = Math.max(last, add(assignment.when, operand, start));
      }
    });
  }

  return {
    kind: "json-variants/entity",
    id,
    ...(options.dimensions === undefined ? {} : { dimensions: options.dimensions }),
    defaults,
    overrides: overrides.flatMap((o) => o.list),
  };
}
