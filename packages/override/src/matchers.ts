// Matchers: deciden si el valor de un `when` (o de una opción) coincide con un valor elegido.
// `literal` es la comparación exacta del estándar; los demás (`locale`, tipos de fecha y hora, `PlainZoned`)
// son extensiones exclusivas de json-variants. Todos aceptan lógica en el pattern: `||` (OR) y espacio (AND).
// Los tipos de fecha y hora se apoyan en Temporal (vía temporal-polyfill): interpretan los textos como
// Temporal.PlainDate, PlainDateTime, PlainYearMonth, PlainMonthDay, PlainTime, Instant y ZonedDateTime.
// Cada `...Single` es la regla de un matcher; el exportado le agrega la lógica.

import { UnknownMatcherError } from "./diagnostics.ts";
import { satisfies, validRange } from "semver";
import { Temporal } from "temporal-polyfill";

/** `pattern` es el valor del documento (opción o `when`); `value` es lo elegido. */
export type Matcher = (pattern: string, value: string) => boolean;

/** Ejecuta `fn` y devuelve `undefined` si Temporal rechaza el texto (RangeError, TypeError). */
function tryParse<T>(fn: () => T): T | undefined {
  try {
    return fn();
  } catch {
    return undefined;
  }
}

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

const holds = (op: string, c: number) => (op === ">" ? c > 0 : op === ">=" ? c >= 0 : op === "<" ? c < 0 : c <= 0);

/**
 * Esqueleto común de los matchers de fecha y hora.
 * - `parseValue` lee el value; `parseBound` lee un límite (de un rango, un operador o una igualdad).
 * - `compare(value, bound)` es negativo, cero o positivo según el value esté antes, igual o después del límite.
 * - `partial` reconoce un pattern parcial (año, mes, hora) y lo evalúa contra el value.
 * - `reversed(lo, hi)` indica que un rango cruza el límite (fin de año, medianoche): `12-20..01-05`, `22:00..06:00`.
 */
function temporalMatcher<V, B>(opts: {
  parseValue: (text: string) => V | undefined;
  parseBound: (text: string) => B | undefined;
  compare: (value: V, bound: B) => number;
  partial?: (pattern: string, value: V) => boolean | undefined;
  reversed?: (lo: B, hi: B) => boolean;
}): Matcher {
  return (pattern, value) => {
    const v = opts.parseValue(value);
    if (v === undefined) return false;
    const range = pattern.split("..");
    if (range.length === 2) {
      const lo = opts.parseBound(range[0]);
      const hi = opts.parseBound(range[1]);
      if (lo === undefined || hi === undefined) return false;
      const afterLo = opts.compare(v, lo) >= 0;
      const beforeHi = opts.compare(v, hi) <= 0;
      return opts.reversed?.(lo, hi) ? afterLo || beforeHi : afterLo && beforeHi;
    }
    const op = /^(>=|<=|>|<)(.+)$/.exec(pattern);
    if (op) {
      const bound = opts.parseBound(op[2]);
      return bound !== undefined && holds(op[1], opts.compare(v, bound));
    }
    const part = opts.partial?.(pattern, v);
    if (part !== undefined) return part;
    const exact = opts.parseBound(pattern);
    return exact !== undefined && opts.compare(v, exact) === 0;
  };
}

/** ¿El texto trae hora (`2026-12-18T10:30`, `2026-12-18 10:30`)? Si no, es solo una fecha. */
const hasTime = (text: string) => /^\d{4}-\d{2}-\d{2}[Tt ]\d/.test(text.trim());

/** Año o mes parcial (`2026`, `2026-12`) contra una fecha. */
function yearMonthPartial(pattern: string, year: number, month: number): boolean | undefined {
  const m = /^(\d{4})(?:-(\d{2}))?$/.exec(pattern);
  if (!m) return undefined;
  return +m[1] === year && (m[2] === undefined || +m[2] === month);
}

// ---------------------------------------------------------------------------------------------
// PlainDate y PlainDateTime

type DayOrMoment = { day: Temporal.PlainDate } | { moment: Temporal.PlainDateTime };

/** Límite de PlainDateTime: una fecha compara por día; una fecha con hora, por día y hora. */
const parseDayOrMoment = (text: string): DayOrMoment | undefined =>
  hasTime(text)
    ? tryParse(() => ({ moment: Temporal.PlainDateTime.from(text.trim()) }))
    : tryParse(() => ({ day: Temporal.PlainDate.from(text.trim()) }));

/**
 * Como Temporal.PlainDate: compara por día. La hora, el offset y la zona del valor se ignoran; `Z` es inválido.
 * Pattern: `2026`, `2026-12`, `2026-12-18`, rango `a..b` (extremos incluidos) u operador `>`, `>=`, `<`, `<=` + fecha.
 */
const PlainDateSingle: Matcher = temporalMatcher<Temporal.PlainDate, Temporal.PlainDate>({
  parseValue: (t) => tryParse(() => Temporal.PlainDate.from(t.trim())),
  parseBound: (t) => tryParse(() => Temporal.PlainDate.from(t.trim())),
  compare: (v, b) => Temporal.PlainDate.compare(v, b),
  partial: (p, v) => yearMonthPartial(p, v.year, v.month),
});

/**
 * Como Temporal.PlainDateTime: compara hora de pared, sin zona ni instante (el offset se ignora; `Z` es inválido).
 * Mismos patterns que `PlainDate`. Un límite que es solo fecha compara por día; con hora, por día y hora.
 * Un valor que es solo fecha cuenta como las 00:00.
 */
const PlainDateTimeSingle: Matcher = temporalMatcher<Temporal.PlainDateTime, DayOrMoment>({
  parseValue: (t) => tryParse(() => Temporal.PlainDateTime.from(t.trim())),
  parseBound: parseDayOrMoment,
  compare: (v, b) =>
    "day" in b ? Temporal.PlainDate.compare(v.toPlainDate(), b.day) : Temporal.PlainDateTime.compare(v, b.moment),
  partial: (p, v) => yearMonthPartial(p, v.year, v.month),
});

// ---------------------------------------------------------------------------------------------
// ZonedDateTime

interface Zoned {
  /** Instante. */
  instant: Temporal.Instant;
  /** Hora de pared en la zona (u offset) del texto. */
  wall: Temporal.PlainDateTime;
}

/** Offset o `Z` al final de la hora, antes de la zona entre corchetes, si el texto lo trae. */
const OFFSET_AT_END = /(?<=\d)(Z|[+-]\d{2}(?::?\d{2})?)(?:\[[^\]]*\])?$/i;

/** Lee un texto con hora y offset (o `Z`), y opcionalmente zona entre corchetes: un instante con su hora de pared. */
function parseZoned(text: string): Zoned | undefined {
  const s = text.trim();
  if (!hasTime(s)) return undefined;
  if (s.includes("[")) {
    const z = tryParse(() => Temporal.ZonedDateTime.from(s));
    return z && { instant: z.toInstant(), wall: z.toPlainDateTime() };
  }
  const offset = OFFSET_AT_END.exec(s)?.[1];
  if (!offset) return undefined;
  const instant = tryParse(() => Temporal.Instant.from(s));
  if (!instant) return undefined;
  const zone = /^z$/i.test(offset) ? "UTC" : offset.length === 3 ? `${offset}:00` : offset.replace(/^([+-]\d{2})(\d{2})$/, "$1:$2");
  return { instant, wall: instant.toZonedDateTimeISO(zone).toPlainDateTime() };
}

type ZonedBound = { day: Temporal.PlainDate } | { instant: Temporal.Instant } | { wall: Temporal.PlainDateTime };

/** Límite: fecha (por día), hora con offset o `Z` (por instante) u hora sin offset (por hora de pared). */
function parseZonedBound(text: string): ZonedBound | undefined {
  const s = text.trim();
  if (!hasTime(s)) return tryParse(() => ({ day: Temporal.PlainDate.from(s) }));
  const z = parseZoned(s);
  if (z) return { instant: z.instant };
  return tryParse(() => ({ wall: Temporal.PlainDateTime.from(s) }));
}

/**
 * Como Temporal.ZonedDateTime: un instante con su zona. El valor debe traer hora y offset (o `Z`),
 * por ejemplo `2026-12-18T23:30:00-03:00[America/Santiago]`; la zona entre corchetes es opcional y, si está, se valida
 * (el offset debe corresponder a la zona).
 * Pattern: `2026`, `2026-12`, `2026-12-18` (por el día escrito en la zona del valor), rango `a..b`
 * u operador `>`, `>=`, `<`, `<=`. Un límite solo fecha compara por día; con offset o `Z`, por instante
 * (da igual la zona en que esté escrito); con hora y sin offset, por hora de pared de la zona del valor.
 */
const ZonedDateTimeSingle: Matcher = temporalMatcher<Zoned, ZonedBound>({
  parseValue: parseZoned,
  parseBound: parseZonedBound,
  compare: (v, b) =>
    "day" in b
      ? Temporal.PlainDate.compare(v.wall.toPlainDate(), b.day)
      : "instant" in b
        ? Temporal.Instant.compare(v.instant, b.instant)
        : Temporal.PlainDateTime.compare(v.wall, b.wall),
  partial: (p, v) => yearMonthPartial(p, v.wall.year, v.wall.month),
});

// ---------------------------------------------------------------------------------------------
// PlainYearMonth, PlainMonthDay y PlainTime

/**
 * Como Temporal.PlainYearMonth: un mes de un año. Valor: `2026-12` (o una fecha o fecha con hora, sin su día).
 * Pattern: `2026` (el año), `2026-12`, rango `2026-01..2026-06` u operador `>`, `>=`, `<`, `<=` + mes.
 */
const PlainYearMonthSingle: Matcher = temporalMatcher<Temporal.PlainYearMonth, Temporal.PlainYearMonth>({
  parseValue: (t) => tryParse(() => Temporal.PlainYearMonth.from(t.trim())),
  parseBound: (t) => tryParse(() => Temporal.PlainYearMonth.from(t.trim())),
  compare: (v, b) => Temporal.PlainYearMonth.compare(v, b),
  partial: (p, v) => (/^\d{4}$/.test(p) ? v.year === +p : undefined),
});

/** Clave ordenable de un PlainMonthDay (Temporal no trae `compare` para este tipo): `MM-DD`. */
const monthDayKey = (md: Temporal.PlainMonthDay) => md.toString().replace(/^--/, "").slice(0, 5);

/**
 * Como Temporal.PlainMonthDay: un día de un mes, sin año. Valor: `12-18` o `--12-18` (o una fecha, sin su año).
 * Pattern: `12` (el mes), `12-18`, rango `12-20..01-05` (si el inicio es mayor que el fin, cruza el fin de año)
 * u operador `>`, `>=`, `<`, `<=` + día. Los operadores comparan dentro del año calendario, sin cruzar.
 */
const PlainMonthDaySingle: Matcher = temporalMatcher<string, string>({
  parseValue: (t) => tryParse(() => monthDayKey(Temporal.PlainMonthDay.from(t.trim()))),
  parseBound: (t) => tryParse(() => monthDayKey(Temporal.PlainMonthDay.from(t.trim()))),
  compare: (v, b) => (v < b ? -1 : v > b ? 1 : 0),
  partial: (p, v) => (/^(0[1-9]|1[0-2])$/.test(p) ? v.startsWith(`${p}-`) : undefined),
  reversed: (lo, hi) => lo > hi,
});

/**
 * Como Temporal.PlainTime: una hora de pared, sin fecha ni zona. Valor: `10:30`, `10:30:15.5` o una fecha con hora
 * (se ignoran la fecha y el offset; `Z` es inválido). Pattern: `10` (la hora completa), `10:30` (esa hora exacta),
 * rango `a..b` (si el inicio es mayor que el fin, cruza la medianoche: `22:00..06:00`) u operador `>`, `>=`, `<`, `<=`.
 * Los operadores comparan dentro del día, sin cruzar.
 */
const PlainTimeSingle: Matcher = temporalMatcher<Temporal.PlainTime, Temporal.PlainTime>({
  parseValue: (t) => tryParse(() => Temporal.PlainTime.from(t.trim())),
  parseBound: (t) => tryParse(() => Temporal.PlainTime.from(t.trim())),
  compare: (v, b) => Temporal.PlainTime.compare(v, b),
  partial: (p, v) => (/^([01]\d|2[0-3])$/.test(p) ? v.hour === +p : undefined),
  reversed: (lo, hi) => Temporal.PlainTime.compare(lo, hi) > 0,
});

// ---------------------------------------------------------------------------------------------
// PlainZoned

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
  return tryParse(() => Temporal.ZonedDateTime.from(`2020-01-01T00:00[${id.trim()}]`).timeZoneId);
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
  if (s.includes("[")) {
    const z = tryParse(() => Temporal.ZonedDateTime.from(s));
    return z && { id: z.timeZoneId, offset: normOffset(z.offset) };
  }
  if (hasTime(s)) {
    const offset = OFFSET_AT_END.exec(s)?.[1];
    return offset && tryParse(() => Temporal.Instant.from(s)) ? { offset: normOffset(offset) } : undefined;
  }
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

// ---------------------------------------------------------------------------------------------
// semver

/**
 * Versiones y rangos de semver, con el paquete `semver`. El valor es una versión (`1.2.3`, `v1.2.3`,
 * `1.2.3-beta.1`, con metadatos `+build`); el pattern es un rango: una versión exacta (`1.2.3`), comparadores
 * (`>=1.2.3`, `<2`), `~1.2.3`, `^1.2.3`, rangos x (`1.x`, `1.2.*`), de guion (`1.2.3 - 2.3.4`) y combinaciones:
 * un espacio es AND y `||` es OR, igual que en la lógica de los demás matchers.
 * Una versión con prerelease (`1.2.3-beta.1`) solo coincide con un rango que nombre prerelease de esa misma
 * versión (`>=1.2.3-alpha`): es el comportamiento de `semver.satisfies`. Un valor o rango inválido nunca coincide.
 */
export const semver: Matcher = (pattern, value) => {
  try {
    // `semver` toma un rango vacío como `*`; aquí un pattern vacío es inválido.
    return pattern.trim() !== "" && validRange(pattern) !== null && satisfies(value.trim(), pattern.trim());
  } catch {
    return false;
  }
};

/**
 * Lógica en el pattern: `||` es OR y un espacio es AND; AND se evalúa antes que OR.
 * `">=2026-01-01 <=2026-12-31"` pide las dos condiciones; `"es || en"` pide una u otra;
 * `"a b || c"` es `(a AND b) OR c`. En `literal` y `locale`, un pattern que coincide entero, tal cual, también
 * vale (así un valor con espacios sigue funcionando). Se tolera un espacio entre un operador y su valor
 * (`> 2026-12-18`) y entre fecha y hora (`2026-12-18 10:30`).
 * Aplica a todos los matchers incluidos; un matcher propio (una función en `type`) recibe el pattern tal cual.
 */
export function withLogic(matcher: Matcher, { whole = false }: { whole?: boolean } = {}): Matcher {
  return (pattern, value) => {
    // `whole`: el pattern entero también vale tal cual (un texto literal con espacios). Los tipos de fecha no
    // lo hacen: Temporal lee "2026-12-01 2026" como fecha y hora, y eso taparía el AND.
    if (whole && matcher(pattern, value)) return true;
    const tidy = pattern
      .replace(/(>=|<=|>|<)\s+/g, "$1")
      .replace(/(\d{4}-\d{2}-\d{2})\s+(?=\d{2}:)/g, "$1T")
      .trim();
    return tidy
      .split("||")
      .map((term) => term.trim())
      .filter((term) => term !== "")
      .some((term) => term.split(/\s+/).every((token) => matcher(token, value)));
  };
}

export const literal: Matcher = withLogic(literalSingle, { whole: true });
export const locale: Matcher = withLogic(localeSingle, { whole: true });
export const PlainDate: Matcher = withLogic(PlainDateSingle);
export const PlainDateTime: Matcher = withLogic(PlainDateTimeSingle);
export const ZonedDateTime: Matcher = withLogic(ZonedDateTimeSingle);
export const PlainYearMonth: Matcher = withLogic(PlainYearMonthSingle);
export const PlainMonthDay: Matcher = withLogic(PlainMonthDaySingle);
export const PlainTime: Matcher = withLogic(PlainTimeSingle);
export const PlainZoned: Matcher = withLogic(PlainZonedSingle);

/** Los matchers incluidos, por nombre. `literal` se usa cuando la dimensión no tiene `type`. */
export const defaultMatchers: Record<string, Matcher> = { literal, locale, PlainDate, PlainDateTime, ZonedDateTime, PlainYearMonth, PlainMonthDay, PlainTime, PlainZoned, semver };

/**
 * Matcher para `type`: si es una función, es un matcher propio; si es un nombre,
 * uno de los incluidos; sin `type`, `literal`.
 */
export function matcherFor(type: string | Matcher | undefined): Matcher {
  if (typeof type === "function") return type;
  if (type === undefined) return literal;
  const m = defaultMatchers[type];
  if (!m) throw new UnknownMatcherError(type as string);
  return m;
}
