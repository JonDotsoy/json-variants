// Lee una tabla (CSV o Excel) y la prepara para compile(): encabezados y opciones como claves
// válidas del estándar, celdas con su tipo y filas contradictorias ubicadas por su línea.
import Papa from "papaparse";
import readExcelFile from "read-excel-file/browser";
import { compile, type Dimensions, type Entity, type Row } from "../../../packages/override/src/json-variants.ts";

export interface Column {
  /** Nombre como clave válida: el que lleva la entidad. */
  key: string;
  /** Encabezado tal como viene en el archivo. */
  label: string;
}

export interface Table {
  name: string;
  columns: Column[];
  rows: { /** Línea en el archivo, contando el encabezado. */ line: number; cells: unknown[] }[];
}

/** Un nombre que se ajustó para ser una clave válida. */
export interface Rename {
  from: string;
  to: string;
}

const VALID = /^[A-Za-z0-9_-]+$/;
const isEmpty = (cell: unknown) => cell === null || cell === undefined || cell === "";

/** Claves válidas y distintas entre sí para `names`, que no se repiten. Las que ya sirven no cambian. */
export function toKeys(names: string[], separator: "_" | "-", fallback: string): Map<string, string> {
  const keys = new Map(names.filter((n) => VALID.test(n)).map((n) => [n, n]));
  const used = new Set(keys.values());
  for (const name of names) {
    if (keys.has(name)) continue;
    const plain = name.normalize("NFD").replace(/\p{M}/gu, "").replace(/[^A-Za-z0-9_-]+/g, separator);
    const base = plain.replace(/^[_-]+|[_-]+$/g, "") || fallback;
    let key = base;
    for (let n = 2; used.has(key); n++) key = `${base}${separator}${n}`;
    used.add(key);
    keys.set(name, key);
  }
  return keys;
}

/** Fecha de Excel como texto ISO: solo el día si no tiene hora. */
function isoDate(date: Date): string {
  const iso = date.toISOString();
  return iso.endsWith("T00:00:00.000Z") ? iso.slice(0, 10) : iso.slice(0, 19);
}

function cleanCell(cell: unknown): unknown {
  if (cell instanceof Date) return Number.isNaN(cell.getTime()) ? null : isoDate(cell);
  if (typeof cell === "string") return cell.trim() || null;
  return cell ?? null;
}

/**
 * Un CSV solo trae texto. Una columna pasa a número (o a booleano) si todas sus celdas lo son sin
 * perder nada al volver a texto: «007» y «9.990» se quedan como texto.
 */
function inferTypes(rows: unknown[][], width: number) {
  for (let c = 0; c < width; c++) {
    const cells = rows.map((r) => r[c]).filter((v) => !isEmpty(v)) as string[];
    const isNumber = cells.every((v) => String(Number(v)) === v && Number.isFinite(Number(v)));
    // «9.995» puede ser nueve mil: con tres decimales no se adivina.
    const ambiguous = cells.some((v) => /^-?\d{1,3}\.\d{3}$/.test(v));
    const isBoolean = cells.every((v) => /^(true|false)$/i.test(v));
    if (!cells.length || (!isBoolean && (!isNumber || ambiguous))) continue;
    for (const r of rows) if (!isEmpty(r[c])) r[c] = isBoolean ? (r[c] as string).toLowerCase() === "true" : Number(r[c]);
  }
}

/** Arma la tabla: la primera fila con datos es el encabezado; se omiten filas y columnas vacías. */
function toTable(name: string, source: unknown[][], text: boolean): Table {
  const lines = source.map((cells, i) => ({ line: i + 1, cells: cells.map(cleanCell) })).filter((r) => !r.cells.every(isEmpty));
  const [header, ...body] = lines;
  if (!header) return { name, columns: [], rows: [] };
  const width = Math.max(...lines.map((r) => r.cells.length));
  const used = [...Array(width).keys()].filter((c) => lines.some((r) => !isEmpty(r.cells[c])));

  // Dos columnas con el mismo encabezado son columnas distintas: la segunda se numera.
  const labels: string[] = [];
  for (const c of used) {
    const label = isEmpty(header.cells[c]) ? `col_${c + 1}` : String(header.cells[c]);
    let unique = label;
    for (let n = 2; labels.includes(unique); n++) unique = `${label}_${n}`;
    labels.push(unique);
  }
  const keys = toKeys(labels, "_", "col");
  const rows = body.map((r) => ({ line: r.line, cells: used.map((c) => r.cells[c] ?? null) }));
  if (text) inferTypes(rows.map((r) => r.cells), used.length);
  return { name, columns: labels.map((label) => ({ key: keys.get(label)!, label })), rows };
}

export function parseCsv(name: string, text: string): Table {
  const { data } = Papa.parse<string[]>(text.replace(/^\uFEFF/, ""), { delimitersToGuess: [",", ";", "\t", "|"] });
  return toTable(name, data, true);
}

/** Excel en Windows guarda los CSV sin UTF-8: si los bytes no lo son, se leen como windows-1252. */
function decode(bytes: ArrayBuffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

export class UnsupportedFile extends Error {}

/** Lee un archivo en el navegador. Un Excel entrega una tabla por hoja con datos. */
export async function readTables(file: File): Promise<Table[]> {
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  const tables = ["xlsx", "xlsm"].includes(extension)
    ? (await readExcelFile(file)).map(({ sheet, data }) => toTable(sheet, data as unknown[][], false))
    : ["csv", "tsv", "txt"].includes(extension)
      ? [parseCsv(file.name, decode(await file.arrayBuffer()))]
      : null;
  if (!tables) throw new UnsupportedFile(file.name);
  return tables.filter((t) => t.columns.length && t.rows.length);
}

const USUAL =
  /^(color|colou?r|talla|size|tamano|material|idioma|language|locale|region|pais|country|tema|theme|option_?[123](_value)?|option[123]_value)$/i;

/** Columnas que suelen ser dimensiones, para partir con algo elegido. */
export const guessDimensions = (table: Table) =>
  table.columns.filter((c, i) => USUAL.test(c.key) && table.rows.some((r) => !isEmpty(r.cells[i]))).map((c) => c.key);

export type Compiled =
  | { status: "empty" }
  | { status: "conflict"; lines: [number, number]; column: Column }
  | { status: "ok"; entity: Entity; dimensions: Dimensions; rows: Row[]; renames: Rename[] };

/** Compila la tabla con las dimensiones elegidas (por clave de columna). */
export function compileTable(table: Table, chosen: string[], id: string): Compiled {
  const isDimension = table.columns.map((c) => chosen.includes(c.key));
  if (!isDimension.includes(true)) return { status: "empty" };

  // Dos filas con las mismas opciones deben decir lo mismo; si no, falta elegir una dimensión.
  const seen = new Map<string, Table["rows"][number]>();
  for (const row of table.rows) {
    const variation = JSON.stringify(row.cells.map((v, c) => (isDimension[c] && !isEmpty(v) ? String(v) : null)));
    const same = seen.get(variation);
    if (!same) {
      seen.set(variation, row);
      continue;
    }
    const at = row.cells.findIndex((v, c) => !isDimension[c] && v !== same.cells[c]);
    if (at >= 0) return { status: "conflict", lines: [same.line, row.line], column: table.columns[at]! };
  }

  const renames: Rename[] = table.columns.filter((c) => c.key !== c.label).map((c) => ({ from: c.label, to: c.key }));
  const options = table.columns.map((_, c) => {
    if (!isDimension[c]) return null;
    const names = [...new Set(table.rows.map((r) => r.cells[c]).filter((v) => !isEmpty(v)).map(String))];
    const keys = toKeys(names, "-", "opcion");
    for (const [from, to] of keys) if (from !== to) renames.push({ from, to });
    return keys;
  });
  const rows = table.rows.map((r) =>
    Object.fromEntries(table.columns.map((c, i) => [c.key, options[i] && !isEmpty(r.cells[i]) ? options[i]!.get(String(r.cells[i]))! : r.cells[i]])),
  );

  const dimensions: Dimensions = {
    kind: "json-variants/dimensions",
    id: `${id}-dimensions`,
    dimensions: table.columns.flatMap((c, i) =>
      options[i]?.size
        ? [{
            key: c.key,
            label: c.label,
            min: table.rows.some((r) => isEmpty(r.cells[i])) ? 0 : 1,
            max: 1,
            options: [...options[i]!].map(([label, value]) => ({ value, label })),
          }]
        : [],
    ),
  };
  const keys = table.columns.filter((_, i) => isDimension[i]).map((c) => c.key);
  return { status: "ok", entity: compile(rows, keys, { id }), dimensions, rows, renames };
}
