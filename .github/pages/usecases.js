// Demos visuales de los casos de uso. Cada demo define sus documentos JSON Variants
// y los resuelve en vivo con json-variants: todo lo que se ve sale de override().
import { override } from "./lib/json-variants.js";
import { t, locale } from "./i18n.js";

const h = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
const opt = (value, label, extra) => ({ value, label, ...extra });
const dim = (key, label, options, def, { max = 1, min = 1, type } = {}) =>
  ({ key, label, ...(type ? { type } : {}), min, max, default: def, options });
const clp = new Intl.NumberFormat(locale, { style: "currency", currency: "CLP", maximumFractionDigits: 0 });

// Un selector por dimensión, generado desde el documento de dimensiones.
// Las que no tienen `options` (como `precio_extras`) no se eligen: no generan selector.
// decorate(d, o, chip) permite agregar una muestra de color o marcar opciones agotadas.
function controls(dimensions, picked, onChange, decorate) {
  const root = h("div", "uc-controls");
  const refresh = () => root.querySelectorAll("input").forEach((i) => (i.checked = (picked[i.dataset.k] ?? []).includes(i.value)));
  for (const d of dimensions.dimensions.filter((d) => d.options)) {
    const group = h("fieldset", "uc-group");
    group.append(h("legend", null, d.label));
    for (const o of d.options.filter((o) => o.available !== false)) {
      const multi = d.max > 1;
      const chip = h("label", "uc-chip");
      const input = h("input");
      input.type = multi ? "checkbox" : "radio";
      input.name = `${dimensions.id}-${d.key}`;
      input.value = o.value;
      input.dataset.k = d.key;
      input.addEventListener("change", () => {
        const now = new Set(multi ? picked[d.key] ?? [] : []);
        if (input.checked) now.add(o.value);
        else now.delete(o.value);
        if (now.size > d.max) { input.checked = false; return; }
        picked[d.key] = [...now];
        onChange();
        refresh();
      });
      const span = h("span", null, o.label);
      chip.append(input, span);
      decorate?.(d, o, chip);
      group.append(chip);
    }
    root.append(group);
  }
  refresh();
  return root;
}

// Lista los overrides de la entidad y marca los que coinciden con la selección.
function matchPanel() {
  const root = h("div", "uc-matches");
  root.update = (entity, result) => {
    root.replaceChildren(h("p", "uc-matches-title", t("Overrides de la entidad", "Entity overrides")));
    entity.overrides.forEach((o) => {
      const hit = Object.entries(o.when).every(([k, v]) => (result.selection[k] ?? []).includes(v));
      const row = h("div", "uc-rule" + (hit ? " hit" : ""));
      row.append(h("span", "uc-rule-mark", hit ? "✓" : ""));
      const when = h("span", "uc-rule-when");
      for (const [k, v] of Object.entries(o.when)) when.append(h("code", null, `${k}: ${v}`));
      row.append(when, h("span", "uc-rule-arrow", "→"), h("span", "uc-rule-keys", Object.keys(o.values).join(", ")));
      root.append(row);
    });
  };
  return root;
}

function docs(entity, dimensions) {
  const det = h("details", "uc-docs");
  det.append(h("summary", null, t("Ver los documentos JSON Variants", "View the JSON Variants documents")));
  for (const [title, doc] of [[t("Entidad", "Entity"), entity], [t("Dimensiones", "Dimensions"), dimensions]]) {
    det.append(h("h4", null, title));
    const pre = h("pre");
    pre.append(h("code", null, JSON.stringify(doc, null, 2)));
    det.append(pre);
  }
  return det;
}

/* ---------- 1. Sitio web: región, idioma y tema ---------- */
function siteDemo(host) {
  const dimensions = {
    kind: "json-variants/dimensions", id: "sitio", label: t("Sitio web", "Website"),
    dimensions: [
      dim("idioma", t("Idioma", "Language"), [opt("es", "Español"), opt("en", "English"), opt("pt", "Português")], ["es"], { type: "locale" }),
      dim("region", t("Región", "Region"), [opt("cl", "🇨🇱 Chile"), opt("es", t("🇪🇸 España", "🇪🇸 Spain")), opt("us", t("🇺🇸 EE. UU.", "🇺🇸 USA"))], ["cl"]),
      dim("tema", t("Tema", "Theme"), [opt("claro", t("☀️ Claro", "☀️ Light")), opt("oscuro", t("🌙 Oscuro", "🌙 Dark"))], ["claro"]),
    ],
  };
  const entity = {
    kind: "json-variants/entity", id: "portada", dimensions: "sitio",
    defaults: {
      menu: ["Tienda", "Origen", "Contacto"],
      titulo: "Café de especialidad", bajada: "Tostado en Santiago, directo a tu casa.",
      producto: "Blend de la casa · 250 g", cta: "Agregar al carro",
      banner: "Despacho gratis sobre $40.000", precio: 9990, moneda: "CLP",
      fondo: "#fbf7f2", superficie: "#ffffff", texto: "#2a1d14", suave: "#7a6a5e", acento: "#b4532a",
    },
    overrides: [
      { when: { idioma: "en" }, values: { menu: ["Shop", "Origin", "Contact"], titulo: "Specialty coffee", bajada: "Roasted in Santiago, delivered to your door.", producto: "House blend · 250 g", cta: "Add to cart", banner: "Free shipping over $40,000" } },
      { when: { idioma: "pt" }, values: { menu: ["Loja", "Origem", "Contato"], titulo: "Café especial", bajada: "Torrado em Santiago, direto na sua casa.", producto: "Blend da casa · 250 g", cta: "Adicionar ao carrinho", banner: "Frete grátis acima de $40.000" } },
      { when: { region: "es" }, values: { precio: 11.5, moneda: "EUR", banner: "Envío gratis en la península" } },
      { when: { region: "us" }, values: { precio: 12.9, moneda: "USD", banner: "Free shipping over $50" } },
      { when: { region: "es", idioma: "en" }, values: { banner: "Free shipping on the peninsula" } },
      { when: { region: "us", idioma: "es" }, values: { banner: "Envío gratis sobre US$ 50 · Tienda en español" } },
      { when: { tema: "oscuro" }, values: { fondo: "#17120e", superficie: "#221a14", texto: "#f3ebe3", suave: "#b3a497", acento: "#e8935f" } },
    ],
  };
  const picked = { idioma: ["es"], region: ["cl"], tema: ["claro"] };

  const browser = h("div", "uc-browser");
  const bar = h("div", "uc-browser-bar");
  const url = h("span", "uc-browser-url");
  bar.append(h("i"), h("i"), h("i"), url);
  const page = h("div", "uc-site");
  const banner = h("div", "uc-site-banner");
  const nav = h("div", "uc-site-nav");
  const hero = h("div", "uc-site-hero");
  const text = h("div");
  const title = h("h4", "uc-site-title"), lead = h("p", "uc-site-lead");
  const card = h("div", "uc-site-card");
  const prod = h("span"), price = h("strong", "uc-site-price"), cta = h("span", "uc-site-cta");
  card.append(prod, price, cta);
  text.append(title, lead, card);
  const art = h("div", "uc-site-art");
  art.innerHTML = `<svg viewBox="0 0 120 120" aria-hidden="true"><path d="M40 22c-6 8 6 10 0 18M58 18c-6 8 6 10 0 18M76 22c-6 8 6 10 0 18" stroke="currentColor" stroke-width="4" fill="none" stroke-linecap="round" opacity=".5"/><path d="M22 50h76v20a32 32 0 0 1-32 32h-12a32 32 0 0 1-32-32z" fill="currentColor"/><path d="M98 56h6a12 12 0 0 1 0 24h-8" stroke="currentColor" stroke-width="7" fill="none"/><ellipse cx="60" cy="108" rx="44" ry="5" fill="currentColor" opacity=".25"/></svg>`;
  hero.append(text, art);
  page.append(banner, nav, hero);
  browser.append(bar, page);
  const matches = matchPanel();

  const render = () => {
    const r = override(entity, dimensions, picked);
    const v = r.values, s = r.selection;
    const locale = `${s.idioma[0]}-${s.region[0].toUpperCase()}`;
    let p = String(v.precio);
    try { p = new Intl.NumberFormat(locale, { style: "currency", currency: v.moneda }).format(v.precio); } catch {}
    url.textContent = `cafesur.com/${s.region[0]}/${s.idioma[0]}`;
    browser.style.cssText = `--bg:${v.fondo};--sf:${v.superficie};--tx:${v.texto};--mu:${v.suave};--ac:${v.acento}`;
    banner.textContent = v.banner;
    nav.replaceChildren(h("b", null, "☕ Café Sur"), ...v.menu.map((m) => h("span", null, m)));
    title.textContent = v.titulo;
    lead.textContent = v.bajada;
    prod.textContent = v.producto;
    price.textContent = p;
    cta.textContent = v.cta;
    matches.update(entity, r);
  };
  host.append(controls(dimensions, picked, render), browser, matches, docs(entity, dimensions));
  render();
}

/* ---------- 2. Galería de productos ---------- */
const SHAPES = {
  camisa: (c) => `<path d="M60 40 L92 24 Q120 44 148 24 L180 40 L206 86 L178 100 L170 82 L170 196 L70 196 L70 82 L62 100 L34 86 Z" fill="${c}" stroke="rgba(0,0,0,.22)" stroke-width="2"/><path d="M92 24 L120 60 L148 24" fill="none" stroke="rgba(0,0,0,.25)" stroke-width="2"/><path d="M120 60 V190" stroke="rgba(0,0,0,.15)" stroke-width="2"/><g fill="rgba(0,0,0,.3)"><circle cx="126" cy="80" r="2.5"/><circle cx="126" cy="105" r="2.5"/><circle cx="126" cy="130" r="2.5"/><circle cx="126" cy="155" r="2.5"/></g><rect x="138" y="76" width="20" height="18" rx="2" fill="none" stroke="rgba(0,0,0,.2)" stroke-width="2"/>`,
  zapato: (c) => `<path d="M28 150 L30 100 Q78 108 104 80 L126 98 Q162 104 196 128 Q216 140 216 160 L216 168 L28 168 Z" fill="${c}" stroke="rgba(0,0,0,.22)" stroke-width="2"/><path d="M104 80 L126 98 M98 92 L120 104 M92 100 L114 110" stroke="rgba(255,255,255,.55)" stroke-width="3" stroke-linecap="round"/><path d="M30 140 Q120 146 214 150" stroke="rgba(0,0,0,.18)" stroke-width="2" fill="none"/><rect x="26" y="166" width="192" height="14" rx="5" fill="#3a2e28"/>`,
  cama: (c) => `<rect x="22" y="56" width="196" height="50" rx="10" fill="${c}" stroke="rgba(0,0,0,.22)" stroke-width="2"/><rect x="22" y="100" width="196" height="58" rx="6" fill="${c}" stroke="rgba(0,0,0,.22)" stroke-width="2" filter="brightness(1.08)"/><path d="M22 120 H218" stroke="rgba(255,255,255,.5)" stroke-width="10"/><rect x="34" y="70" width="58" height="24" rx="10" fill="rgba(255,255,255,.75)"/><rect x="100" y="70" width="58" height="24" rx="10" fill="rgba(255,255,255,.75)"/><rect x="26" y="158" width="10" height="24" rx="2" fill="#5b4636"/><rect x="204" y="158" width="10" height="24" rx="2" fill="#5b4636"/>`,
};
// Cada vista de la galería encuadra la misma ilustración de otra forma.
const FRAMES = { Frente: "", Detalle: "translate(120 100) scale(2.1) translate(-135 -95)", Espalda: "translate(240 0) scale(-1 1)" };
const VIEW_LABEL = { Frente: t("Frente", "Front"), Detalle: t("Detalle", "Detail"), Espalda: t("Espalda", "Back") };
const shade = (hex, n) => "#" + [1, 3, 5].map((i) => Math.max(0, Math.min(255, parseInt(hex.slice(i, i + 2), 16) + n)).toString(16).padStart(2, "0")).join("");
const COLORS = {
  camisa: { blanco: [t("Blanco", "White"), "#f1f1ee"], celeste: [t("Celeste", "Light blue"), "#a9c8e8"], azul: [t("Azul marino", "Navy"), "#2c3e66"], rojo: [t("Burdeo", "Burgundy"), "#8e2a35"] },
  zapato: { negro: [t("Negro", "Black"), "#2a2a2e"], cafe: [t("Café", "Brown"), "#7a4b2a"], blanco: [t("Blanco", "White"), "#f1f1ee"] },
  cama: { gris: [t("Gris", "Gray"), "#9aa0a8"], beige: ["Beige", "#dcc8a6"], verde: [t("Verde salvia", "Sage green"), "#7fa28c"] },
};
// Un override por color: cambia el tono, el sku y la galería de imágenes.
const colorOverrides = (p, sku) =>
  Object.entries(COLORS[p]).map(([value, [, hex]]) => ({
    when: { color: value },
    values: { tono: hex, sku: `${sku}-${value.slice(0, 3).toUpperCase()}`, galeria: Object.keys(FRAMES).map((vista, i) => ({ vista, src: `${p}/${value}-${i + 1}.jpg`, tono: shade(hex, i ? -10 * i : 0) })) },
  }));
const colorDim = (p) => dim("color", "Color", Object.entries(COLORS[p]).map(([v, [l, hex]]) => opt(v, l, { hex })), [Object.keys(COLORS[p])[0]]);
const sizes = (list) => list.map((s) => opt(s, s));
const PRODUCTS = {
  camisa: {
    label: t("👔 Camisa", "👔 Shirt"),
    dimensions: { kind: "json-variants/dimensions", id: "ropa", label: t("Ropa", "Clothing"), dimensions: [colorDim("camisa"), dim("talla", t("Talla", "Size"), sizes(["S", "M", "L", "XL"]), ["M"])] },
    entity: { kind: "json-variants/entity", id: "camisa-oxford", dimensions: "ropa",
      defaults: { forma: "camisa", titulo: t("Camisa oxford", "Oxford shirt"), precio: 24990, stock: 14, escala: 1, medidas: t("Pecho 102 cm · Largo 74 cm", "Chest 102 cm · Length 74 cm"), material: t("100% algodón", "100% cotton") },
      overrides: [...colorOverrides("camisa", "CAM-OXF"),
        { when: { talla: "S" }, values: { escala: 0.88, medidas: t("Pecho 96 cm · Largo 71 cm", "Chest 96 cm · Length 71 cm") } },
        { when: { talla: "L" }, values: { escala: 1.06, medidas: t("Pecho 108 cm · Largo 76 cm", "Chest 108 cm · Length 76 cm") } },
        { when: { talla: "XL" }, values: { precio: 26990, stock: 3, escala: 1.12, medidas: t("Pecho 114 cm · Largo 78 cm", "Chest 114 cm · Length 78 cm") } },
        { when: { color: "azul", talla: "S" }, values: { stock: 0 } },
        { when: { color: "rojo", talla: "XL" }, values: { stock: 0 } }] },
  },
  zapato: {
    label: t("👞 Zapato", "👞 Shoe"),
    dimensions: { kind: "json-variants/dimensions", id: "calzado", label: t("Calzado", "Footwear"), dimensions: [colorDim("zapato"), dim("talla", t("Talla", "Size"), sizes(["38", "40", "42", "44"]), ["40"])] },
    entity: { kind: "json-variants/entity", id: "zapato-cuero", dimensions: "calzado",
      defaults: { forma: "zapato", titulo: t("Zapato de cuero", "Leather shoe"), precio: 49990, stock: 8, escala: 1, medidas: t("Plantilla 26 cm", "Insole 26 cm"), material: t("Cuero vacuno, suela de goma", "Cowhide leather, rubber sole") },
      overrides: [...colorOverrides("zapato", "ZAP-CUE"),
        { when: { talla: "38" }, values: { escala: 0.9, medidas: t("Plantilla 24,5 cm", "Insole 24.5 cm") } },
        { when: { talla: "42" }, values: { escala: 1.05, medidas: t("Plantilla 27,5 cm", "Insole 27.5 cm") } },
        { when: { talla: "44" }, values: { escala: 1.1, stock: 2, medidas: t("Plantilla 29 cm", "Insole 29 cm") } },
        { when: { color: "cafe" }, values: { precio: 52990, material: t("Cuero engrasado, suela de goma", "Oiled leather, rubber sole") } },
        { when: { color: "blanco", talla: "42" }, values: { stock: 0 } }] },
  },
  cama: {
    label: t("🛏️ Cama", "🛏️ Bed"),
    dimensions: { kind: "json-variants/dimensions", id: "cama", label: t("Camas", "Beds"), dimensions: [dim("tamano", t("Tamaño", "Size"), [opt("1-plaza", t("1 plaza", "Twin")), opt("2-plazas", t("2 plazas", "Double")), opt("king", "King")], ["2-plazas"]), colorDim("cama")] },
    entity: { kind: "json-variants/entity", id: "cama-nordica", dimensions: "cama",
      defaults: { forma: "cama", titulo: t("Cama nórdica 2 plazas", "Nordic double bed"), precio: 289990, stock: 5, escala: 1, medidas: "150 × 200 cm", material: t("Tapiz de lino, base de pino", "Linen upholstery, pine base") },
      overrides: [...colorOverrides("cama", "CAM-NOR"),
        { when: { tamano: "1-plaza" }, values: { titulo: t("Cama nórdica 1 plaza", "Nordic twin bed"), precio: 189990, escala: 0.72, medidas: "90 × 190 cm" } },
        { when: { tamano: "king" }, values: { titulo: t("Cama nórdica king", "Nordic king bed"), precio: 389990, stock: 2, escala: 1.12, medidas: "200 × 200 cm" } },
        { when: { tamano: "king", color: "verde" }, values: { stock: 0 } }] },
  },
};

function galleryDemo(host) {
  let current = "camisa", view = 0;
  const picks = Object.fromEntries(Object.entries(PRODUCTS).map(([k, p]) => [k, Object.fromEntries(p.dimensions.dimensions.map((d) => [d.key, [...d.default]]))]));
  const tabs = h("div", "uc-tabs");
  const slot = h("div");
  const svg = (forma, tono, frame, escala = 1) =>
    `<svg viewBox="0 0 240 200" aria-hidden="true"><g transform="${frame}"><g transform="translate(120 104) scale(${escala}) translate(-120 -104)">${SHAPES[forma](tono)}</g></g></svg>`;

  const mount = () => {
    const { dimensions, entity } = PRODUCTS[current];
    const picked = picks[current];
    const matches = matchPanel();
    const photo = h("div", "uc-photo"), thumbs = h("div", "uc-thumbs"), info = h("div", "uc-info");
    const grid = h("div", "uc-gallery");
    const col = h("div");
    col.append(photo, thumbs);
    grid.append(col, info);
    // Marca las opciones que, con el resto de la selección, quedarían agotadas.
    const marks = [];
    const decorate = (d, o, chip) => {
      if (o.hex) { chip.classList.add("sw"); chip.style.setProperty("--sw", o.hex); chip.title = o.label; }
      marks.push(() => chip.classList.toggle("out", override(entity, dimensions, { ...picked, [d.key]: [o.value] }).soldOut));
    };
    const render = () => {
      const r = override(entity, dimensions, picked);
      const v = r.values;
      const g = v.galeria[view] ?? v.galeria[0];
      photo.innerHTML = svg(v.forma, g.tono, FRAMES[g.vista], v.escala);
      photo.append(h("span", "uc-photo-tag", `${VIEW_LABEL[g.vista]} · ${g.src}`));
      if (r.soldOut) photo.append(h("span", "uc-photo-out", t("Agotado", "Sold out")));
      thumbs.replaceChildren(...v.galeria.map((t, i) => {
        const b = h("button", "uc-thumb" + (i === view ? " on" : ""));
        b.type = "button"; b.title = VIEW_LABEL[t.vista];
        b.innerHTML = svg(v.forma, t.tono, FRAMES[t.vista]);
        b.addEventListener("click", () => { view = i; render(); });
        return b;
      }));
      const color = dimensions.dimensions.find((d) => d.key === "color").options.find((o) => o.value === r.selection.color[0]);
      info.replaceChildren(
        h("p", "uc-eyebrow", `SKU ${v.sku}`), h("h4", null, v.titulo), h("div", "uc-price", clp.format(v.precio)),
        h("span", "badge " + (r.soldOut ? "bad" : v.stock <= 3 ? "warn" : "ok"), r.soldOut ? t("Agotado", "Sold out") : v.stock <= 3 ? t(`¡Quedan ${v.stock}!`, `Only ${v.stock} left!`) : t(`En stock: ${v.stock}`, `In stock: ${v.stock}`)),
      );
      const spec = h("dl", "uc-spec");
      for (const [k, val] of [["Color", color.label], [t("Medidas", "Size"), v.medidas], [t("Material", "Material"), v.material]]) spec.append(h("dt", null, k), h("dd", null, val));
      info.append(spec);
      marks.forEach((m) => m());
      matches.update(entity, r);
    };
    slot.replaceChildren(controls(dimensions, picked, () => { view = 0; render(); }, decorate), grid, matches, docs(entity, dimensions));
    render();
    [...tabs.children].forEach((b) => b.setAttribute("aria-selected", String(b.dataset.p === current)));
  };
  for (const [k, p] of Object.entries(PRODUCTS)) {
    const b = h("button", null, p.label);
    b.type = "button"; b.dataset.p = k;
    b.addEventListener("click", () => { current = k; view = 0; mount(); });
    tabs.append(b);
  }
  host.append(tabs, slot);
  mount();
}

/* ---------- 3. Restaurante: ingredientes que entran y salen ---------- */
const INGREDIENTS = { tomate: t("Tomate", "Tomato"), lechuga: t("Lechuga", "Lettuce"), cebolla: t("Cebolla", "Onion"), tocino: t("Tocino", "Bacon"), queso: t("Queso cheddar", "Cheddar cheese"), huevo: t("Huevo frito", "Fried egg"), palta: t("Palta", "Avocado") };
// Orden de las capas, de arriba hacia abajo.
const STACK = ["pan-arriba", "lechuga", "tomate", "cebolla", "palta", "huevo", "tocino", "queso", "carne-2", "carne", "pan-abajo"];

// La aplicación hace el cálculo: override() solo entrega los valores que lo componen.
const sum = (list) => list.reduce((a, b) => a + b, 0);
const total = (v) => {
  const extras = sum(v.precio_extras);
  const neto = v.precio_base * v.factor_precio + extras;
  const iva = Math.round(neto * v.iva);
  return { extras, neto, iva, total: neto + iva, calorias: v.calorias_base * v.factor_calorias + sum(v.calorias_extras) };
};

function burgerDemo(host) {
  const dimensions = {
    kind: "json-variants/dimensions", id: "hamburguesa", label: t("Hamburguesas", "Hamburgers"),
    dimensions: [
      dim("tamano", t("Tamaño", "Size"), [opt("simple", "Simple"), opt("doble", t("Doble", "Double"))], ["simple"]),
      dim("country", t("País", "Country"), [opt("cl", "🇨🇱 Chile"), opt("ar", "🇦🇷 Argentina")], ["cl"]),
      dim("sin", t("Sin (salen)", "Without (come out)"), [opt("tomate", t("🍅 Tomate", "🍅 Tomato")), opt("lechuga", t("🥬 Lechuga", "🥬 Lettuce")), opt("cebolla", t("🧅 Cebolla", "🧅 Onion"))], [], { min: 0, max: 3 }),
      dim("extras", t("Extras (entran)", "Extras (go in)"), [opt("tocino", t("🥓 Tocino", "🥓 Bacon")), opt("queso", t("🧀 Queso cheddar", "🧀 Cheddar cheese")), opt("huevo", t("🍳 Huevo", "🍳 Egg")), opt("palta", t("🥑 Palta", "🥑 Avocado"))], [], { min: 0, max: 3 }),
      { key: "precio_extras", operation: "push" },
      { key: "calorias_extras", operation: "push" },
    ],
  };
  const entity = {
    kind: "json-variants/entity", id: "hamburguesa-clasica", dimensions: "hamburguesa",
    defaults: {
      titulo: t("Hamburguesa clásica", "Classic hamburger"),
      precio_base: 6990, factor_precio: 1, precio_extras: 0, iva: 0.19,
      calorias_base: 650, factor_calorias: 1, calorias_extras: 0,
    },
    overrides: [
      { when: { tamano: "doble" }, values: { titulo: t("Hamburguesa clásica doble", "Classic double hamburger"), factor_precio: 1.5, factor_calorias: 1.7 } },
      { when: { country: "ar" }, values: { iva: 0.21 } },
      { when: { extras: "tocino" }, values: { precio_extras: 1290, calorias_extras: 180 } },
      { when: { extras: "queso" }, values: { precio_extras: 790, calorias_extras: 110 } },
      { when: { extras: "huevo" }, values: { precio_extras: 690, calorias_extras: 90 } },
      { when: { extras: "palta" }, values: { precio_extras: 990, calorias_extras: 90 } },
    ],
  };
  const picked = { tamano: ["simple"], country: ["cl"], sin: [], extras: [] };
  const stage = h("div", "uc-burger");
  const plate = h("div", "uc-plate");
  const layers = Object.fromEntries(STACK.map((k) => {
    const l = h("div", `uc-ing ing-${k}`);
    l.title = INGREDIENTS[k] ?? (k.startsWith("pan") ? t("Pan brioche", "Brioche bun") : t("Carne 180 g", "Beef patty 180 g"));
    plate.append(l);
    return [k, l];
  }));
  const ticket = h("div", "uc-ticket");
  stage.append(plate, ticket);
  const matches = matchPanel();

  const render = () => {
    const r = override(entity, dimensions, picked);
    const v = r.values;
    const { sin, extras } = r.selection;
    const doble = r.selection.tamano[0] === "doble";
    const on = new Set(["pan-arriba", "carne", "pan-abajo", ...extras, ...["tomate", "lechuga", "cebolla"].filter((k) => !sin.includes(k))]);
    if (doble) on.add("carne-2");
    for (const [k, l] of Object.entries(layers)) l.classList.toggle("off", !on.has(k));

    // Boleta: lo que entrega override() y, aparte, el cálculo que hace la aplicación.
    const line = (a, b, cls = "") => { const row = h("div", "uc-line " + cls); row.append(h("span", null, a), h("span", null, b)); return row; };
    const num = (n) => n.toLocaleString(locale);
    const c = total(v);
    ticket.replaceChildren(
      h("p", "uc-ticket-head", t("Resultado de JSON Variants", "Result from JSON Variants")), h("h4", null, v.titulo),
      line("precio_base", num(v.precio_base)),
      line("factor_precio", num(v.factor_precio), doble ? "mult" : ""),
      line("precio_extras", `[${v.precio_extras.map(num).join("; ")}]`, extras.length ? "add" : ""),
      line("iva", num(v.iva)),
    );
    for (const s of sin) ticket.append(line(t(`Sin ${INGREDIENTS[s].toLowerCase()} (en la selección)`, `No ${INGREDIENTS[s].toLowerCase()} (in the selection)`), "—", "rem"));
    const app = h("div", "uc-tax");
    app.append(
      h("p", "uc-ticket-head", t("Cálculo de la aplicación", "Application math")),
      line(t("Base × factor", "Base × factor"), clp.format(v.precio_base * v.factor_precio)),
      line(t("+ extras", "+ extras"), clp.format(c.extras), "add"),
      line(t(`+ IVA ${Math.round(v.iva * 100)} %`, `+ VAT ${Math.round(v.iva * 100)}%`), clp.format(c.iva), "add"),
      line(t("Total a pagar", "Total to pay"), clp.format(c.total), "total"),
      h("p", "uc-caption", `${Math.round(c.calorias)} kcal`),
    );
    ticket.append(app);
    matches.update(entity, r);
  };
  host.append(controls(dimensions, picked, render), stage, matches, docs(entity, dimensions));
  render();
}

for (const [id, fn] of [["uc-site", siteDemo], ["uc-gallery", galleryDemo], ["uc-burger", burgerDemo]]) {
  const host = document.getElementById(id);
  if (host) fn(host);
}
