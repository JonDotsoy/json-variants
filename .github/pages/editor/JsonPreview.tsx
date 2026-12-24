// Vista previa inferida de un JSON de valores resueltos (el `values` de json-variants).
// Busca las claves por nombre: portada, título, descripción, precio, color, calorías, disponibilidad y botón.
// Si no encuentra ni portada ni título, no muestra nada.
import { useState } from "react";

export type PreviewKind = "food" | "apparel" | "page" | "product";

export interface JsonPreviewProps {
  values: Record<string, unknown>;
  /** Etiquetas de las opciones elegidas, para mostrarlas como chips. */
  chips?: string[];
  /** Claves de las dimensiones: ayudan a deducir el tipo (talla → ropa). */
  dimensionKeys?: string[];
  lang?: "es" | "en";
  currency?: string;
}

interface Picked {
  key: string;
  value: unknown;
}

const KEYS = {
  cover: ["image", "imagen", "cover", "portada", "foto", "photo", "thumbnail", "img"],
  title: ["title", "titulo", "título", "nombre", "name"],
  description: ["description", "descripcion", "descripción", "subtitle", "subtitulo", "summary", "resumen"],
  price: ["price", "precio", "planprice", "precioplan", "amount", "precio_base", "price_base", "base_price", "preciobase", "baseprice"],
  accent: ["accentcolor", "colorhex", "color", "tono", "accent"],
  background: ["backgroundcolor", "colorfondo", "background", "fondo"],
  calories: ["calories", "calorias", "calorías", "kcal", "calorias_base", "calories_base", "base_calories"],
  cta: ["cta", "button", "boton", "botón"],
  available: ["available", "disponible"],
};

function pick(values: Record<string, unknown>, names: string[]): Picked | null {
  const keys = Object.keys(values);
  for (const n of names) {
    const k = keys.find((x) => x.toLowerCase() === n);
    if (k !== undefined && values[k] !== undefined && values[k] !== null && values[k] !== "") return { key: k, value: values[k] };
  }
  return null;
}

const isHex = (p: Picked | null) => !!p && typeof p.value === "string" && /^#[0-9a-f]{6}$/i.test(p.value);

/** Deduce qué se puede mostrar. Devuelve null cuando no hay portada ni título. */
export function inferPreview(values: Record<string, unknown>, dimensionKeys: string[] = []) {
  const cover = pick(values, KEYS.cover);
  const title = pick(values, KEYS.title);
  if (!cover && !title) return null;
  const calories = pick(values, KEYS.calories);
  const cta = pick(values, KEYS.cta);
  const available = pick(values, KEYS.available);
  const apparel = dimensionKeys.some((k) => /talla|size|color/i.test(k));
  const food = !!calories || dimensionKeys.some((k) => /ingred|topping|extras|sin$/i.test(k));
  const kind: PreviewKind = calories ? "food" : apparel ? "apparel" : food ? "food" : cta ? "page" : "product";
  return {
    kind,
    cover,
    title,
    description: pick(values, KEYS.description),
    price: pick(values, KEYS.price),
    accent: pick(values, KEYS.accent),
    background: pick(values, KEYS.background),
    calories,
    cta,
    // Solo un booleano dice si se puede pedir; otro valor (una fecha, un texto) no se interpreta.
    available: typeof available?.value === "boolean" ? available : null,
  };
}

const TEXT = {
  es: { preview: "Vista previa", food: "comida", apparel: "ropa", page: "página", product: "producto", add: "Agregar", cart: "Añadir al carro", noCover: "sin portada", inferred: "Inferida por nombre de clave", cover: "portada", title: "título", description: "descripción", price: "precio", available: "Disponible", unavailable: "No disponible", availability: "disponibilidad" },
  en: { preview: "Preview", food: "food", apparel: "apparel", page: "page", product: "product", add: "Add", cart: "Add to cart", noCover: "no cover", inferred: "Inferred from key names", cover: "cover", title: "title", description: "description", price: "price", available: "Available", unavailable: "Unavailable", availability: "availability" },
};

export function JsonPreview({ values, chips = [], dimensionKeys = [], lang = "es", currency = "CLP" }: JsonPreviewProps) {
  const [broken, setBroken] = useState<string | null>(null);
  const p = inferPreview(values, dimensionKeys);
  if (!p) return null;
  const tx = TEXT[lang];
  const locale = lang === "en" ? "en-US" : "es-CL";
  const accent = isHex(p.accent) ? (p.accent!.value as string) : undefined;
  const bg = isHex(p.background) ? (p.background!.value as string) : accent;
  const coverUrl = p.cover && typeof p.cover.value === "string" && /^(https?:|data:|\/|\.)/.test(p.cover.value) ? p.cover.value : null;
  const showImage = coverUrl && broken !== coverUrl;
  const priceText =
    p.price && typeof p.price.value === "number"
      ? p.price.value.toLocaleString(locale, { style: "currency", currency, maximumFractionDigits: 0 })
      : p.price
        ? String(p.price.value)
        : "";
  const initial = String(p.title?.value ?? tx[p.kind]).trim().charAt(0).toUpperCase() || "?";
  const action = p.cta ? String(p.cta.value) : p.kind === "food" ? tx.add : p.kind === "apparel" ? tx.cart : "";
  const unavailable = p.available?.value === false;
  const sources = [
    p.cover && `${tx.cover} ← ${p.cover.key}`,
    p.title && `${tx.title} ← ${p.title.key}`,
    p.description && `${tx.description} ← ${p.description.key}`,
    p.price && `${tx.price} ← ${p.price.key}`,
    p.available && `${tx.availability} ← ${p.available.key}`,
  ].filter(Boolean);

  return (
    <section className={`pv pv-${p.kind}`} aria-label={tx.preview}>
      <div className="pv-h">
        {tx.preview} <span className="pv-kind">{tx[p.kind]}</span>
      </div>
      <article className={`pv-card${unavailable ? " off" : ""}`}>
        <div className="pv-cover">
          {showImage ? (
            <img src={coverUrl!} alt="" onError={() => setBroken(coverUrl)} />
          ) : (
            <div className="pv-ph" style={bg ? ({ "--pv-c": bg } as React.CSSProperties) : undefined}>
              <span>{initial}</span>
              <small>{p.cover ? String(p.cover.value).replace(/^https?:\/\//, "").slice(0, 40) : tx.noCover}</small>
            </div>
          )}
          {p.calories && <span className="pv-badge">{String(p.calories.value)} kcal</span>}
        </div>
        <div className="pv-body">
          {p.title && <h4 className="pv-title">{String(p.title.value)}</h4>}
          {p.description && <p className="pv-desc">{String(p.description.value)}</p>}
          {chips.length > 0 && (
            <div className="pv-chips">
              {chips.map((c) => (
                <span className="pv-chip" key={c}>
                  {c}
                </span>
              ))}
            </div>
          )}
          {p.available && <p className="pv-avail">{unavailable ? tx.unavailable : tx.available}</p>}
          <div className="pv-foot">
            {priceText ? <span className="pv-price">{priceText}</span> : <span />}
            {action && (
              <span className="pv-cta" aria-disabled={unavailable || undefined} style={accent && p.cta && !unavailable ? { background: accent } : undefined}>
                {action}
              </span>
            )}
          </div>
        </div>
      </article>
      <p className="pv-note">
        {tx.inferred}: {sources.join(" · ")}.
      </p>
    </section>
  );
}
