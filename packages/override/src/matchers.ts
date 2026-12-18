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

/** Matchers por nombre: el `type` de una dimensión elige uno. */
export type Matchers = Record<string, Matcher>;

/** Los matchers incluidos. `literal` se usa cuando la dimensión no tiene `type`. */
export const defaultMatchers: Matchers = { literal, locale };

/**
 * Matcher para `type`: si es una función, es un matcher propio; si es un nombre,
 * se busca primero en `custom` y luego en los incluidos; sin `type`, `literal`.
 */
export function matcherFor(type: string | Matcher | undefined, custom: Matchers = {}): Matcher {
  if (typeof type === "function") return type;
  if (type === undefined) return custom.literal ?? literal;
  const m = custom[type] ?? defaultMatchers[type];
  if (!m) throw new Error(`no hay un matcher para el tipo de dimensión "${type}"`);
  return m;
}
