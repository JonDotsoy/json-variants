// Vista previa inferida de un JSON de valores resueltos (el `values` de json-variants).
// Busca las claves por nombre: portada, título, descripción, precio, color, calorías, disponibilidad y botón.
// Si no encuentra ni portada ni título, no muestra nada.
import { useState } from "react";

export type PreviewKind = "food" | "apparel" | "page" | "product";

export interface JsonPreviewProps {
  values: Record<string, unknown>;
  /** `values.stock` llegó a cero (lo calcula json-variants). */
  soldOut?: boolean;
  /** Dimensiones que se eligen en la misma tarjeta. Sus claves ayudan a deducir el tipo (talla → ropa). */
  choices?: Choice[];
  onChoose?: (key: string, value: string) => void;
  /** `compact`: resumen de la variación elegida, sin controles. `full`: ficha donde se elige. */
  format?: PreviewFormat;
  /** Sin esta función no se ofrece cambiar de formato. */
  onFormat?: (format: PreviewFormat) => void;
  lang?: "es" | "en";
  currency?: string;
}

export type PreviewFormat = "compact" | "full";

export interface Choice {
  key: string;
  label: string;
  /** Se elige una sola opción. */
  single: boolean;
  /** Se puede dejar sin elegir. */
  optional: boolean;
  options: {
    value: string;
    label: string;
    selected: boolean;
    /** No se puede elegir: la opción está apagada o ya no queda cupo. */
    disabled: boolean;
    /** Se puede elegir para verla, pero con el resto de la selección no está disponible. */
    unavailable: boolean;
    /** Color y portada de la entrada con esta opción. */
    color?: unknown;
    cover?: unknown;
  }[];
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
  priceFactor: ["factor_precio", "price_factor"],
  priceExtras: ["precio_extras", "extras_price", "extra_price"],
  tax: ["iva", "vat", "tasa_iva", "iva_rate", "vat_rate", "tax_rate"],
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

const isColor = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);
const isImage = (v: unknown): v is string => typeof v === "string" && /^(https?:|data:|\/|\.)/.test(v);
const isHex = (p: Picked | null) => isColor(p?.value);

/** Tasa del impuesto: `0.19` y `19` son 19 %. Otro valor (un texto, un monto) no se interpreta. */
function taxRate(p: Picked | null): number | null {
  const v = p?.value;
  if (typeof v !== "number" || !(v >= 0 && v < 100)) return null;
  return v < 1 ? v : v / 100;
}

/**
 * Precio que ve quien compra. El impuesto va aparte del precio, así que se suma; si el precio es una base,
 * antes se aplican su factor y sus extras: (base × factor + extras) × (1 + IVA).
 */
function inferPrice(values: Record<string, unknown>) {
  const price = pick(values, KEYS.price);
  if (!price || typeof price.value !== "number") return { price, factor: null, extras: null, tax: null, net: null, rate: null, total: null };
  const base = /base/i.test(price.key);
  const factor = base ? pick(values, KEYS.priceFactor) : null;
  const extras = base ? pick(values, KEYS.priceExtras) : null;
  const tax = pick(values, KEYS.tax);
  const rate = taxRate(tax);
  const sum = [extras?.value].flat().reduce<number>((a, x) => a + (typeof x === "number" ? x : 0), 0);
  const net = price.value * (typeof factor?.value === "number" ? factor.value : 1) + sum;
  return { price, factor, extras, tax: rate === null ? null : tax, net, rate, total: net * (1 + (rate ?? 0)) };
}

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
    ...inferPrice(values),
    accent: pick(values, KEYS.accent),
    background: pick(values, KEYS.background),
    calories,
    cta,
    // Solo un booleano dice si se puede pedir; otro valor (una fecha, un texto) no se interpreta.
    available: typeof available?.value === "boolean" ? available : null,
  };
}

const TEXT = {
  es: { preview: "Vista previa", food: "comida", apparel: "ropa", page: "página", product: "producto", add: "Agregar", cart: "Añadir al carro", noCover: "sin portada", inferred: "Inferida por nombre de clave", cover: "portada", title: "título", description: "descripción", price: "precio", tax: "IVA", taxIncluded: "IVA incluido", net: "neto", available: "Disponible", unavailable: "No disponible", soldOut: "Agotado", choose: "elige una opción", optional: "opcional", format: "Formato de la tarjeta", compact: "Compacta", full: "Completa", notWith: "no disponible con esta selección", availability: "disponibilidad" },
  en: { preview: "Preview", food: "food", apparel: "apparel", page: "page", product: "product", add: "Add", cart: "Add to cart", noCover: "no cover", inferred: "Inferred from key names", cover: "cover", title: "title", description: "description", price: "price", tax: "VAT", taxIncluded: "VAT included", net: "net", available: "Available", unavailable: "Unavailable", soldOut: "Sold out", choose: "choose an option", optional: "optional", format: "Card format", compact: "Compact", full: "Full", notWith: "unavailable with this selection", availability: "availability" },
};

/** Una dimensión como en una tienda: botones con el nombre y, si la opción cambia el color o la portada, su muestra. */
function ChoiceRow({ choice, tx, onChoose }: { choice: Choice; tx: (typeof TEXT)["es"]; onChoose: (value: string) => void }) {
  const [broken, setBroken] = useState<string[]>([]);
  const { options, single, optional, label } = choice;
  const picked = options.filter((o) => o.selected);
  // La muestra solo sirve si distingue las opciones entre sí.
  const differs = (values: unknown[]) => single && new Set(values).size > 1;
  const covers = differs(options.map((o) => o.cover)) && options.every((o) => isImage(o.cover) && !broken.includes(o.cover));
  const colors = !covers && differs(options.map((o) => o.color)) && options.every((o) => isColor(o.color));
  return (
    <div className="pv-choice" role="group" aria-label={label}>
      <p className="pv-choice-l">
        {label}: {picked.length ? <b>{picked.map((o) => o.label).join(", ")}</b> : <span>{optional ? tx.optional : tx.choose}</span>}
      </p>
      <div className="pv-opts">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            className={`pv-opt${o.unavailable ? " na" : ""}`}
            aria-pressed={o.selected}
            disabled={o.disabled}
            title={o.unavailable ? `${o.label}: ${tx.notWith}` : undefined}
            onClick={() => onChoose(o.value)}
          >
            {covers && <img src={o.cover as string} alt="" onError={() => setBroken((all) => [...all, o.cover as string])} />}
            {colors && <i className="pv-dot" style={{ background: o.color as string }} />}
            <span>{o.label}</span>
            {o.unavailable && <span className="oe-sr"> ({tx.notWith})</span>}
          </button>
        ))}
      </div>
    </div>
  );
}

export function JsonPreview({ values, soldOut = false, choices = [], onChoose, format = "full", onFormat, lang = "es", currency = "CLP" }: JsonPreviewProps) {
  const [broken, setBroken] = useState<string | null>(null);
  const p = inferPreview(values, choices.map((c) => c.key));
  if (!p) return null;
  const tx = TEXT[lang];
  const locale = lang === "en" ? "en-US" : "es-CL";
  const accent = isHex(p.accent) ? (p.accent!.value as string) : undefined;
  const bg = isHex(p.background) ? (p.background!.value as string) : accent;
  const coverUrl = isImage(p.cover?.value) ? p.cover.value : null;
  const showImage = coverUrl && broken !== coverUrl;
  const money = (n: number) => n.toLocaleString(locale, { style: "currency", currency, maximumFractionDigits: 0 });
  const priceText =
    p.total !== null
      ? money(p.total)
      : p.price
        ? String(p.price.value)
        : "";
  const initial = String(p.title?.value ?? tx[p.kind]).trim().charAt(0).toUpperCase() || "?";
  const action = p.cta ? String(p.cta.value) : p.kind === "food" ? tx.add : p.kind === "apparel" || (p.kind === "product" && p.price) ? tx.cart : "";
  const unavailable = soldOut || p.available?.value === false;
  const compact = format === "compact";
  const chips = choices.flatMap((c) => c.options.filter((o) => o.selected).map((o) => ({ id: `${c.key}:${o.value}`, label: o.label })));
  const sources = [
    p.cover && `${tx.cover} ← ${p.cover.key}`,
    p.title && `${tx.title} ← ${p.title.key}`,
    p.description && `${tx.description} ← ${p.description.key}`,
    p.price && `${tx.price} ← ${[p.price, p.factor, p.extras].flatMap((x) => (x ? [x.key] : [])).join(", ")}`,
    p.tax && `${tx.tax} ← ${p.tax.key}`,
    p.available && `${tx.availability} ← ${p.available.key}`,
  ].filter(Boolean);

  return (
    <section className={`pv pv-${p.kind}`} aria-label={tx.preview}>
      <div className="pv-h">
        {tx.preview} <span className="pv-kind">{tx[p.kind]}</span>
        {onFormat && (
          <div className="pv-format" role="group" aria-label={tx.format}>
            {(["compact", "full"] as const).map((f) => (
              <button key={f} type="button" aria-pressed={format === f} onClick={() => onFormat(f)}>
                {tx[f]}
              </button>
            ))}
          </div>
        )}
      </div>
      <article className={`pv-card${unavailable ? " off" : ""}${compact ? " compact" : choices.length ? " choose" : ""}`}>
        <div className="pv-cover">
          {showImage ? (
            <img src={coverUrl!} alt="" onError={() => setBroken(coverUrl)} />
          ) : (
            <div className="pv-ph" style={bg ? ({ "--pv-c": bg } as React.CSSProperties) : undefined}>
              <span>{initial}</span>
              <small>{p.cover ? String(p.cover.value).replace(/^https?:\/\//, "").slice(0, 40) : tx.noCover}</small>
            </div>
          )}
          {p.calories && !compact && <span className="pv-badge">{String(p.calories.value)} kcal</span>}
        </div>
        <div className="pv-body">
          {p.title && <h4 className="pv-title">{String(p.title.value)}</h4>}
          {p.description && !compact && <p className="pv-desc">{String(p.description.value)}</p>}
          {!compact &&
            choices.map((c) => <ChoiceRow key={c.key} choice={c} tx={tx} onChoose={(value) => onChoose?.(c.key, value)} />)}
          {compact && chips.length > 0 && (
            <div className="pv-chips">
              {chips.map((c) => (
                <span className="pv-chip" key={c.id}>
                  {c.label}
                </span>
              ))}
            </div>
          )}
          {(p.available || soldOut) && (
            <p className="pv-avail" role="status">
              {p.available?.value === false ? tx.unavailable : soldOut ? tx.soldOut : tx.available}
            </p>
          )}
          <div className="pv-foot">
            <div>
              {priceText && <span className="pv-price">{priceText}</span>}
              {p.rate !== null && (
                <small className="pv-tax">
                  {tx.taxIncluded} ({p.rate.toLocaleString(locale, { style: "percent", maximumFractionDigits: 2 })}) · {tx.net} {money(p.net!)}
                </small>
              )}
            </div>
            {action && !compact && (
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
