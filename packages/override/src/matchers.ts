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

interface Plain {
  /** Día calendario, YYYY-MM-DD. */
  day: string;
  /** Hora de pared, HH:MM:SS.fffffffff; `undefined` si el texto es solo una fecha. */
  time?: string;
  /** `Z` o `±HH:MM`, si el texto lo trae. */
  offset?: string;
}

/**
 * Lee una fecha o fecha y hora ISO. Acepta `T` o espacio, un offset o `Z` (solo con hora) y una
 * zona entre corchetes, que se descarta. Devuelve `undefined` si no es válida.
 */
function parseIso(text: string): Plain | undefined {
  const s = text.replace(/\[.*\]$/, "").trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:[.,](\d{1,9}))?)?(Z|[+-]\d{2}(?::?\d{2})?)?)?$/i.exec(s);
  if (!m) return undefined;
  const day = `${m[1]}-${m[2]}-${m[3]}`;
  if (new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10) !== day) return undefined;
  if (m[4] === undefined) return { day };
  const [h, min, sec = "00", frac = ""] = [m[4], m[5], m[6], m[7]];
  if (+h > 23 || +min > 59 || +sec > 59) return undefined;
  let offset: string | undefined;
  if (m[8]) {
    offset = m[8].toUpperCase();
    if (offset !== "Z") {
      const d = offset.replace(":", "");
      if (+d.slice(1, 3) > 23 || +(d.slice(3, 5) || "0") > 59) return undefined;
      offset = `${d[0]}${d.slice(1, 3)}:${d.slice(3, 5) || "00"}`;
    }
  }
  return { day, time: `${h}:${min}:${sec}.${frac.padEnd(9, "0")}`, offset };
}

/**
 * Como Temporal.PlainDate / PlainDateTime: sin zona ni instante. Ignora el offset y rechaza `Z`
 * (que sí marca un instante).
 */
function parsePlain(text: string): Plain | undefined {
  const p = parseIso(text);
  if (!p || p.offset === "Z") return undefined;
  return { day: p.day, time: p.time };
}

const ZERO = "00:00:00.000000000";

/** Compara por día si alguno es solo fecha o si `withTime` es falso; si no, por día y hora. */
function comparePlain(a: Plain, b: Plain, withTime: boolean): number {
  const key = (x: Plain) => (withTime && b.time !== undefined ? `${x.day}T${x.time ?? ZERO}` : x.day);
  const ka = key(a), kb = key(b);
  return ka < kb ? -1 : ka > kb ? 1 : 0;
}

function plainMatcher(withTime: boolean): Matcher {
  return (pattern, value) => {
    const v = parsePlain(value);
    if (!v) return false;
    const range = pattern.split("..");
    if (range.length === 2) {
      const [lo, hi] = range.map(parsePlain);
      return !!lo && !!hi && comparePlain(v, lo, withTime) >= 0 && comparePlain(v, hi, withTime) <= 0;
    }
    const op = /^(>=|<=|>|<)(.+)$/.exec(pattern);
    if (op) {
      const bound = parsePlain(op[2]);
      if (!bound) return false;
      const c = comparePlain(v, bound, withTime);
      return op[1] === ">" ? c > 0 : op[1] === ">=" ? c >= 0 : op[1] === "<" ? c < 0 : c <= 0;
    }
    if (/^\d{4}(?:-\d{2})?$/.test(pattern)) return v.day === pattern || v.day.startsWith(`${pattern}-`);
    const exact = parsePlain(pattern);
    return !!exact && comparePlain(v, exact, withTime) === 0;
  };
}

/**
 * Como Temporal.PlainDate: compara por día. La hora, el offset y la zona del valor se ignoran.
 * Pattern: `2026`, `2026-12`, `2026-12-18`, rango `a..b` (extremos incluidos) u operador `>`, `>=`, `<`, `<=` + fecha.
 */
export const PlainDate: Matcher = plainMatcher(false);

/**
 * Como Temporal.PlainDateTime: compara hora de pared, sin zona ni instante (el offset se ignora; `Z` es inválido).
 * Mismos patterns que `PlainDate`. Un límite que es solo fecha compara por día; con hora, por día y hora.
 * Un valor que es solo fecha cuenta como las 00:00.
 */
export const PlainDateTime: Matcher = plainMatcher(true);

/** Instante en ms (precisión de milisegundo) de un texto con hora y offset. */
const instant = (p: Plain): number => Date.parse(`${p.day}T${p.time!.slice(0, 12)}${p.offset}`);

/** Compara un valor con un límite: por día si es solo fecha, por instante si trae offset, por hora de pared si no. */
function compareZoned(v: Plain, b: Plain): number {
  const [x, y] =
    b.time === undefined ? [v.day, b.day] : b.offset ? [instant(v), instant(b)] : [`${v.day}T${v.time}`, `${b.day}T${b.time}`];
  return x < y ? -1 : x > y ? 1 : 0;
}

/**
 * Como Temporal.ZonedDateTime: un instante con su zona. El valor debe traer hora y offset
 * (`2026-12-18T10:30:00-03:00[America/Santiago]`); la zona entre corchetes es opcional.
 * Pattern: `2026`, `2026-12`, `2026-12-18` (por el día escrito en la zona del valor), rango `a..b`
 * u operador `>`, `>=`, `<`, `<=`. Un límite solo fecha compara por día; con offset o `Z`, por instante
 * (da igual la zona en que esté escrito); con hora y sin offset, por hora de pared de la zona del valor.
 */
export const ZonedDateTime: Matcher = (pattern, value) => {
  const v = parseIso(value);
  if (!v || !v.time || !v.offset) return false;
  const range = pattern.split("..");
  if (range.length === 2) {
    const [lo, hi] = range.map(parseIso);
    return !!lo && !!hi && compareZoned(v, lo) >= 0 && compareZoned(v, hi) <= 0;
  }
  const op = /^(>=|<=|>|<)(.+)$/.exec(pattern);
  if (op) {
    const bound = parseIso(op[2]);
    if (!bound) return false;
    const c = compareZoned(v, bound);
    return op[1] === ">" ? c > 0 : op[1] === ">=" ? c >= 0 : op[1] === "<" ? c < 0 : c <= 0;
  }
  if (/^\d{4}(?:-\d{2})?$/.test(pattern)) return v.day === pattern || v.day.startsWith(`${pattern}-`);
  const exact = parseIso(pattern);
  return !!exact && compareZoned(v, exact) === 0;
};

/** Los matchers incluidos, por nombre. `literal` se usa cuando la dimensión no tiene `type`. */
export const defaultMatchers: Record<string, Matcher> = { literal, locale, PlainDate, PlainDateTime, ZonedDateTime };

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
