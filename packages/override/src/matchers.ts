// Matchers: deciden si el valor de un `when` (o de una opción) coincide con un valor elegido.
// `literal` es la comparación exacta del estándar; los demás (`locale`, tipos de fecha y hora, `PlainZoned`)
// son extensiones exclusivas de override.js. Todos aceptan lógica en el pattern: `||` (OR) y espacio (AND).
// Cada `...Single` es la regla de un matcher; el exportado le agrega las alternativas.

/** `pattern` es el valor del documento (opción o `when`); `value` es lo elegido. */
export type Matcher = (pattern: string, value: string) => boolean;

/** Comparación exacta. Es el comportamiento del estándar. */
const literalSingle: Matcher = (pattern, value) => pattern === value;

/** `es` cubre a `es-CL`. Si el patrón fija script o región, deben coincidir. */
const localeSingle: Matcher = (pattern, value) => {
  if (pattern === value) return true;
  try {
    const p = new Intl.Locale(pattern);
    const v = new Intl.Locale(value);
    return p.language === v.language && (!p.script || p.script === v.script) && (!p.region || p.region === v.region);
  } catch {
    return false;
  }
};

/** ¿`YYYY-MM-DD` existe en el calendario? (rechaza mes 13 y 30 de febrero) */
function isRealDate(day: string): boolean {
  const d = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === day;
}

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
  if (!isRealDate(day)) return undefined;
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
const PlainDateSingle: Matcher = plainMatcher(false);

/**
 * Como Temporal.PlainDateTime: compara hora de pared, sin zona ni instante (el offset se ignora; `Z` es inválido).
 * Mismos patterns que `PlainDate`. Un límite que es solo fecha compara por día; con hora, por día y hora.
 * Un valor que es solo fecha cuenta como las 00:00.
 */
const PlainDateTimeSingle: Matcher = plainMatcher(true);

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
const ZonedDateTimeSingle: Matcher = (pattern, value) => {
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

/**
 * Matcher sobre una clave ordenable como texto (`YYYY-MM` o `MM-DD`).
 * `parse` lee un valor o un límite; `partial` reconoce un pattern parcial (año, mes) y lo compara con la clave.
 * Con `wrap`, un rango cuyo inicio es mayor que su fin cruza el fin de año (`12-20..01-05`).
 */
function keyedMatcher(
  parse: (text: string) => string | undefined,
  partial: (pattern: string, key: string) => boolean | undefined,
  wrap = false,
): Matcher {
  return (pattern, value) => {
    const v = parse(value);
    if (v === undefined) return false;
    const range = pattern.split("..");
    if (range.length === 2) {
      const [lo, hi] = range.map(parse);
      if (lo === undefined || hi === undefined) return false;
      return wrap && lo > hi ? v >= lo || v <= hi : v >= lo && v <= hi;
    }
    const op = /^(>=|<=|>|<)(.+)$/.exec(pattern);
    if (op) {
      const bound = parse(op[2]);
      if (bound === undefined) return false;
      return op[1] === ">" ? v > bound : op[1] === ">=" ? v >= bound : op[1] === "<" ? v < bound : v <= bound;
    }
    const part = partial(pattern, v);
    if (part !== undefined) return part;
    const exact = parse(pattern);
    return exact !== undefined && exact === v;
  };
}

/** `YYYY-MM`, o una fecha o fecha con hora cuyo día se ignora (como Temporal.PlainYearMonth.from). */
function parseYearMonth(text: string): string | undefined {
  const m = /^(\d{4})-(\d{2})$/.exec(text.trim());
  if (m) return +m[2] >= 1 && +m[2] <= 12 ? text.trim() : undefined;
  return parsePlain(text)?.day.slice(0, 7);
}

/** `MM-DD` o `--MM-DD`, o una fecha o fecha con hora cuyo año se ignora (como Temporal.PlainMonthDay.from). */
function parseMonthDay(text: string): string | undefined {
  const m = /^(?:--)?(\d{2})-(\d{2})$/.exec(text.trim());
  if (!m) return parsePlain(text)?.day.slice(5);
  const key = `${m[1]}-${m[2]}`;
  // 2000 es bisiesto: acepta el 29 de febrero, como Temporal.
  return isRealDate(`2000-${key}`) ? key : undefined;
}

/**
 * Como Temporal.PlainYearMonth: un mes de un año. Valor: `2026-12` (o una fecha, sin su día).
 * Pattern: `2026` (el año), `2026-12`, rango `2026-01..2026-06` u operador `>`, `>=`, `<`, `<=` + mes.
 */
const PlainYearMonthSingle: Matcher = keyedMatcher(parseYearMonth, (pattern, key) =>
  /^\d{4}$/.test(pattern) ? key.startsWith(`${pattern}-`) : undefined,
);

/**
 * Como Temporal.PlainMonthDay: un día de un mes, sin año. Valor: `12-18` o `--12-18` (o una fecha, sin su año).
 * Pattern: `12` (el mes), `12-18`, rango `12-20..01-05` (si el inicio es mayor que el fin, cruza el fin de año)
 * u operador `>`, `>=`, `<`, `<=` + día. Los operadores comparan dentro del año calendario, sin cruzar.
 */
const PlainMonthDaySingle: Matcher = keyedMatcher(
  parseMonthDay,
  (pattern, key) => (/^(0[1-9]|1[0-2])$/.test(pattern) ? key.startsWith(`${pattern}-`) : undefined),
  true,
);

/** `HH:MM[:SS[.f]]` (con `T` opcional), o una fecha con hora cuya fecha se ignora (como Temporal.PlainTime.from). */
function parseTime(text: string): string | undefined {
  const m = /^T?(\d{2}):(\d{2})(?::(\d{2})(?:[.,](\d{1,9}))?)?$/.exec(text.trim());
  if (!m) return parsePlain(text)?.time;
  const [h, min, sec = "00", frac = ""] = [m[1], m[2], m[3], m[4]];
  if (+h > 23 || +min > 59 || +sec > 59) return undefined;
  return `${h}:${min}:${sec}.${frac.padEnd(9, "0")}`;
}

/**
 * Como Temporal.PlainTime: una hora de pared, sin fecha ni zona. Valor: `10:30`, `10:30:15.5` o una fecha con hora
 * (se ignoran la fecha y el offset; `Z` es inválido). Pattern: `10` (la hora completa), `10:30` (esa hora exacta),
 * rango `a..b` (si el inicio es mayor que el fin, cruza la medianoche: `22:00..06:00`) u operador `>`, `>=`, `<`, `<=`.
 * Los operadores comparan dentro del día, sin cruzar.
 */
const PlainTimeSingle: Matcher = keyedMatcher(
  parseTime,
  (pattern, key) => (/^([01]\d|2[0-3])$/.test(pattern) ? key.startsWith(`${pattern}:`) : undefined),
  true,
);

/** Offset normalizado (`Z` y `UTC` quedan como `+00:00`, `-0300` como `-03:00`), o `undefined` si no es uno. */
function normOffset(text: string): string | undefined {
  const m = /^(?:(Z|UTC)|([+-])(\d{2})(?::?(\d{2}))?)$/i.exec(text.trim());
  if (!m) return undefined;
  if (m[1]) return "+00:00";
  if (+m[3] > 23 || +(m[4] ?? "0") > 59) return undefined;
  return `${m[2]}${m[3]}:${m[4] ?? "00"}`;
}

/** Zona IANA en su escritura canónica (`america/santiago` → `America/Santiago`), o `undefined` si no existe. */
function canonicalZone(id: string): string | undefined {
  try {
    return new Intl.DateTimeFormat("en", { timeZone: id }).resolvedOptions().timeZone;
  } catch {
    return undefined;
  }
}

interface Zone {
  /** Zona IANA, si el texto la trae entre corchetes o es solo una zona. */
  id?: string;
  /** Offset normalizado, si el texto lo trae. */
  offset?: string;
}

/**
 * Extrae la zona de un texto: la zona entre corchetes de un ZonedDateTime
 * (`2026-12-18T23:30:00-03:00[America/Santiago]`), el offset de una fecha con hora, o una zona suelta
 * (`America/Santiago`, `-03:00`, `Z`, `UTC`). Devuelve `undefined` si no hay zona o es inválida.
 */
function parseZone(text: string): Zone | undefined {
  const s = text.trim();
  const bracket = /\[([^\]]+)\]\s*$/.exec(s);
  if (bracket) {
    const id = canonicalZone(bracket[1]);
    return id ? { id, offset: parseIso(s)?.offset && normOffset(parseIso(s)!.offset!) } : undefined;
  }
  const iso = parseIso(s);
  if (iso) return iso.offset ? { offset: normOffset(iso.offset) } : undefined;
  const offset = normOffset(s);
  if (offset) return { offset };
  const id = canonicalZone(s);
  return id ? { id } : undefined;
}

/**
 * Compara solo la zona horaria, con igualdad: extrae la zona del value (de un ZonedDateTime, de una fecha
 * con offset o de una zona suelta) y la compara con el pattern, que es una zona (`America/Santiago`) o un offset
 * (`-03:00`, `Z`, `UTC`). Con una zona IANA, el value debe traer esa zona (no basta el offset); con un offset,
 * basta el offset del value. Las zonas IANA no distinguen mayúsculas.
 */
const PlainZonedSingle: Matcher = (pattern, value) => {
  const p = parseZone(pattern);
  const v = parseZone(value);
  if (!p || !v) return false;
  if (p.id) return v.id === p.id;
  return v.offset !== undefined && v.offset === p.offset;
};

/**
 * Lógica en el pattern: `||` es OR y un espacio es AND; AND se evalúa antes que OR.
 * `">=2026-01-01 <=2026-12-31"` pide las dos condiciones; `"es || en"` pide una u otra;
 * `"a b || c"` es `(a AND b) OR c`. Un pattern que coincide entero, tal cual, también vale
 * (así un valor literal con espacios, o una fecha escrita `2026-12-18 10:30`, siguen funcionando).
 * Se tolera un espacio entre un operador y su valor (`> 2026-12-18`) y entre fecha y hora.
 * Aplica a todos los matchers incluidos; un matcher propio (una función en `type`) recibe el pattern tal cual.
 */
export function withLogic(matcher: Matcher): Matcher {
  return (pattern, value) => {
    if (matcher(pattern, value)) return true;
    if (!pattern.includes("||") && !/\s/.test(pattern.trim())) return false;
    const tidy = pattern
      .replace(/(>=|<=|>|<)\s+/g, "$1")
      .replace(/(\d{4}-\d{2}-\d{2})\s+(?=\d{2}:)/g, "$1T");
    return tidy
      .split("||")
      .map((term) => term.trim())
      .filter((term) => term !== "")
      .some((term) => term.split(/\s+/).every((token) => matcher(token, value)));
  };
}

export const literal: Matcher = withLogic(literalSingle);
export const locale: Matcher = withLogic(localeSingle);
export const PlainDate: Matcher = withLogic(PlainDateSingle);
export const PlainDateTime: Matcher = withLogic(PlainDateTimeSingle);
export const ZonedDateTime: Matcher = withLogic(ZonedDateTimeSingle);
export const PlainYearMonth: Matcher = withLogic(PlainYearMonthSingle);
export const PlainMonthDay: Matcher = withLogic(PlainMonthDaySingle);
export const PlainTime: Matcher = withLogic(PlainTimeSingle);
export const PlainZoned: Matcher = withLogic(PlainZonedSingle);

/** Los matchers incluidos, por nombre. `literal` se usa cuando la dimensión no tiene `type`. */
export const defaultMatchers: Record<string, Matcher> = { literal, locale, PlainDate, PlainDateTime, ZonedDateTime, PlainYearMonth, PlainMonthDay, PlainTime, PlainZoned };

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
