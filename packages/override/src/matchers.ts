// Matchers: deciden si el valor de un `when` (o de una opción) coincide con un valor elegido.
// Hoy solo hay dos: `literal` (comparación exacta, el del estándar) y `locale`
// (extensión exclusiva de override.js, basada en Intl.Locale).

/** `pattern` es el valor del documento (opción o `when`); `value` es lo elegido. */
export type Matcher = (pattern: string, value: string) => boolean;

/** Comparación exacta. Es el comportamiento del estándar. */
export const literal: Matcher = (pattern, value) => pattern === value;

/** `es` cubre a `es-CL`. Si el patrón fija script o región, deben coincidir. */
export const locale: Matcher = (pattern, value) => {
  if (pattern === value) return true;
  try {
    const p = new Intl.Locale(pattern);
    const v = new Intl.Locale(value);
    return p.language === v.language && (!p.script || p.script === v.script) && (!p.region || p.region === v.region);
  } catch {
    return false;
  }
};

interface Moment {
  /** Día escrito (YYYY-MM-DD), en la zona del texto. */
  day: string;
  /** Instante en ms; `undefined` si el texto es solo una fecha. */
  ms?: number;
}

/**
 * Lee una fecha o fecha y hora ISO. Acepta `T` o espacio, offset o `Z`, y una zona
 * entre corchetes (`[America/Santiago]`), que se ignora porque el offset ya fija el instante.
 * Sin offset, la hora se toma como UTC. Devuelve `undefined` si no es válida.
 */
function parseMoment(text: string): Moment | undefined {
  const s = text.replace(/\[.*\]$/, "").trim();
  const day = /^(\d{4}-\d{2}-\d{2})(?:[T ](.*))?$/.exec(s);
  if (!day) return undefined;
  const date = new Date(`${day[1]}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== day[1]) return undefined;
  if (day[2] === undefined) return { day: day[1] };
  const iso = `${day[1]}T${day[2]}`;
  const ms = Date.parse(/(?:Z|[+-]\d{2}(?::?\d{2})?)$/i.test(day[2]) ? iso : `${iso}Z`);
  return Number.isNaN(ms) ? undefined : { day: day[1], ms };
}

/** Compara un valor con un límite: por día si el límite es una fecha, por instante si trae hora. */
function compareMoment(value: Moment, bound: Moment): number {
  if (bound.ms === undefined) return value.day < bound.day ? -1 : value.day > bound.day ? 1 : 0;
  const v = value.ms ?? Date.parse(`${value.day}T00:00:00Z`);
  return v < bound.ms ? -1 : v > bound.ms ? 1 : 0;
}

/**
 * Fechas y fechas con hora (extensión de override.js).
 * Pattern: `2026`, `2026-12`, `2026-12-18` (por día escrito), una fecha con hora (mismo instante),
 * un rango `a..b` (ambos extremos incluidos) o `>`, `>=`, `<`, `<=` seguidos de una fecha o fecha con hora.
 * Un límite que es solo fecha compara por día; con hora, por instante.
 */
export const datetime: Matcher = (pattern, value) => {
  const v = parseMoment(value);
  if (!v) return false;
  const range = pattern.split("..");
  if (range.length === 2) {
    const [lo, hi] = range.map(parseMoment);
    return !!lo && !!hi && compareMoment(v, lo) >= 0 && compareMoment(v, hi) <= 0;
  }
  const op = /^(>=|<=|>|<)(.+)$/.exec(pattern);
  if (op) {
    const bound = parseMoment(op[2]);
    if (!bound) return false;
    const c = compareMoment(v, bound);
    return op[1] === ">" ? c > 0 : op[1] === ">=" ? c >= 0 : op[1] === "<" ? c < 0 : c <= 0;
  }
  const partial = /^\d{4}(?:-\d{2})?$/.test(pattern);
  if (partial) return v.day === pattern || v.day.startsWith(`${pattern}-`);
  const exact = parseMoment(pattern);
  return !!exact && (exact.ms === undefined ? v.day === exact.day : compareMoment(v, exact) === 0);
};

/** Los matchers incluidos, por nombre. `literal` se usa cuando la dimensión no tiene `type`. */
export const defaultMatchers: Record<string, Matcher> = { literal, locale, datetime };

/**
 * Matcher para `type`: si es una función, es un matcher propio; si es un nombre,
 * uno de los incluidos; sin `type`, `literal`.
 */
export function matcherFor(type: string | Matcher | undefined): Matcher {
  if (typeof type === "function") return type;
  if (type === undefined) return literal;
  const m = defaultMatchers[type];
  if (!m) throw new Error(`no hay un matcher para el tipo de dimensión "${type}"`);
  return m;
}
