// Página del compilador: carga un CSV o un Excel, deja elegir las dimensiones en el encabezado de
// la tabla y muestra la entidad que entrega compile(). El archivo se lee en el navegador.
import { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { highlightCode } from "../highlight.js";
import burtonBoots from "../../../examples/tables/burton-boots.csv" with { type: "text" };
import { compileTable, guessDimensions, parseCsv, readTables, toKeys, UnsupportedFile, type Table } from "./model.ts";

const lang: "es" | "en" = document.documentElement.lang === "en" ? "en" : "es";
const t = (es: string, en: string) => (lang === "en" ? en : es);
const number = new Intl.NumberFormat(lang === "en" ? "en-US" : "es-CL");

/** Filas de la tabla que se muestran; se compilan todas. */
const PREVIEW_ROWS = 50;
/** Largo del JSON que se muestra; al copiar o descargar va completo. */
const PREVIEW_JSON = 60_000;
/** Un enlace más largo que esto lo rechazan algunos navegadores y servidores. */
const MAX_LINK = 8_000;

const BASIC_TEE = t(
  `color,talla,titulo,precio,stock,imagen
blanco,S,Polera básica,9990,12,blanca.jpg
blanco,M,Polera básica,9990,12,blanca.jpg
blanco,XL,Polera básica,10990,12,blanca.jpg
negro,S,Polera básica,9990,0,negra.jpg
negro,M,Polera básica,9990,12,negra.jpg
negro,XL,Polera básica,10990,12,negra.jpg
rojo,S,Polera básica,9990,12,roja.jpg
rojo,M,Polera básica,9990,12,roja.jpg
rojo,XL,Polera básica,10990,3,roja.jpg`,
  `color,size,title,price,stock,image
white,S,Basic tee,9990,12,white.jpg
white,M,Basic tee,9990,12,white.jpg
white,XL,Basic tee,10990,12,white.jpg
black,S,Basic tee,9990,0,black.jpg
black,M,Basic tee,9990,12,black.jpg
black,XL,Basic tee,10990,12,black.jpg
red,S,Basic tee,9990,12,red.jpg
red,M,Basic tee,9990,12,red.jpg
red,XL,Basic tee,10990,3,red.jpg`,
);

interface Example {
  label: string;
  file: string;
  csv: string;
  /** De dónde salen los datos, si no son inventados. */
  source?: { text: string; href: string };
}

const EXAMPLES: Example[] = [
  { label: t("Polera", "T-shirt"), file: t("polera-basica.csv", "basic-tee.csv"), csv: BASIC_TEE },
  {
    label: t("Botas de Shopify", "Shopify boots"),
    file: "burton-boots.csv",
    csv: burtonBoots,
    source: {
      text: t("Variantes de «Burton Boots», de los datos de prueba de Shopify", 'Variants of "Burton Boots", from Shopify\'s test data'),
      href: "https://github.com/Shopify/liquid/blob/main/performance/shopify/vision.database.yml",
    },
  },
];

const idFrom = (name: string) => toKeys([name.replace(/\.[^.]+$/, "")], "-", "entity").values().next().value!;
const size = (value: unknown) => new Blob([JSON.stringify(value)]).size;
const bytes = (n: number) => (n < 1024 ? `${n} B` : `${number.format(Math.round(n / 102.4) / 10)} KB`);

interface Loaded {
  file: string;
  tables: Table[];
  source?: Example["source"];
}

function Compiler() {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [sheet, setSheet] = useState(0);
  const [chosen, setChosen] = useState<string[]>([]);
  const [id, setId] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  /** Última carga pedida: una lectura lenta no reemplaza a una más nueva. */
  const request = useRef(0);

  const show = (file: string, tables: Table[], source?: Example["source"]) => {
    setLoaded({ file, tables, source });
    setSheet(0);
    setChosen(guessDimensions(tables[0]!));
    setId(idFrom(file));
  };

  const open = async (file: File) => {
    const current = ++request.current;
    setBusy(true);
    setError("");
    try {
      const tables = await readTables(file);
      if (current !== request.current) return;
      if (tables.length) show(file.name, tables);
      else setError(t(`«${file.name}» no tiene filas bajo el encabezado.`, `"${file.name}" has no rows below the header.`));
    } catch (e) {
      if (current !== request.current) return;
      setError(
        e instanceof UnsupportedFile
          ? t(`No se puede leer «${file.name}». Usa un archivo .csv o .xlsx.`, `Can't read "${file.name}". Use a .csv or .xlsx file.`)
          : t(`No se pudo leer «${file.name}»: el archivo parece dañado.`, `Could not read "${file.name}": the file looks damaged.`),
      );
    } finally {
      if (current === request.current) setBusy(false);
    }
  };

  const openExample = ({ file, csv, source }: Example) => {
    request.current++;
    setBusy(false);
    setError("");
    show(file, [parseCsv(file, csv)], source);
  };

  // Se puede soltar en cualquier parte de la página: fuera de la zona el navegador abriría el archivo.
  const openRef = useRef(open);
  openRef.current = open;
  useEffect(() => {
    const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes("Files");
    const over = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      setDragging(true);
    };
    const leave = (e: DragEvent) => !e.relatedTarget && setDragging(false);
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      setDragging(false);
      const file = e.dataTransfer!.files[0];
      if (file) openRef.current(file);
    };
    addEventListener("dragover", over);
    addEventListener("dragleave", leave);
    addEventListener("drop", drop);
    return () => {
      removeEventListener("dragover", over);
      removeEventListener("dragleave", leave);
      removeEventListener("drop", drop);
    };
  }, []);

  const table = loaded?.tables[sheet];
  return (
    <div className="cp">
      <div className={`cp-drop${dragging ? " over" : ""}${loaded ? " small" : ""}`}>
        <p className="cp-drop-title">
          {busy
            ? t("Leyendo el archivo…", "Reading the file…")
            : loaded
              ? <><strong>{loaded.file}</strong> <span className="cp-muted">{t("Suelta otro archivo para cambiarlo.", "Drop another file to replace it.")}</span></>
              : t("Arrastra y suelta aquí tu Excel o CSV", "Drag and drop your Excel or CSV here")}
        </p>
        <div className="cp-actions">
          <button type="button" className="oe-btn primary" onClick={() => input.current?.click()}>
            {t("Elegir archivo", "Choose file")}
          </button>
          <span className="cp-muted">{t("o prueba un ejemplo:", "or try an example:")}</span>
          {EXAMPLES.map((x) => (
            <button key={x.file} type="button" className="oe-btn" onClick={() => openExample(x)}>{x.label}</button>
          ))}
        </div>
        <input
          ref={input}
          type="file"
          hidden
          accept=".csv,.tsv,.txt,.xlsx,.xlsm"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) open(file);
          }}
        />
        {!loaded && (
          <p className="cp-muted">
            {t(
              "Archivos .csv o .xlsx con los nombres de las columnas en la primera fila. Se leen en tu navegador: no se suben a ningún servidor.",
              "Files in .csv or .xlsx, with the column names in the first row. They are read in your browser: nothing is uploaded.",
            )}
          </p>
        )}
      </div>
      {error && <p className="cp-notice bad" role="alert">{error}</p>}
      {table && (
        <>
          {loaded.source && <p className="cp-muted"><a href={loaded.source.href}>{loaded.source.text}</a></p>}
          {loaded.tables.length > 1 && (
            <label className="cp-field">
              <span>{t("Hoja", "Sheet")}</span>
              <select
                value={sheet}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  setSheet(next);
                  setChosen(guessDimensions(loaded.tables[next]!));
                }}
              >
                {loaded.tables.map((x, i) => <option key={x.name} value={i}>{x.name}</option>)}
              </select>
            </label>
          )}
          <Workspace table={table} chosen={chosen} onChoose={setChosen} id={id} onId={setId} />
        </>
      )}
    </div>
  );
}

interface WorkspaceProps {
  table: Table;
  chosen: string[];
  onChoose: (keys: string[]) => void;
  id: string;
  onId: (id: string) => void;
}

function Workspace({ table, chosen, onChoose, id, onId }: WorkspaceProps) {
  const validId = /^[A-Za-z0-9_-]+$/.test(id);
  const result = useMemo(() => compileTable(table, chosen, validId ? id : "entity"), [table, chosen, id, validId]);
  const toggle = (key: string) => onChoose(chosen.includes(key) ? chosen.filter((k) => k !== key) : [...chosen, key]);
  const conflict = result.status === "conflict" ? result : null;
  // Las filas en conflicto se muestran aunque queden fuera de la vista previa.
  const shown = table.rows.filter((r, i) => i < PREVIEW_ROWS || conflict?.lines.includes(r.line));

  return (
    <>
      <section aria-labelledby="cp-h-table">
        <h2 id="cp-h-table">{t("1. Elige las dimensiones", "1. Pick the dimensions")}</h2>
        <p className="cp-muted">
          {t(
            "Toca en el encabezado las columnas que distinguen una variación de otra, como el color o la talla. Las demás quedan como propiedades.",
            "Tap the header of the columns that tell one variation from another, such as color or size. The rest stay as properties.",
          )}
        </p>
        <div className="cp-table-wrap" tabIndex={0} role="region" aria-label={t("Tabla cargada", "Loaded table")}>
          <table className="cp-table">
            <thead>
              <tr>
                <th className="cp-n"><span className="oe-sr">{t("Fila", "Row")}</span></th>
                {table.columns.map((c) => {
                  const on = chosen.includes(c.key);
                  return (
                    <th key={c.key} className={on ? "dim" : ""}>
                      <button type="button" aria-pressed={on} data-key={c.key} onClick={() => toggle(c.key)}>
                        <span className="cp-check" aria-hidden="true">{on ? "✓" : ""}</span>
                        <span>
                          {c.label}
                          <small>{on ? t("dimensión", "dimension") : t("propiedad", "property")}</small>
                        </span>
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.line} className={conflict?.lines.includes(r.line) ? "conflict" : ""}>
                  <td className="cp-n">{r.line}</td>
                  {table.columns.map((c, i) => {
                    const v = r.cells[i];
                    return (
                      <td key={c.key} className={`${chosen.includes(c.key) ? "dim" : ""}${typeof v === "number" ? " num" : ""}`}>
                        {v === null ? <i>—</i> : String(v)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {shown.length < table.rows.length && (
          <p className="cp-muted">
            {t(
              `Se muestran ${shown.length} de ${number.format(table.rows.length)} filas. Se compilan todas.`,
              `Showing ${shown.length} of ${number.format(table.rows.length)} rows. All of them are compiled.`,
            )}
          </p>
        )}
      </section>

      <section aria-labelledby="cp-h-result">
        <h2 id="cp-h-result">{t("2. Resultado", "2. Result")}</h2>
        <div role="status" aria-live="polite">
          {result.status === "empty" && (
            <p className="cp-notice">{t("Elige al menos una dimensión en el encabezado de la tabla.", "Pick at least one dimension in the table header.")}</p>
          )}
          {conflict && (
            <p className="cp-notice warn">
              {t(
                `Las filas ${conflict.lines[0]} y ${conflict.lines[1]} tienen las mismas opciones, pero un valor distinto en «${conflict.column.label}». Falta marcar como dimensión la columna que las distingue, o una de las dos sobra.`,
                `Rows ${conflict.lines[0]} and ${conflict.lines[1]} have the same options but a different value in "${conflict.column.label}". Mark the column that tells them apart as a dimension, or remove one of them.`,
              )}
            </p>
          )}
          {result.status === "ok" && <Stats rows={result.rows} overrides={result.entity.overrides!.length} entity={result.entity} />}
        </div>
        {result.status === "ok" && (
          <>
            <label className="cp-field">
              <span>{t("id de la entidad", "Entity id")}</span>
              <input type="text" value={id} aria-invalid={!validId} onChange={(e) => onId(e.target.value)} autoCapitalize="off" autoCorrect="off" spellCheck={false} />
              {!validId && <small className="cp-bad">{t("Usa solo letras, dígitos, guion y guion bajo.", "Use only letters, digits, hyphens and underscores.")}</small>}
            </label>
            {result.renames.length > 0 && (
              <details className="cp-renames">
                <summary>
                  {t(`${result.renames.length} nombres ajustados al formato`, `${result.renames.length} names adjusted to the format`)}
                </summary>
                <p className="cp-muted">{t("Las claves solo pueden llevar letras sin tilde, dígitos, guion y guion bajo.", "Keys can only have unaccented letters, digits, hyphens and underscores.")}</p>
                <ul>
                  {result.renames.slice(0, 100).map((r, i) => <li key={i}>{r.from} → <code>{r.to}</code></li>)}
                </ul>
              </details>
            )}
            <Output id={validId ? id : "entity"} entity={result.entity} dimensions={result.dimensions} />
          </>
        )}
      </section>
    </>
  );
}

function Stats({ rows, overrides, entity }: { rows: unknown[]; overrides: number; entity: unknown }) {
  const [before, after] = useMemo(() => [size(rows), size(entity)], [rows, entity]);
  const change = Math.round((after / before - 1) * 100);
  return (
    <dl className="cp-stats">
      <div><dt>{t("Filas", "Rows")}</dt><dd>{number.format(rows.length)}</dd></div>
      <div><dt>Overrides</dt><dd>{number.format(overrides)}</dd></div>
      <div>
        <dt>{t("Tamaño en JSON", "JSON size")}</dt>
        <dd>{bytes(before)} → {bytes(after)} <small className={change < 0 ? "cp-good" : ""}>{change > 0 ? "+" : change < 0 ? "−" : ""}{Math.abs(change)} %</small></dd>
      </div>
    </dl>
  );
}

function Output({ id, entity, dimensions }: { id: string; entity: { kind: string }; dimensions: { id: string } }) {
  const [msg, setMsg] = useState("");
  const json = useMemo(() => JSON.stringify(entity, null, 2), [entity]);
  const html = useMemo(() => highlightCode(json.slice(0, PREVIEW_JSON)), [json]);
  const link = useMemo(() => {
    const query = new URLSearchParams({ dimensions: JSON.stringify(dimensions), entry: JSON.stringify({ ...entity, dimensions: dimensions.id }) });
    const url = `../editor/?${query}`;
    return url.length <= MAX_LINK ? url : null;
  }, [entity, dimensions]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(json);
      setMsg(t("JSON copiado.", "JSON copied."));
    } catch {
      setMsg(t("No se pudo copiar. Usa «Descargar».", 'Could not copy. Use "Download".'));
    }
    setTimeout(() => setMsg(""), 2500);
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([json + "\n"], { type: "application/json" }));
    Object.assign(document.createElement("a"), { href: url, download: `${id}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <>
      <div className="cp-actions">
        <button type="button" className="oe-btn primary" onClick={download}>{t("Descargar JSON", "Download JSON")}</button>
        <button type="button" className="oe-btn" onClick={copy}>{t("Copiar", "Copy")}</button>
        {link && <a className="oe-btn" href={link}>{t("Abrir en el editor", "Open in the editor")}</a>}
        <span className="oe-msg" role="status" aria-live="polite">{msg}</span>
      </div>
      <pre className="cp-json" tabIndex={0}><code dangerouslySetInnerHTML={{ __html: html }} /></pre>
      {json.length > PREVIEW_JSON && (
        <p className="cp-muted">{t("Se muestra el comienzo. Al copiar o descargar va completo.", "Only the beginning is shown. Copy and download include everything.")}</p>
      )}
    </>
  );
}

createRoot(document.getElementById("root")!).render(<Compiler />);
