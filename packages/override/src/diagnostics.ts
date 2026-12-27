/** Advertencias: `override()` sigue y las deja en `result.diagnostics`. */
export type WarningCode =
  | "unknown-option"
  | "unavailable-option"
  | "unknown-dimension"
  | "incomplete-selection"
  | "max-exceeded"
  | "when-unknown-option"
  | "when-unknown-dimension";

/** Errores: `override()` los lanza. */
export type ErrorCode = "missing-dimensions" | "dimensions-mismatch" | "legacy-document" | "unknown-matcher";

export type DiagnosticCode = WarningCode | ErrorCode;

export interface DiagnosticInit {
  code: DiagnosticCode;
  message: string;
  /** Dimensión involucrada. */
  dimension?: string;
  /** Valor elegido o del `when` que originó el diagnóstico. */
  value?: string;
  /** Posición del override en `entity.overrides` (solo `when-*`). */
  index?: number;
}

/**
 * Un problema de la resolución. Las advertencias (`level: "warning"`) no se lanzan: quedan en
 * `result.diagnostics`. Los errores son subclases (`level: "error"`) y `override()` los lanza.
 * `message` está siempre en inglés.
 */
export class Diagnostic extends Error implements DiagnosticInit {
  readonly level: "warning" | "error" = "warning";
  readonly code: DiagnosticCode;
  readonly dimension?: string;
  readonly value?: string;
  readonly index?: number;
  constructor({ code, message, dimension, value, index }: DiagnosticInit) {
    super(message);
    this.name = "Diagnostic";
    this.code = code;
    this.dimension = dimension;
    this.value = value;
    this.index = index;
  }
}

/** La entidad declara `dimensions` y no se entregó ese documento. */
export class MissingDimensionsError extends Diagnostic {
  override readonly level = "error";
  constructor(entity: string, dimensions: string) {
    super({ code: "missing-dimensions", message: `entity ${entity} requires the dimensions document ${dimensions}` });
    this.name = "MissingDimensionsError";
  }
}

/** El documento de dimensiones entregado no es el que la entidad declara. */
export class DimensionsMismatchError extends Diagnostic {
  override readonly level = "error";
  constructor(entity: string, expected: string, received: string) {
    super({ code: "dimensions-mismatch", message: `entity ${entity} uses the dimensions document ${expected}, not ${received}` });
    this.name = "DimensionsMismatchError";
  }
}

/** El documento usa la definición anterior del formato (`override/*` o `behavior`). */
export class LegacyDocumentError extends Diagnostic {
  override readonly level = "error";
  constructor(message: string) {
    super({ code: "legacy-document", message });
    this.name = "LegacyDocumentError";
  }
}

/** El `type` de una dimensión no es el nombre de un matcher incluido. */
export class UnknownMatcherError extends Diagnostic {
  override readonly level = "error";
  constructor(type: string) {
    super({ code: "unknown-matcher", message: `there is no matcher for the dimension type "${type}"` });
    this.name = "UnknownMatcherError";
  }
}
