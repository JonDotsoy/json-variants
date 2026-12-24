// Página del editor: monta OverrideEditor y carga las dimensiones y la entrada desde los query params.
//
//   ?dimensions=<json | url> documento de dimensiones (kind: json-variants/dimensions)
//   ?entry=<json | url>      documento de entidad (kind: json-variants/entity); alias: ?entity=
//   ?profile=<id>            perfil de ejemplo (hamburguesa, polera, poleron, shopify, vacio)
//
// Un valor que empieza con «{» se lee como JSON; cualquier otro se descarga como URL o ruta
// relativa a la página (por ejemplo ../../examples/dimensions/ropa.json).
import { useState } from "react";
import { createRoot } from "react-dom/client";
import type { Dimensions, Entity } from "../../../packages/override/src/json-variants.ts";
import { OverrideEditor, type Documents, type Profile } from "./OverrideEditor.tsx";

const lang: "es" | "en" = document.documentElement.lang === "en" ? "en" : "es";
const t = (es: string, en: string) => (lang === "en" ? en : es);
const examples = new URL("../../examples/", location.href);

async function fetchJson(src: string): Promise<unknown> {
  const res = await fetch(new URL(src, location.href));
  if (!res.ok) throw new Error(`${src}: HTTP ${res.status}`);
  return res.json();
}

/** Lee un query param como JSON en línea o como URL. */
async function readParam(name: string, ...aliases: string[]): Promise<unknown> {
  const params = new URLSearchParams(location.search);
  const raw = [name, ...aliases].map((n) => params.get(n)).find((v) => v != null && v.trim() !== "");
  if (raw == null) return undefined;
  const text = raw.trim();
  try {
    return text.startsWith("{") ? JSON.parse(text) : await fetchJson(text);
  } catch (e) {
    throw new Error(t(`No se pudo leer «${name}»: ${(e as Error).message}`, `Could not read "${name}": ${(e as Error).message}`));
  }
}

function checkKind(doc: unknown, kind: string, name: string) {
  if (doc === undefined) return;
  if (!doc || typeof doc !== "object" || (doc as { kind?: unknown }).kind !== kind)
    throw new Error(t(`«${name}» debe ser un documento con kind: ${kind}.`, `"${name}" must be a document with kind: ${kind}.`));
}

const fromExamples = (dimensions: string, entity: string) => async (): Promise<Documents> => ({
  dimensions: (await fetchJson(new URL(`dimensions/${dimensions}.json`, examples).href)) as Dimensions,
  entity: (await fetchJson(new URL(`entities/${entity}.json`, examples).href)) as Entity,
});

const empty = (): Documents => ({
  dimensions: { kind: "json-variants/dimensions", id: "nuevo", label: t("Nuevo", "New"), dimensions: [] },
  entity: { kind: "json-variants/entity", id: "nuevo-1", dimensions: "nuevo", defaults: {}, overrides: [] },
});

const PROFILES: Profile[] = [
  { id: "hamburguesa", label: t("Hamburguesa", "Burger"), load: fromExamples("hamburguesa", "hamburguesa-clasica") },
  { id: "polera", label: t("Polera", "T-shirt"), load: fromExamples("ropa", "polera-basica") },
  { id: "poleron", label: t("Polerón", "Sweatshirt"), load: fromExamples("ropa", "poleron") },
  { id: "shopify", label: t("Botas de Shopify", "Shopify boots"), load: fromExamples("burton-boots", "burton-boots") },
  { id: "vacio", label: t("Vacío", "Empty"), load: async () => empty() },
];

/** Arma un enlace a esta página con los documentos en los query params. */
function linkFor(docs: { dimensions: Dimensions; entity: Entity }) {
  const url = new URL(location.pathname, location.origin);
  url.searchParams.set("dimensions", JSON.stringify(docs.dimensions));
  url.searchParams.set("entry", JSON.stringify(docs.entity));
  return url.href;
}

function Page({ initial, profile, source, error }: { initial: Documents; profile?: string; source: string | null; error: string | null }) {
  const [docs, setDocs] = useState<{ dimensions: Dimensions; entity: Entity } | null>(null);
  const [msg, setMsg] = useState("");
  const copy = async () => {
    if (!docs) return;
    const href = linkFor(docs);
    try {
      await navigator.clipboard.writeText(href);
      setMsg(t("Enlace copiado.", "Link copied."));
    } catch {
      history.replaceState(null, "", href);
      setMsg(t("No se pudo copiar: el enlace quedó en la barra de direcciones.", "Could not copy: the link is in the address bar."));
    }
    setTimeout(() => setMsg(""), 2500);
  };
  return (
    <>
      {error && <p className="editor-source bad" role="alert">{error}</p>}
      {!error && source && <p className="editor-source">{source}</p>}
      <div className="editor-links">
        <button type="button" className="oe-btn" onClick={copy} disabled={!docs}>
          {t("Copiar enlace con estos documentos", "Copy link with these documents")}
        </button>
        <span className="oe-msg" role="status" aria-live="polite">
          {msg}
        </span>
      </div>
      <OverrideEditor initial={initial} profiles={PROFILES} activeProfile={profile} lang={lang} onChange={setDocs} />
    </>
  );
}

async function start() {
  const root = createRoot(document.getElementById("root")!);
  const params = new URLSearchParams(location.search);
  let initial: Documents | null = null;
  let profile: string | undefined;
  let source: string | null = null;
  let error: string | null = null;
  try {
    const old = t(
      "ya no existe: usa un documento json-variants/dimensions en «dimensions» y nómbralo en la entrada con «dimensions».",
      'no longer exists: use an json-variants/dimensions document in "dimensions" and name it in the entry with "dimensions".',
    );
    if (params.has("behavior")) throw new Error(`«behavior» ${old}`);
    const dimensions = await readParam("dimensions");
    const entity = await readParam("entry", "entity");
    checkKind(dimensions, "json-variants/dimensions", "dimensions");
    checkKind(entity, "json-variants/entity", "entry");
    if (entity && "behavior" in (entity as object)) throw new Error(`entry: «behavior» ${old}`);
    if (dimensions !== undefined || entity !== undefined) {
      initial = { dimensions: (dimensions as Dimensions) ?? null, entity: (entity as Entity) ?? null };
      source = t(
        `Cargado desde la URL: ${[dimensions !== undefined && "dimensions", entity !== undefined && "entry"].filter(Boolean).join(" y ")}.`,
        `Loaded from the URL: ${[dimensions !== undefined && "dimensions", entity !== undefined && "entry"].filter(Boolean).join(" and ")}.`,
      );
    }
  } catch (e) {
    error = (e as Error).message;
  }
  if (!initial) {
    const p = PROFILES.find((x) => x.id === params.get("profile")) ?? PROFILES[0];
    try {
      initial = await p.load();
      profile = p.id;
    } catch (e) {
      error ??= (e as Error).message;
      initial = empty();
      profile = "vacio";
    }
  }
  root.render(<Page initial={initial} profile={profile} source={source} error={error} />);
}

start();
