// Editor de override.json: define el behavior, edita una entrada en modo override, muestra
// el resultado calculado por override.js, todas las variaciones y los documentos JSON.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Behavior, Entity, Operation } from "../../../packages/override/src/override.ts";
import {
  EDITOR_TYPES,
  KEY_RE,
  OPERATIONS,
  byteSize,
  compute,
  currentWhen,
  dimensionChoices,
  dimensionValues,
  dims,
  findRule,
  fromDocuments,
  props,
  toBehavior,
  toEntity,
  uid,
  validate,
  variationCount,
  variations,
  type EditorState,
  type EditorType,
  type Field,
  type Selection,
} from "./model.ts";
import { JsonPreview } from "./JsonPreview.tsx";

export interface Documents {
  behavior: Behavior | null;
  entity: Entity | null;
}

export interface Profile {
  id: string;
  label: string;
  load: () => Promise<Documents>;
}

export interface OverrideEditorProps {
  initial: Documents;
  profiles?: Profile[];
  /** Perfil cargado al inicio, para marcarlo como activo. */
  activeProfile?: string;
  lang?: "es" | "en";
  /** Se llama con los documentos cada vez que cambian (por ejemplo para armar un enlace). */
  onChange?: (docs: { behavior: Behavior; entity: Entity }) => void;
}

type T = (es: string, en: string) => string;
const TYPE_LABEL: Record<EditorType, [string, string]> = {
  text: ["texto", "text"],
  textarea: ["texto largo", "long text"],
  number: ["número", "number"],
  boolean: ["sí/no", "yes/no"],
  date: ["fecha", "date"],
  color: ["color", "color"],
  url: ["url", "url"],
  json: ["json", "json"],
};
const TABS = [
  ["behavior", "Behavior", "Behavior"],
  ["entry", "Entrada", "Entry"],
  ["output", "Output", "Output"],
  ["variations", "Variaciones", "Variations"],
  ["json", "JSON", "JSON"],
] as const;
type TabId = (typeof TABS)[number][0];

const fmt = (v: unknown) => (v === undefined ? "" : JSON.stringify(v));
const short = (v: unknown, t: T) => {
  if (typeof v === "string" && v.startsWith("data:")) return t(`imagen data: (${byteSize(v, "es-CL")})`, `data image (${byteSize(v, "en-US")})`);
  if (typeof v === "boolean") return v ? t("sí", "yes") : t("no", "no");
  if (v === undefined || v === "") return t("(vacío)", "(empty)");
  return typeof v === "string" ? v : JSON.stringify(v);
};

export function OverrideEditor({ initial, profiles = [], activeProfile, lang = "es", onChange }: OverrideEditorProps) {
  const t: T = (es, en) => (lang === "en" ? en : es);
  const locale = lang === "en" ? "en-US" : "es-CL";
  const [state, setState] = useState<EditorState>(() => fromDocuments(initial.behavior, initial.entity));
  const [tab, setTab] = useState<TabId>("behavior");
  const [profile, setProfile] = useState(activeProfile ?? "");
  const [loadError, setLoadError] = useState<string | null>(null);

  /** Aplica un cambio sobre una copia del estado. */
  const update = (fn: (s: EditorState) => void) =>
    setState((prev) => {
      const next = structuredClone(prev);
      fn(next);
      next.overrides = next.overrides.filter((o) => Object.keys(o.when).length && Object.keys(o.values).length);
      return next;
    });

  useEffect(() => {
    onChange?.({ behavior: toBehavior(state), entity: toEntity(state) });
  }, [state]);

  const switchTab = (id: TabId) => {
    if (id === tab) return;
    const go = () => setTab(id);
    const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
    if (doc.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) doc.startViewTransition(go);
    else go();
  };

  const loadProfile = async (p: Profile) => {
    try {
      const docs = await p.load();
      setState(fromDocuments(docs.behavior, docs.entity));
      setProfile(p.id);
      setLoadError(null);
    } catch (e) {
      setLoadError((e as Error).message);
    }
  };

  const ctx: Ctx = { state, update, t, locale, lang, goTo: switchTab };

  return (
    <div className="oe">
      {profiles.length > 0 && (
        <div className="oe-profiles">
          <span className="oe-eyebrow">{t("Perfil de edición", "Editing profile")}</span>
          <div className="oe-chips" role="group" aria-label={t("Perfiles de edición", "Editing profiles")}>
            {profiles.map((p) => (
              <button key={p.id} type="button" className="oe-chip" aria-pressed={p.id === profile} onClick={() => loadProfile(p)}>
                {p.label}
              </button>
            ))}
          </div>
          <span className="oe-note">{t("Elegir un perfil reemplaza el behavior, la entrada y sus overrides.", "Choosing a profile replaces the behavior, the entry and its overrides.")}</span>
          {loadError && <span className="oe-err">{loadError}</span>}
        </div>
      )}
      <div className="oe-tabs" role="tablist" aria-label={t("Secciones del editor", "Editor sections")}>
        {TABS.map(([id, es, en], i) => (
          <button
            key={id}
            role="tab"
            id={`oe-t-${id}`}
            aria-controls={`oe-p-${id}`}
            aria-selected={tab === id}
            tabIndex={tab === id ? 0 : -1}
            onClick={() => switchTab(id)}
            onKeyDown={(e) => {
              const n = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
              if (!n) return;
              const next = TABS[(i + n + TABS.length) % TABS.length][0];
              switchTab(next);
              document.getElementById(`oe-t-${next}`)?.focus();
            }}
          >
            <span className="oe-tn">{i + 1} · </span>
            {t(es, en)}
          </button>
        ))}
      </div>
      <div className="oe-panels">
        <section className="oe-panel" role="tabpanel" id={`oe-p-${tab}`} aria-labelledby={`oe-t-${tab}`}>
          {tab === "behavior" && <BehaviorTab {...ctx} />}
          {tab === "entry" && <EntryTab {...ctx} />}
          {tab === "output" && <OutputTab {...ctx} />}
          {tab === "variations" && <VariationsTab {...ctx} />}
          {tab === "json" && <JsonTab {...ctx} />}
        </section>
      </div>
    </div>
  );
}

interface Ctx {
  state: EditorState;
  update: (fn: (s: EditorState) => void) => void;
  t: T;
  locale: string;
  lang: "es" | "en";
  goTo: (tab: TabId) => void;
}

// ---------------------------------------------------------------- integridad de claves

function renameKey(s: EditorState, f: Field, nk: string) {
  const ok = f.key;
  if (f.isDimension) {
    if (ok in s.picked) {
      s.picked[nk] = s.picked[ok];
      delete s.picked[ok];
    }
    for (const o of s.overrides)
      if (ok in o.when) {
        o.when[nk] = o.when[ok];
        delete o.when[ok];
      }
  } else {
    for (const o of s.overrides)
      if (ok in o.values) {
        o.values[nk] = o.values[ok];
        delete o.values[ok];
      }
    for (const d of dims(s))
      if (d.operations && ok in d.operations) {
        d.operations[nk] = d.operations[ok];
        delete d.operations[ok];
      }
  }
  s.fields.find((x) => x.uid === f.uid)!.key = nk;
}

function removeField(s: EditorState, f: Field) {
  if (f.isDimension) {
    delete s.picked[f.key];
    for (const o of s.overrides) delete o.when[f.key];
  } else {
    for (const o of s.overrides) delete o.values[f.key];
    for (const d of dims(s)) if (d.operations) delete d.operations[f.key];
  }
  s.fields = s.fields.filter((x) => x.uid !== f.uid);
}

function setDimension(s: EditorState, uidv: string, on: boolean, label1 = "Opción 1") {
  const f = s.fields.find((x) => x.uid === uidv)!;
  if (on) {
    for (const o of s.overrides) delete o.values[f.key];
    for (const d of dims(s)) if (d.operations) delete d.operations[f.key];
    f.behavior ??= "override";
    f.min ??= 1;
    f.max ??= Math.max(1, f.min);
    f.default ??= [];
    f.operations ??= {};
    if (!f.options?.length) f.options = [{ value: "op1", label: label1 }];
    s.picked[f.key] = [];
  } else {
    for (const o of s.overrides) delete o.when[f.key];
    delete s.picked[f.key];
  }
  f.isDimension = on;
}

// ---------------------------------------------------------------- pestaña 1: behavior

function BehaviorTab(c: Ctx) {
  const { state, update, t } = c;
  return (
    <div className="oe-stack">
      <VariationSummary {...c} />
      <div className="oe-grid3">
        <Labeled label={t("ID del behavior", "Behavior id")}>
          <KeyInput value={state.id} onCommit={(v) => update((s) => void (s.id = v))} t={t} />
        </Labeled>
        <Labeled label={t("Etiqueta", "Label")}>
          <input type="text" value={state.label} onChange={(e) => update((s) => void (s.label = e.target.value))} />
        </Labeled>
        <Labeled label={t("ID de la entrada", "Entry id")}>
          <KeyInput value={state.entryId} onCommit={(v) => update((s) => void (s.entryId = v))} t={t} />
        </Labeled>
      </div>
      <p className="oe-muted">
        {t(
          "Cada campo es una propiedad del formulario o, si activas «Es una dimensión», una dimensión con opciones y reglas de combinación. Los valores por defecto se editan en la pestaña Entrada.",
          'Each field is a form property or, if you turn on "Is a dimension", a dimension with options and combination rules. Default values are edited in the Entry tab.',
        )}
      </p>
      <ol className="oe-fields">
        {state.fields.map((f, i) => (
          <FieldCard key={f.uid} f={f} index={i} {...c} />
        ))}
      </ol>
      <button
        type="button"
        className="oe-btn primary"
        onClick={() =>
          update((s) => {
            let k = "field", n = 2;
            while (s.fields.some((x) => x.key === k)) k = `field${n++}`;
            s.fields.push({ uid: uid(), key: k, label: t("Nuevo campo", "New field"), editorType: "text", isDimension: false, defaultValue: "" });
          })
        }
      >
        + {t("Agregar campo", "Add field")}
      </button>
    </div>
  );
}

function VariationSummary({ state, t, locale, goTo }: Ctx) {
  const ds = dims(state);
  const total = variationCount(state);
  const changing = useMemo(() => {
    let n = 0;
    for (const sel of variations(state, 500)) if ((compute(state, sel).result?.trace ?? []).some((x) => "key" in x)) n++;
    return n;
  }, [state]);
  if (!ds.length)
    return (
      <div className="oe-summary">
        <span className="oe-eyebrow">{t("Variaciones", "Variations")}</span>
        <p className="oe-muted">{t("Sin dimensiones: la entrada tiene una sola variación.", "No dimensions: the entry has a single variation.")}</p>
      </div>
    );
  return (
    <div className="oe-summary">
      <div className="oe-summary-top">
        <span className="oe-eyebrow">{t("Variaciones", "Variations")}</span>
        <span>
          <b className="oe-big">{total.toLocaleString(locale)}</b> {t("en total", "in total")}
        </span>
      </div>
      <div className="oe-mono oe-muted">
        {ds.map((d) => dimensionChoices(state, d).length).join(" × ")} = {total.toLocaleString(locale)}
      </div>
      <ul className="oe-summary-list">
        {ds.map((d) => {
          const vals = dimensionValues(state, d);
          const extra = vals.filter((v) => v.extra).length;
          return (
            <li key={d.uid}>
              <b>{d.label}</b>
              <span className="oe-mono">{dimensionChoices(state, d).length}</span>
              <small>
                {d.behavior} · {d.min}–{d.max} {t("de", "of")} {vals.length} {t("opciones", "options")}
                {extra ? ` (${extra} extra)` : ""}
                {(d.min ?? 0) === 0 ? t(" · incluye default", " · includes default") : ""}
              </small>
            </li>
          );
        })}
      </ul>
      <p className="oe-muted oe-small">
        {total > 500 ? t("De las primeras 500, ", "Of the first 500, ") : ""}
        {changing.toLocaleString(locale)} {t("cambian algún valor.", "change some value.")}{" "}
        <button type="button" className="oe-link" onClick={() => goTo("variations")}>
          {t("Ver tabla", "See table")}
        </button>
      </p>
    </div>
  );
}

function FieldCard({ f, index, state, update, t }: Ctx & { f: Field; index: number }) {
  const [open, setOpen] = useState(false);
  const mutate = (fn: (x: Field, s: EditorState) => void) => update((s) => fn(s.fields.find((x) => x.uid === f.uid)!, s));
  const others = props(state);
  return (
    <li className={`oe-card${f.isDimension ? " is-dim" : ""}`}>
      <div className="oe-card-bar">
        <span className={`oe-badge${f.isDimension ? " on" : ""}`}>{f.isDimension ? t("Dimensión", "Dimension") : t("Propiedad", "Property")}</span>
        <b className="oe-card-title">{f.label || f.key}</b>
        <span className="oe-card-actions">
          <button type="button" className="oe-icon" aria-label={t("Subir", "Move up")} disabled={index === 0} onClick={() => update((s) => void s.fields.splice(index - 1, 0, s.fields.splice(index, 1)[0]))}>
            ↑
          </button>
          <button
            type="button"
            className="oe-icon"
            aria-label={t("Bajar", "Move down")}
            disabled={index === state.fields.length - 1}
            onClick={() => update((s) => void s.fields.splice(index + 1, 0, s.fields.splice(index, 1)[0]))}
          >
            ↓
          </button>
          <button type="button" className="oe-icon danger" aria-label={t("Eliminar", "Delete")} onClick={() => update((s) => removeField(s, f))}>
            ✕
          </button>
        </span>
      </div>
      <div className="oe-card-body">
        <div className="oe-grid2">
          <Labeled label={t("Clave (key)", "Key")}>
            <KeyInput
              value={f.key}
              t={t}
              taken={state.fields.filter((x) => x.uid !== f.uid).map((x) => x.key)}
              onCommit={(v) => update((s) => renameKey(s, f, v))}
            />
          </Labeled>
          <Labeled label={t("Etiqueta", "Label")}>
            <input type="text" value={f.label} onChange={(e) => mutate((x) => void (x.label = e.target.value))} />
          </Labeled>
        </div>
        <Labeled label={t("Tipo de dato", "Data type")}>
          <select value={f.editorType} onChange={(e) => mutate((x) => void (x.editorType = e.target.value as EditorType))}>
            {EDITOR_TYPES.map((ty) => (
              <option key={ty} value={ty}>
                {t(...TYPE_LABEL[ty])}
              </option>
            ))}
          </select>
        </Labeled>
        <label className="oe-switch">
          <input type="checkbox" role="switch" checked={f.isDimension} onChange={(e) => update((s) => setDimension(s, f.uid, e.target.checked, t("Opción 1", "Option 1")))} />
          <span className="oe-track" aria-hidden="true">
            <span className="oe-knob" />
          </span>
          <span>
            <b>{t("Es una dimensión", "Is a dimension")}</b>
            <small>
              {f.isDimension
                ? t("Activa: opciones, min/max y behavior.", "On: options, min/max and behavior.")
                : t("Inactiva: solo define un campo del formulario.", "Off: it only defines a form field.")}
            </small>
          </span>
        </label>
        {f.isDimension && (
          <details className="oe-adv" open={open} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
            <summary>
              <b>{t("Opciones de la dimensión", "Dimension options")}</b>
              <small>
                {" "}
                {f.behavior} · min {f.min} · max {f.max} · {f.options?.length ?? 0} {t("opciones", "options")}
              </small>
            </summary>
            <div className="oe-adv-body">
              <div className="oe-grid3">
                <Labeled label="Behavior">
                  <select value={f.behavior} onChange={(e) => mutate((x) => void (x.behavior = e.target.value as Operation))}>
                    {OPERATIONS.map((o) => (
                      <option key={o}>{o}</option>
                    ))}
                  </select>
                </Labeled>
                <Labeled label={t("Mínimo (min)", "Minimum (min)")}>
                  <input
                    type="number"
                    min={0}
                    inputMode="numeric"
                    value={f.min}
                    onChange={(e) =>
                      mutate((x) => {
                        x.min = Math.max(0, parseInt(e.target.value, 10) || 0);
                        if ((x.max ?? 1) < x.min) x.max = Math.max(1, x.min);
                      })
                    }
                  />
                </Labeled>
                <Labeled label={t("Máximo (max)", "Maximum (max)")}>
                  <input
                    type="number"
                    min={1}
                    inputMode="numeric"
                    value={f.max}
                    onChange={(e) =>
                      mutate((x) => {
                        x.max = Math.max(1, parseInt(e.target.value, 10) || 1);
                        if ((x.min ?? 0) > x.max) x.min = x.max;
                      })
                    }
                  />
                </Labeled>
              </div>
              <fieldset className="oe-fs">
                <legend>{t("Valores por defecto (default)", "Default values (default)")}</legend>
                <div className="oe-chips">
                  {(f.options ?? []).map((o) => (
                    <button
                      key={o.value}
                      type="button"
                      className="oe-chip"
                      aria-pressed={!!f.default?.includes(o.value)}
                      onClick={() =>
                        mutate((x) => {
                          const d = x.default ?? [];
                          x.default = d.includes(o.value) ? d.filter((v) => v !== o.value) : (x.max ?? 1) === 1 ? [o.value] : [...d, o.value];
                        })
                      }
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
              </fieldset>
              {f.behavior !== "customize" && others.length > 0 && (
                <fieldset className="oe-fs">
                  <legend>{t("Operación por propiedad (operations)", "Operation per property (operations)")}</legend>
                  <div className="oe-grid2">
                    {others.map((p) => (
                      <Labeled key={p.uid} label={p.label || p.key}>
                        <select
                          value={f.operations?.[p.key] ?? ""}
                          onChange={(e) =>
                            mutate((x) => {
                              x.operations ??= {};
                              if (e.target.value) x.operations[p.key] = e.target.value as Operation;
                              else delete x.operations[p.key];
                            })
                          }
                        >
                          <option value="">{t("(usa el behavior)", "(uses the behavior)")}</option>
                          {OPERATIONS.filter((o) => o !== "customize").map((o) => (
                            <option key={o}>{o}</option>
                          ))}
                        </select>
                      </Labeled>
                    ))}
                  </div>
                </fieldset>
              )}
              <fieldset className="oe-fs">
                <legend>{t("Opciones (options)", "Options (options)")}</legend>
                {(f.options ?? []).map((o, oi) => (
                  <div className="oe-opt" key={oi}>
                    <Labeled label={t("Valor", "Value")}>
                      <KeyInput
                        value={o.value}
                        t={t}
                        taken={(f.options ?? []).filter((_, j) => j !== oi).map((x) => x.value)}
                        onCommit={(v) =>
                          update((s) => {
                            const x = s.fields.find((y) => y.uid === f.uid)!;
                            const old = x.options![oi].value;
                            x.options![oi].value = v;
                            x.default = (x.default ?? []).map((d) => (d === old ? v : d));
                            s.picked[x.key] = (s.picked[x.key] ?? []).map((d) => (d === old ? v : d));
                            for (const r of s.overrides) if (r.when[x.key] === old) r.when[x.key] = v;
                          })
                        }
                      />
                    </Labeled>
                    <Labeled label={t("Etiqueta", "Label")}>
                      <input type="text" value={o.label} onChange={(e) => mutate((x) => void (x.options![oi].label = e.target.value))} />
                    </Labeled>
                    <label className="oe-check">
                      <input
                        type="checkbox"
                        checked={o.available !== false}
                        onChange={(e) =>
                          mutate((x) => {
                            if (e.target.checked) delete x.options![oi].available;
                            else x.options![oi].available = false;
                          })
                        }
                      />
                      {t("Disponible", "Available")}
                    </label>
                    <button
                      type="button"
                      className="oe-icon danger"
                      aria-label={t("Quitar opción", "Remove option")}
                      disabled={(f.options ?? []).length <= 1}
                      onClick={() =>
                        update((s) => {
                          const x = s.fields.find((y) => y.uid === f.uid)!;
                          const old = x.options![oi].value;
                          x.options!.splice(oi, 1);
                          x.default = (x.default ?? []).filter((d) => d !== old);
                          s.picked[x.key] = (s.picked[x.key] ?? []).filter((d) => d !== old);
                          for (const r of s.overrides) if (r.when[x.key] === old) delete r.when[x.key];
                        })
                      }
                    >
                      ✕
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  className="oe-btn"
                  onClick={() =>
                    mutate((x) => {
                      let n = (x.options?.length ?? 0) + 1;
                      while (x.options?.some((o) => o.value === `op${n}`)) n++;
                      (x.options ??= []).push({ value: `op${n}`, label: `${t("Opción", "Option")} ${n}` });
                    })
                  }
                >
                  + {t("Agregar opción", "Add option")}
                </button>
              </fieldset>
            </div>
          </details>
        )}
      </div>
    </li>
  );
}

/** Input de clave: valida al confirmar (blur o Enter) y vuelve al valor anterior si es inválida. */
function KeyInput({ value, onCommit, t, taken = [] }: { value: string; onCommit: (v: string) => void; t: T; taken?: string[] }) {
  const [draft, setDraft] = useState(value);
  const [err, setErr] = useState("");
  useEffect(() => setDraft(value), [value]);
  const commit = () => {
    const v = draft.trim();
    if (v === value) return setErr("");
    if (!KEY_RE.test(v)) {
      setErr(t("Usa letras ASCII, dígitos y guiones, sin espacios ni tildes.", "Use ASCII letters, digits and hyphens, with no spaces or accents."));
      return setDraft(value);
    }
    if (taken.includes(v)) {
      setErr(t(`Ya existe «${v}».`, `"${v}" already exists.`));
      return setDraft(value);
    }
    setErr("");
    onCommit(v);
  };
  return (
    <>
      <input
        type="text"
        className="oe-mono"
        value={draft}
        autoCapitalize="none"
        spellCheck={false}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
      />
      {err && (
        <span className="oe-err" role="alert">
          {err}
        </span>
      )}
    </>
  );
}

function Labeled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="oe-field">
      <span>{label}</span>
      {children}
    </label>
  );
}

// ---------------------------------------------------------------- selector de dimensiones

function DimensionPicker({ state, update, t }: Ctx) {
  const [open, setOpen] = useState(false);
  const [extra, setExtra] = useState<Record<string, string>>({});
  const [saveExtra, setSaveExtra] = useState<Record<string, boolean>>({});
  const [err, setErr] = useState<{ k: string; m: string } | null>(null);
  const ds = dims(state);
  if (!ds.length) return null;
  const allDefault = ds.every((d) => !(state.picked[d.key] ?? []).length);
  const when = currentWhen(state);
  const labelOf = (d: Field, v: string) => d.options?.find((o) => o.value === v)?.label ?? v;
  const toggle = (d: Field, v: string) =>
    update((s) => {
      const cur = s.picked[d.key] ?? [];
      if (cur.includes(v)) s.picked[d.key] = cur.filter((x) => x !== v);
      else if ((d.max ?? 1) === 1) s.picked[d.key] = [v];
      else if (cur.length < (d.max ?? 1)) s.picked[d.key] = [...cur, v];
    });
  return (
    <div className={`oe-picker${open ? " open" : ""}`}>
      <button type="button" className="oe-picker-bar" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="oe-kvs">
          {allDefault ? (
            <b>default</b>
          ) : (
            ds.map((d) => {
              const cur = state.picked[d.key] ?? [];
              return (
                <span className="oe-kv" key={d.uid}>
                  <b>{d.label}:</b> {cur.length ? cur.map((v) => labelOf(d, v)).join(", ") : <i>default</i>}
                </span>
              );
            })
          )}
        </span>
        <span aria-hidden="true">{open ? "▲" : "▼"}</span>
      </button>
      {open && (
        <div className="oe-picker-body">
          {ds.map((d) => {
            const cur = state.picked[d.key] ?? [];
            const full = (d.max ?? 1) > 1 && cur.length >= (d.max ?? 1);
            return (
              <div className="oe-dim-row" key={d.uid} role="group" aria-label={d.label}>
                <span className="oe-dim-l">
                  {d.label} <small>{d.min}–{d.max}</small> <span className="oe-type">{t(...TYPE_LABEL[d.editorType])}</span>
                </span>
                <div className="oe-chips">
                  {(d.options ?? []).map((o) => {
                    const on = cur.includes(o.value);
                    return (
                      <button
                        key={o.value}
                        type="button"
                        className="oe-chip"
                        aria-pressed={on}
                        disabled={o.available === false}
                        aria-disabled={!on && full ? true : undefined}
                        onClick={() => toggle(d, o.value)}
                      >
                        {o.label}
                      </button>
                    );
                  })}
                  {cur
                    .filter((v) => !(d.options ?? []).some((o) => o.value === v))
                    .map((v) => (
                      <button key={v} type="button" className="oe-chip extra" aria-pressed="true" title={t("Valor extra, fuera de las opciones", "Extra value, not among the options")} onClick={() => toggle(d, v)}>
                        {v} <small>extra</small>
                      </button>
                    ))}
                </div>
                <form
                  className="oe-add"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const v = (extra[d.key] ?? "").trim();
                    if (!KEY_RE.test(v)) return setErr({ k: d.key, m: t("Usa letras ASCII, dígitos y guiones.", "Use ASCII letters, digits and hyphens.") });
                    if (cur.includes(v)) return setErr({ k: d.key, m: t("Ese valor ya está elegido.", "That value is already picked.") });
                    setErr(null);
                    setExtra({ ...extra, [d.key]: "" });
                    update((s) => {
                      const c = s.picked[d.key] ?? [];
                      s.picked[d.key] = (d.max ?? 1) === 1 ? [v] : [...c, v];
                      const x = s.fields.find((y) => y.uid === d.uid)!;
                      if (saveExtra[d.key] && !x.options!.some((o) => o.value === v)) x.options!.push({ value: v, label: v });
                    });
                  }}
                >
                  <input
                    type="text"
                    placeholder={t("Valor extra", "Extra value")}
                    aria-label={t(`Valor extra para ${d.label}`, `Extra value for ${d.label}`)}
                    autoCapitalize="none"
                    value={extra[d.key] ?? ""}
                    disabled={full}
                    onChange={(e) => setExtra({ ...extra, [d.key]: e.target.value })}
                  />
                  <label className="oe-check">
                    <input type="checkbox" checked={!!saveExtra[d.key]} onChange={(e) => setSaveExtra({ ...saveExtra, [d.key]: e.target.checked })} />
                    {t("guardar en el behavior", "save in the behavior")}
                  </label>
                  <button type="submit" className="oe-btn" disabled={full}>
                    {t("Agregar", "Add")}
                  </button>
                </form>
                {err?.k === d.key && (
                  <span className="oe-err" role="alert">
                    {err.m}
                  </span>
                )}
              </div>
            );
          })}
          <div className="oe-when">
            <span className="oe-mono">{Object.keys(when).length ? `when: ${JSON.stringify(when)}` : t("modo default · defaults", "default mode · defaults")}</span>
            {!allDefault && (
              <button type="button" className="oe-btn" onClick={() => update((s) => void Object.keys(s.picked).forEach((k) => (s.picked[k] = [])))}>
                {t("Volver a default", "Back to default")}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- pestaña 2: entrada

function EntryTab(c: Ctx) {
  const { state, t } = c;
  const def = !Object.keys(currentWhen(state)).length;
  const { result, error } = compute(state);
  const discarded = (result?.trace ?? []).flatMap((x) => (x.step === "selection" ? x.discarded.map((d) => `${x.dimension}=${d.value}`) : []));
  return (
    <div className="oe-stack">
      <DimensionPicker {...c} />
      {def && (
        <div className="oe-notice" role="status">
          {t(
            "Modo default: no hay opciones elegidas, así que editas los valores por defecto de la entrada (defaults). Elige una opción para editar un override.",
            "Default mode: no option is picked, so you edit the entry's default values (defaults). Pick an option to edit an override.",
          )}
        </div>
      )}
      {discarded.length > 0 && (
        <div className="oe-notice warn" role="status">
          {t(
            `override.js descarta los valores que no están en options: ${discarded.join(", ")}. Agrégalos al behavior para que apliquen.`,
            `override.js discards values that are not in options: ${discarded.join(", ")}. Add them to the behavior so they apply.`,
          )}
        </div>
      )}
      {error && <div className="oe-notice bad">{error}</div>}
      {props(state).length === 0 && <p className="oe-muted">{t("No hay propiedades. Agrégalas en la pestaña Behavior.", "There are no properties. Add them in the Behavior tab.")}</p>}
      <div className="oe-rows">
        {props(state).map((p) => (
          <PropertyRow key={p.uid} p={p} def={def} result={result} {...c} />
        ))}
      </div>
    </div>
  );
}

function PropertyRow({ p, def, result, state, update, t, lang }: Ctx & { p: Field; def: boolean; result: ReturnType<typeof compute>["result"] }) {
  const [plain, setPlain] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const when = currentWhen(state);
  const rule = def ? undefined : findRule(state, when);
  const has = def || (!!rule && p.key in rule.values);
  const value = def ? p.defaultValue : rule?.values[p.key];
  const set = (v: unknown) =>
    update((s) => {
      if (def) {
        s.fields.find((x) => x.uid === p.uid)!.defaultValue = v;
        return;
      }
      let r = findRule(s, when);
      if (!r) s.overrides.push((r = { when: { ...when }, values: {} }));
      r.values[p.key] = v;
    });
  const clear = () =>
    update((s) => {
      const r = findRule(s, when);
      if (r) delete r.values[p.key];
    });
  const steps = (result?.trace ?? []).filter((x) => "key" in x && x.key === p.key) as { step: string; operand: unknown }[];
  const sym: Record<string, string> = { sum: "+", subtract: "−", multiply: "×", divide: "÷" };
  const shown = has ? value : p.defaultValue;
  const hint = short(p.defaultValue, t);

  let input: ReactNode;
  const common = { id: `oe-in-${p.uid}`, className: `oe-in${has ? "" : " dim"}` };
  if (plain) {
    input = (
      <textarea
        {...common}
        className={`${common.className} oe-mono`}
        rows={2}
        placeholder={fmt(p.defaultValue)}
        value={draft ?? (has ? fmt(value) : "")}
        onChange={(e) => {
          setDraft(e.target.value);
          if (!e.target.value.trim() && !def) return clear();
          try {
            set(JSON.parse(e.target.value));
          } catch {
            /* se guarda cuando el JSON sea válido */
          }
        }}
        onBlur={() => setDraft(null)}
      />
    );
  } else
    switch (p.editorType) {
      case "boolean":
        input = <input type="checkbox" {...common} checked={!!shown} onChange={(e) => set(e.target.checked)} />;
        break;
      case "number":
        input = (
          <input
            type="number"
            step="any"
            {...common}
            placeholder={hint}
            value={has && typeof value === "number" ? value : ""}
            onChange={(e) => (e.target.value === "" ? (def ? set(0) : clear()) : set(Number(e.target.value)))}
          />
        );
        break;
      case "date":
        input = <input type="date" {...common} value={typeof shown === "string" ? shown : ""} onChange={(e) => set(e.target.value)} />;
        break;
      case "color":
        input = <input type="color" {...common} value={typeof shown === "string" && /^#[0-9a-f]{6}$/i.test(shown) ? shown : "#000000"} onChange={(e) => set(e.target.value)} />;
        break;
      case "textarea":
        input = <textarea {...common} rows={3} placeholder={hint} value={has ? String(value ?? "") : ""} onChange={(e) => set(e.target.value)} />;
        break;
      case "json":
        input = (
          <textarea
            {...common}
            className={`${common.className} oe-mono`}
            rows={3}
            placeholder={fmt(p.defaultValue)}
            value={draft ?? (has ? JSON.stringify(value, null, 2) : "")}
            onChange={(e) => {
              setDraft(e.target.value);
              try {
                set(JSON.parse(e.target.value));
              } catch {
                /* se guarda cuando el JSON sea válido */
              }
            }}
            onBlur={() => setDraft(null)}
          />
        );
        break;
      default:
        input = (
          <input
            type={p.editorType === "url" ? "url" : "text"}
            {...common}
            placeholder={hint}
            value={has ? (typeof value === "string" && value.startsWith("data:") ? short(value, t) : String(value ?? "")) : ""}
            readOnly={has && typeof value === "string" && value.startsWith("data:")}
            onChange={(e) => set(e.target.value)}
          />
        );
    }

  return (
    <div className={`oe-row${has && !def ? " has" : ""}`}>
      <div className="oe-row-top">
        <span className="oe-row-label">
          <label htmlFor={`oe-in-${p.uid}`}>{p.label || p.key}</label>
          <span className="oe-type">{t(...TYPE_LABEL[p.editorType])}</span>
        </span>
        <span className={`oe-badge${has ? " on" : ""}`}>{def ? "default" : has ? "override" : t("hereda", "inherits")}</span>
      </div>
      <div className="oe-row-ctl">
        {input}
        <div className="oe-row-btns">
          <button type="button" className="oe-btn" aria-pressed={plain} onClick={() => (setPlain(!plain), setDraft(null))}>
            {plain ? t("Editar tipado", "Typed edit") : t("Editar en plano", "Plain edit")}
          </button>
          {!def &&
            (has ? (
              <button type="button" className="oe-btn danger" onClick={clear}>
                {t("Quitar override", "Remove override")}
              </button>
            ) : (
              <button type="button" className="oe-btn primary" onClick={() => set(structuredClone(p.defaultValue ?? ""))}>
                {t("Sobrescribir", "Override")}
              </button>
            ))}
        </div>
      </div>
      <div className="oe-row-sub">
        {!has && (
          <span>
            {t("hereda", "inherits")}: <b>{hint}</b>
            {p.editorType === "color" && typeof p.defaultValue === "string" && <i className="oe-sw" style={{ background: p.defaultValue }} />}
            {typeof p.defaultValue === "string" && p.defaultValue.startsWith("data:image/") && <img className="oe-thumb" src={p.defaultValue} alt="" />}
          </span>
        )}
        {steps.length > 0 && result && (
          <span>
            {t("resultado", "result")}: <b>{short(result.values[p.key], t)}</b>{" "}
            {steps.some((x) => sym[x.step]) && (
              <span className="oe-mono oe-muted">
                ({fmt(p.defaultValue)} {steps.map((x) => (sym[x.step] ? `${sym[x.step]} ${fmt(x.operand)}` : `→ ${fmt(x.operand)}`)).join(" ")})
              </span>
            )}
          </span>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- pestaña 3: output

function OutputTab(c: Ctx) {
  const { state, t, lang } = c;
  const { result, error } = compute(state);
  const values = result?.values ?? {};
  const changed = props(state).filter((p) => (result?.trace ?? []).some((x) => "key" in x && x.key === p.key));
  const chips = dims(state).flatMap((d) => (state.picked[d.key] ?? []).map((v) => d.options?.find((o) => o.value === v)?.label ?? v));
  return (
    <div className="oe-stack">
      <DimensionPicker {...c} />
      <p className="oe-muted">
        {t("Valores finales de la entrada para la selección de arriba, calculados con override.js.", "Final values of the entry for the selection above, computed with override.js.")}{" "}
        {changed.length ? (
          <>
            {t("Cambian respecto del default:", "Changed from default:")} {changed.map((p) => p.key).join(", ")}.
          </>
        ) : (
          t("Sin cambios respecto del default.", "No changes from default.")
        )}
      </p>
      {error ? <div className="oe-notice bad">{error}</div> : <JsonBlock title="Output JSON" json={values} {...c} />}
      {result && <JsonPreview values={values} chips={chips} dimensionKeys={dims(state).map((d) => d.key)} lang={lang} />}
    </div>
  );
}

// ---------------------------------------------------------------- pestaña 4: variaciones

const LIMIT = 500, SCAN = 20000;

function VariationsTab(c: Ctx) {
  const { state, update, t, locale, goTo } = c;
  const [filters, setFilters] = useState<Record<string, string[]>>({});
  const [onlyChanged, setOnlyChanged] = useState(false);
  const ds = dims(state), ps = props(state);
  const total = variationCount(state);
  const rows = useMemo(() => {
    const all = variations(state, SCAN).map((sel, idx) => ({ sel, idx }));
    const filtered = all.filter((r) =>
      ds.every((d) => {
        const f = filters[d.key] ?? [];
        if (!f.length) return true;
        const v = r.sel[d.key];
        return f.some((x) => (x === "__default" ? !v.length : v.includes(x)));
      }),
    );
    return filtered.map((r) => ({ ...r, res: compute(state, r.sel).result }));
  }, [state, filters]);
  const visible = rows.filter((r) => !onlyChanged || (r.res?.trace ?? []).some((x) => "key" in x)).slice(0, LIMIT);
  const nf = Object.values(filters).filter((f) => f.length).length;
  if (!ds.length) return <p className="oe-muted">{t("No hay dimensiones definidas. Activa «Es una dimensión» en algún campo de la pestaña Behavior.", 'There are no dimensions. Turn on "Is a dimension" on a field in the Behavior tab.')}</p>;
  const cell = (p: Field, v: unknown) => (p.editorType === "boolean" ? (v ? t("sí", "yes") : t("no", "no")) : short(v, t));
  return (
    <div className="oe-stack">
      <p className="oe-muted">
        {t(
          "Todas las combinaciones válidas de las dimensiones (respetando min y max) y el valor resultante de cada propiedad. Las columnas verdes son dimensiones; las celdas en ámbar cambian respecto del default.",
          "Every valid combination of the dimensions (respecting min and max) and the resulting value of each property. Green columns are dimensions; amber cells change from the default.",
        )}
      </p>
      <div className="oe-filters" role="group" aria-label={t("Filtrar por dimensión", "Filter by dimension")}>
        {ds.map((d) => {
          const f = filters[d.key] ?? [];
          const opts = [...(dimensionChoices(state, d).some((x) => !x.length) ? [{ value: "__default", label: "default", extra: false }] : []), ...dimensionValues(state, d)];
          return (
            <div className={`oe-filter${f.length ? " on" : ""}`} key={d.uid}>
              <span>
                {d.label}
                {f.length ? ` · ${f.length}` : ""}
              </span>
              <div className="oe-chips">
                {opts.map((o) => (
                  <button
                    key={o.value}
                    type="button"
                    className="oe-chip small"
                    aria-pressed={f.includes(o.value)}
                    onClick={() => setFilters({ ...filters, [d.key]: f.includes(o.value) ? f.filter((x) => x !== o.value) : [...f, o.value] })}
                  >
                    {o.value === "__default" ? <i>default</i> : o.label}
                    {o.extra && <small> extra</small>}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
        {nf > 0 && (
          <button type="button" className="oe-btn" onClick={() => setFilters({})}>
            {t("Quitar filtros", "Clear filters")}
          </button>
        )}
      </div>
      <div className="oe-meta">
        <span>
          {nf ? (
            <>
              <b>{rows.length.toLocaleString(locale)}</b> {t("de", "of")} {total.toLocaleString(locale)} {t("variaciones", "variations")}
            </>
          ) : (
            <>
              <b>{total.toLocaleString(locale)}</b> {t("variaciones", "variations")}
            </>
          )}
          {total > SCAN ? t(` · se revisan las primeras ${SCAN}`, ` · only the first ${SCAN} are checked`) : ""}
          {rows.length > LIMIT ? t(` · se muestran ${LIMIT}`, ` · showing ${LIMIT}`) : ""}
        </span>
        <label className="oe-check">
          <input type="checkbox" checked={onlyChanged} onChange={(e) => setOnlyChanged(e.target.checked)} /> {t("solo filas con cambios", "only rows with changes")}
        </label>
      </div>
      <div className="oe-table-wrap">
        <table className="oe-table">
          <thead>
            <tr>
              <th className="oe-n">#</th>
              {ds.map((d, i) => (
                <th key={d.uid} className={`dim${i === ds.length - 1 ? " last" : ""}`} scope="col">
                  <span className="oe-dtag">{t("dimensión", "dimension")}</span>
                  {d.label}
                </th>
              ))}
              {ps.map((p) => (
                <th key={p.uid} scope="col">
                  {p.label || p.key}
                </th>
              ))}
              <th>
                <span className="oe-sr">{t("Acción", "Action")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {visible.map(({ sel, idx, res }) => (
              <tr key={idx}>
                <td className="oe-n">{idx + 1}</td>
                {ds.map((d, i) => {
                  const v = sel[d.key];
                  return (
                    <td key={d.uid} className={`dim${i === ds.length - 1 ? " last" : ""}`}>
                      {v.length ? v.map((x) => d.options?.find((o) => o.value === x)?.label ?? x).join(", ") : <i>default</i>}
                    </td>
                  );
                })}
                {ps.map((p) => {
                  const ch = (res?.trace ?? []).filter((x) => "key" in x && x.key === p.key);
                  const v = res?.values[p.key];
                  return (
                    <td key={p.uid} className={`${ch.length ? "ch" : ""}${p.editorType === "number" ? " num" : ""}`}>
                      {p.editorType === "color" && typeof v === "string" && <i className="oe-sw" style={{ background: v }} />}
                      {cell(p, v)}
                    </td>
                  );
                })}
                <td>
                  <button
                    type="button"
                    className="oe-btn small"
                    onClick={() => {
                      update((s) => void (s.picked = structuredClone(sel)));
                      goTo("entry");
                    }}
                  >
                    {t("Editar", "Edit")}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- pestaña 5: JSON

function JsonTab(c: Ctx) {
  const { state, t } = c;
  const issues = validate(state, t);
  const errors = issues.filter((i) => i.level === "error"), warnings = issues.filter((i) => i.level === "warning");
  return (
    <div className="oe-stack">
      <div className="oe-validation">
        {!issues.length && <p className="oe-ok">{t("Sin problemas", "No problems")}</p>}
        {errors.length > 0 && (
          <div className="oe-errors">
            <h3>
              {t("Errores", "Errors")} ({errors.length})
            </h3>
            <ul>{errors.map((i, n) => <li key={n}>{i.message}</li>)}</ul>
          </div>
        )}
        {warnings.length > 0 && (
          <div className="oe-warnings">
            <h3>
              {t("Advertencias", "Warnings")} ({warnings.length})
            </h3>
            <ul>{warnings.map((i, n) => <li key={n}>{i.message}</li>)}</ul>
          </div>
        )}
      </div>
      <div className="oe-json-grid">
        <JsonBlock title="Entry JSON" json={toEntity(state)} {...c} />
        <JsonBlock title="Behavior JSON" json={toBehavior(state)} {...c} />
      </div>
    </div>
  );
}

function JsonBlock({ title, json, t, locale }: Ctx & { title: string; json: unknown }) {
  const [msg, setMsg] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const text = JSON.stringify(json, null, 2);
  const lines = text.split("\n").length;
  const copy = async () => {
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      ok = false;
    }
    setMsg(ok ? t("Copiado", "Copied") : t("No se pudo copiar", "Could not copy"));
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setMsg(""), 2000);
  };
  return (
    <div className="oe-json">
      <div className="oe-json-head">
        <h3>{title}</h3>
        <span className="oe-muted oe-small">
          {lines} {t("líneas", "lines")} · {byteSize(text, locale)}
        </span>
        <button type="button" className="oe-btn" onClick={copy}>
          {t("Copiar", "Copy")}
        </button>
      </div>
      <pre tabIndex={0} aria-label={title}>
        <code dangerouslySetInnerHTML={{ __html: highlightJson(text) }} />
      </pre>
      <span className="oe-msg" role="status" aria-live="polite">
        {msg}
      </span>
    </div>
  );
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);
function highlightJson(text: string) {
  return escapeHtml(text).replace(
    /(&quot;(?:[^&]|&(?!quot;))*?&quot;)(\s*:)?|\b(true|false)\b|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|(null)/g,
    (_m, s, colon, b, n, nl) =>
      s ? (colon ? `<span class="j-k">${s}</span>${colon}` : `<span class="j-s">${s}</span>`) : b ? `<span class="j-b">${b}</span>` : n ? `<span class="j-n">${n}</span>` : `<span class="j-p">${nl}</span>`,
  );
}

// Compatibilidad con selecciones guardadas fuera del editor.
export type { Selection };
