/** Advertencias: `override()` sigue y las deja en `result.diagnostics`. */
export type WarningCode =
  | "unknown-option"
  | "unavailable-option"
  | "unknown-dimension"
  | "incomplete-selection"
  | "max-exceeded"
  | "when-unknown-option"
  | "when-unknown-dimension";

/** Errores: `override()` y `compile()` los lanzan. */
export type ErrorCode =
  | "missing-dimensions"
  | "dimensions-mismatch"
  | "legacy-document"
  | "unknown-matcher"
  | "invalid-key"
  | "unknown-column"
  | "conflicting-rows";

export type DiagnosticCode = WarningCode | ErrorCode;

export interface DiagnosticInit {
  code: DiagnosticCode;
  message: string;
  /** Dimensión involucrada. */
  dimension?: string;
  /** Valor que originó el diagnóstico: elegido, de un `when` o de una celda. */
  value?: string;
  /** Posición del override en `entity.overrides` (solo `when-*`). */
  index?: number;
  /** Columna de la tabla (solo `compile()`). */
  column?: string;
  /** Filas de la tabla, contando desde 1 y sin el encabezado (solo `compile()`). */
  rows?: number[];
}

/**
 * Un problema de `override()` o `compile()`. Las advertencias (`level: "warning"`) no se lanzan: quedan en
 * `result.diagnostics`. Los errores son subclases (`level: "error"`) y se lanzan.
 * `message` está siempre en inglés.
 */
export class Diagnostic extends Error implements DiagnosticInit {
  readonly level: "warning" | "error" = "warning";
  readonly code: DiagnosticCode;
  readonly dimension?: string;
  readonly value?: string;
  readonly index?: number;
  readonly column?: string;
  readonly rows?: number[];
  constructor({ code, message, dimension, value, index, column, rows }: DiagnosticInit) {
    super(message);
    this.name = "Diagnostic";
    this.code = code;
    this.dimension = dimension;
    this.value = value;
    this.index = index;
    this.column = column;
    this.rows = rows;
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

/** Una columna, una opción o el `id` de la entidad no es una clave válida del estándar. */
export class InvalidKeyError extends Diagnostic {
  override readonly level = "error";
  constructor(value: string, where: string, at: { column?: string; rows?: number[] } = {}) {
    super({ code: "invalid-key", value, ...at, message: `${where}: "${value}" is not a valid key (letters, digits, "-" and "_")` });
    this.name = "InvalidKeyError";
  }
}

/** Una dimensión pedida a `compile()` no es una columna de la tabla. */
export class UnknownColumnError extends Diagnostic {
  override readonly level = "error";
  constructor(dimension: string) {
    super({ code: "unknown-column", dimension, message: `dimension "${dimension}" is not a column of the table` });
    this.name = "UnknownColumnError";
  }
}

/** Dos filas son la misma variación y tienen valores distintos. */
export class ConflictingRowsError extends Diagnostic {
  override readonly level = "error";
  constructor(first: number, second: number, column: string) {
    super({ code: "conflicting-rows", column, rows: [first, second], message: `rows ${first} and ${second} are the same variation but differ in "${column}"` });
    this.name = "ConflictingRowsError";
  }
}
