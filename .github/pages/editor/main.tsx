// Página del editor: monta OverrideEditor y carga el behavior y la entrada desde los query params.
//
//   ?behavior=<json | url>   documento de comportamiento (kind: override/behavior)
//   ?entry=<json | url>      documento de entidad (kind: override/entity); alias: ?entity=
//   ?profile=<id>            perfil de ejemplo (hamburguesa, polera, poleron, vacio)
//
// Un valor que empieza con «{» se lee como JSON; cualquier otro se descarga como URL o ruta
// relativa a la página (por ejemplo ../../examples/legacy/behaviors/ropa.json).
import { useState } from "react";
import { createRoot } from "react-dom/client";
import type { Behavior, Entity } from "../../../packages/override/src/override.ts";
import { OverrideEditor, type Documents, type Profile } from "./OverrideEditor.tsx";

const lang: "es" | "en" = document.documentElement.lang === "en" ? "en" : "es";
const t = (es: string, en: string) => (lang === "en" ? en : es);
const examples = new URL("../../examples/legacy/", location.href);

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

const fromExamples = (behavior: string, entity: string) => async (): Promise<Documents> => ({
  behavior: (await fetchJson(new URL(`behaviors/${behavior}.json`, examples).href)) as Behavior,
  entity: (await fetchJson(new URL(`entities/${entity}.json`, examples).href)) as Entity,
});

const empty = (): Documents => ({
  behavior: { kind: "override/behavior", id: "nuevo", label: t("Nuevo", "New"), dimensions: [] } as Behavior,
  entity: { kind: "override/entity", id: "nuevo-1", behavior: "nuevo", defaults: {}, overrides: [] } as Entity,
});

const PROFILES: Profile[] = [
  { id: "hamburguesa", label: t("Hamburguesa", "Burger"), load: fromExamples("hamburguesa", "hamburguesa-clasica") },
  { id: "polera", label: t("Polera", "T-shirt"), load: fromExamples("ropa", "polera-basica") },
  { id: "poleron", label: t("Polerón", "Sweatshirt"), load: fromExamples("ropa", "poleron") },
  { id: "vacio", label: t("Vacío", "Empty"), load: async () => empty() },
];

/** Arma un enlace a esta página con los documentos en los query params. */
function linkFor(docs: { behavior: Behavior; entity: Entity }) {
  const url = new URL(location.pathname, location.origin);
  url.searchParams.set("behavior", JSON.stringify(docs.behavior));
  url.searchParams.set("entry", JSON.stringify(docs.entity));
  return url.href;
}

function Page({ initial, profile, source, error }: { initial: Documents; profile?: string; source: string | null; error: string | null }) {
  const [docs, setDocs] = useState<{ behavior: Behavior; entity: Entity } | null>(null);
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
    const behavior = await readParam("behavior");
    const entity = await readParam("entry", "entity");
    checkKind(behavior, "override/behavior", "behavior");
    checkKind(entity, "override/entity", "entry");
    if (behavior !== undefined || entity !== undefined) {
      initial = { behavior: (behavior as Behavior) ?? null, entity: (entity as Entity) ?? null };
      source = t(
        `Cargado desde la URL: ${[behavior !== undefined && "behavior", entity !== undefined && "entry"].filter(Boolean).join(" y ")}.`,
        `Loaded from the URL: ${[behavior !== undefined && "behavior", entity !== undefined && "entry"].filter(Boolean).join(" and ")}.`,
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
