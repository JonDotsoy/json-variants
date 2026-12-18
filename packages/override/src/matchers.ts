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

/** Matcher según el `type` de la dimensión; sin `type` es `literal`. */
export const matcherFor = (type?: "locale"): Matcher => (type === "locale" ? locale : literal);
