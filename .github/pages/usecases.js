// Demos visuales de los casos de uso. Cada demo define sus documentos override.json
// y los resuelve en vivo con override.js: lo que se ve sale de override().
import { override } from "./lib/override.js";

const h = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};

// Dibuja un selector por dimensión a partir del documento de comportamiento.
function controls(behavior, picked, onChange) {
  const root = h("div", "uc-controls");
  for (const d of behavior.dimensions) {
    const group = h("fieldset", "uc-group");
    group.append(h("legend", null, d.label));
    for (const o of d.options.filter((o) => o.available !== false)) {
      const multi = d.max > 1;
      const label = h("label", "uc-chip");
      const input = h("input");
      input.type = multi ? "checkbox" : "radio";
      input.name = `${behavior.id}-${d.key}`;
      input.checked = (picked[d.key] ?? []).includes(o.value);
      input.addEventListener("change", () => {
        const now = new Set(picked[d.key] ?? []);
        if (!multi) now.clear();
        if (input.checked) now.add(o.value);
        else now.delete(o.value);
        if (now.size > d.max) { input.checked = false; return; }
        picked[d.key] = [...now];
        onChange();
      });
      label.append(input, h("span", null, o.label));
      group.append(label);
    }
    root.append(group);
  }
  return root;
}

function docs(entity, behavior) {
  const det = h("details", "uc-docs");
  det.append(h("summary", null, "Ver los documentos override.json"));
  for (const [title, doc] of [["Entidad", entity], ["Comportamiento", behavior]]) {
    det.append(h("h4", null, title));
    const pre = h("pre");
    pre.append(h("code", null, JSON.stringify(doc, null, 2)));
    det.append(pre);
  }
  return det;
}

const opt = (value, label) => ({ value, label });
const dim = (key, label, behavior, options, def, { max = 1, min = 1, type } = {}) =>
  ({ key, label, behavior, ...(type ? { type } : {}), min, max, default: def, options });

/* ---------- 1. Sitio web: región, idioma y tema ---------- */
function siteDemo(host) {
  const behavior = {
    kind: "override/behavior", id: "sitio", label: "Sitio web",
    dimensions: [
      dim("idioma", "Idioma", "override", [opt("es", "Español"), opt("en", "English"), opt("pt", "Português")], ["es"], { type: "locale" }),
      dim("region", "Región", "override", [opt("cl", "Chile"), opt("es", "España"), opt("us", "EE. UU.")], ["cl"]),
      dim("tema", "Tema", "override", [opt("claro", "Claro"), opt("oscuro", "Oscuro")], ["claro"]),
    ],
  };
  const entity = {
    kind: "override/entity", id: "portada", behavior: "sitio",
    defaults: {
      titulo: "Café de especialidad", bajada: "Tostado en Santiago, directo a tu casa.",
      cta: "Comprar ahora", banner: "Despacho gratis sobre $40.000", precio: 9990, moneda: "CLP",
      fondo: "#ffffff", texto: "#12141a", acento: "#3d5afe",
    },
    overrides: [
      { when: { idioma: "en" }, values: { titulo: "Specialty coffee", bajada: "Roasted in Santiago, delivered to your door.", cta: "Shop now", banner: "Free shipping over $40,000" } },
      { when: { idioma: "pt" }, values: { titulo: "Café especial", bajada: "Torrado em Santiago, direto na sua casa.", cta: "Comprar agora", banner: "Frete grátis acima de $40.000" } },
      { when: { region: "es" }, values: { precio: 11.5, moneda: "EUR", banner: "Envío gratis en la península" } },
      { when: { region: "us" }, values: { precio: 12.9, moneda: "USD", banner: "Free shipping over $50" } },
      { when: { region: "us", idioma: "es" }, values: { banner: "Envío gratis sobre US$ 50 · Tienda en español" } },
      { when: { tema: "oscuro" }, values: { fondo: "#12141a", texto: "#f1f2f6", acento: "#8c9eff" } },
    ],
  };
  const picked = { idioma: ["es"], region: ["cl"], tema: ["claro"] };
  const out = h("div", "uc-stage");
  const render = () => {
    const { values: v, selection: s } = override(entity, behavior, picked);
    let price = String(v.precio);
    try { price = new Intl.NumberFormat(`${s.idioma[0]}-${s.region[0].toUpperCase()}`, { style: "currency", currency: v.moneda }).format(v.precio); } catch {}
    out.replaceChildren();
    const page = h("div", "uc-site");
    page.style.cssText = `background:${v.fondo};color:${v.texto};--a:${v.acento}`;
    page.append(h("div", "uc-site-banner", v.banner), h("h4", "uc-site-title", v.titulo), h("p", null, v.bajada));
    page.append(h("div", "uc-site-price", price));
    const btn = h("span", "uc-site-cta", v.cta);
    page.append(btn);
    out.append(page, h("p", "uc-caption", `idioma ${s.idioma[0]} · región ${s.region[0]} · tema ${s.tema[0]}: tres dimensiones, un solo documento.`));
  };
  host.append(controls(behavior, picked, render), out, docs(entity, behavior));
  render();
}

/* ---------- 2. Galería de productos ---------- */
const SHAPES = {
  camisa: (c, k) => `<path d="M60 40 L90 25 Q120 45 150 25 L180 40 L205 85 L178 100 L170 80 L170 200 L70 200 L70 80 L62 100 L35 85 Z" fill="${c}" stroke="rgba(0,0,0,.25)" stroke-width="2"/><path d="M90 25 Q120 55 150 25" fill="none" stroke="rgba(0,0,0,.25)" stroke-width="2"/>`,
  zapato: (c, k) => `<path d="M30 150 L30 105 Q80 110 105 85 L125 100 Q160 105 195 130 Q215 140 215 160 L215 170 L30 170 Z" fill="${c}" stroke="rgba(0,0,0,.25)" stroke-width="2"/><rect x="30" y="165" width="185" height="14" rx="5" fill="rgba(0,0,0,.55)"/>`,
  cama: (c, k) => `<rect x="25" y="70" width="190" height="40" rx="8" fill="${c}" stroke="rgba(0,0,0,.25)" stroke-width="2"/><rect x="25" y="105" width="190" height="55" rx="6" fill="${c}" stroke="rgba(0,0,0,.25)" stroke-width="2" opacity=".85"/><rect x="35" y="78" width="55" height="22" rx="8" fill="rgba(255,255,255,.65)"/><rect x="25" y="160" width="12" height="25" fill="rgba(0,0,0,.5)"/><rect x="203" y="160" width="12" height="25" fill="rgba(0,0,0,.5)"/>`,
};
const VISTAS = ["Frente", "Detalle", "Lateral"];
const shade = (hex, n) => "#" + [1, 3, 5].map((i) => Math.max(0, Math.min(255, parseInt(hex.slice(i, i + 2), 16) + n)).toString(16).padStart(2, "0")).join("");

// Un override por color: cambia el tono, el sku y las imágenes de la galería.
const colorOverrides = (key, colors) =>
  Object.entries(colors).map(([value, [, hex]]) => ({
    when: { [key]: value },
    values: { tono: hex, galeria: VISTAS.map((vista, i) => ({ vista, tono: shade(hex, i * 22) })) },
  }));
const sizeOptions = (sizes) => sizes.map((s) => opt(s, s));
const COLORS = {
  camisa: { blanco: ["Blanco", "#f4f4f2"], negro: ["Negro", "#22242b"], azul: ["Azul", "#3b5fc4"], rojo: ["Rojo", "#c0392b"] },
  zapato: { negro: ["Negro", "#22242b"], cafe: ["Café", "#7a4b2a"], blanco: ["Blanco", "#f4f4f2"] },
  cama: { gris: ["Gris", "#8e939c"], beige: ["Beige", "#d8c3a0"], verde: ["Verde", "#5b8a72"] },
};
const colorDim = (p) => dim("color", "Color", "override", Object.entries(COLORS[p]).map(([v, [l]]) => opt(v, l)), [Object.keys(COLORS[p])[0]]);
const PRODUCTS = {
  camisa: {
    label: "Camisa",
    behavior: { kind: "override/behavior", id: "ropa", label: "Ropa", dimensions: [colorDim("camisa"), dim("talla", "Talla", "override", sizeOptions(["S", "M", "L", "XL"]), ["M"])] },
    entity: { kind: "override/entity", id: "camisa-oxford", behavior: "ropa", defaults: { forma: "camisa", titulo: "Camisa oxford", precio: 24990, stock: 14, escala: 1 },
      overrides: [...colorOverrides("color", COLORS.camisa), { when: { talla: "XL" }, values: { precio: 26990, stock: 3, escala: 1.12 } }, { when: { talla: "S" }, values: { escala: 0.9 } }, { when: { color: "negro", talla: "S" }, values: { stock: 0 } }] },
  },
  zapato: {
    label: "Zapato",
    behavior: { kind: "override/behavior", id: "calzado", label: "Calzado", dimensions: [colorDim("zapato"), dim("talla", "Talla", "override", sizeOptions(["38", "40", "42", "44"]), ["40"])] },
    entity: { kind: "override/entity", id: "zapato-cuero", behavior: "calzado", defaults: { forma: "zapato", titulo: "Zapato de cuero", precio: 49990, stock: 8, escala: 1 },
      overrides: [...colorOverrides("color", COLORS.zapato), { when: { talla: "38" }, values: { escala: 0.9 } }, { when: { talla: "44" }, values: { escala: 1.1, stock: 2 } }, { when: { color: "cafe" }, values: { precio: 52990 } }, { when: { color: "blanco", talla: "42" }, values: { stock: 0 } }] },
  },
  cama: {
    label: "Cama",
    behavior: { kind: "override/behavior", id: "cama", label: "Camas", dimensions: [dim("tamano", "Tamaño", "override", [opt("1-plaza", "1 plaza"), opt("2-plazas", "2 plazas"), opt("king", "King")], ["2-plazas"]), colorDim("cama")] },
    entity: { kind: "override/entity", id: "cama-nordica", behavior: "cama", defaults: { forma: "cama", titulo: "Cama nórdica 2 plazas", precio: 289990, stock: 5, escala: 1 },
      overrides: [...colorOverrides("color", COLORS.cama), { when: { tamano: "1-plaza" }, values: { titulo: "Cama nórdica 1 plaza", precio: 189990, escala: 0.75 } }, { when: { tamano: "king" }, values: { titulo: "Cama nórdica king", precio: 389990, stock: 2, escala: 1.15 } }, { when: { tamano: "king", color: "verde" }, values: { stock: 0 } }] },
  },
};
const clp = new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 });

function galleryDemo(host) {
  let current = "camisa", thumb = 0;
  const picks = Object.fromEntries(Object.entries(PRODUCTS).map(([k, p]) => [k, Object.fromEntries(p.behavior.dimensions.map((d) => [d.key, [...d.default]]))]));
  const tabs = h("div", "uc-tabs");
  const body = h("div");
  const render = () => {
    const { behavior, entity } = PRODUCTS[current];
    const r = override(entity, behavior, picks[current]);
    const v = r.values;
    body.replaceChildren();
    const grid = h("div", "uc-gallery");
    const main = h("div", "uc-photo");
    const g = v.galeria[thumb] ?? v.galeria[0];
    main.innerHTML = `<svg viewBox="0 0 240 200" aria-hidden="true"><g transform="translate(120 100) scale(${v.escala}) translate(-120 -100)">${SHAPES[v.forma](g.tono)}</g></svg>`;
    main.append(h("span", "uc-photo-tag", g.vista));
    const thumbs = h("div", "uc-thumbs");
    v.galeria.forEach((t, i) => {
      const b = h("button", "uc-thumb" + (i === thumb ? " on" : ""));
      b.type = "button"; b.title = t.vista;
      b.innerHTML = `<svg viewBox="0 0 240 200" aria-hidden="true">${SHAPES[v.forma](t.tono)}</svg>`;
      b.addEventListener("click", () => { thumb = i; render(); });
      thumbs.append(b);
    });
    const info = h("div", "uc-info");
    info.append(h("h4", null, v.titulo), h("div", "uc-site-price", clp.format(v.precio)));
    const badge = h("span", "badge " + (r.soldOut ? "bad" : v.stock <= 3 ? "warn" : "ok"), r.soldOut ? "Agotado" : `Stock: ${v.stock}`);
    info.append(badge);
    grid.append(h("div", "uc-photo-col"), info);
    grid.firstChild.append(main, thumbs);
    body.append(controls(behavior, picks[current], () => { thumb = 0; render(); }), grid, docs(entity, behavior));
    $tabs();
  };
  const $tabs = () => [...tabs.children].forEach((b) => b.setAttribute("aria-selected", String(b.dataset.p === current)));
  for (const [k, p] of Object.entries(PRODUCTS)) {
    const b = h("button", null, p.label);
    b.type = "button"; b.dataset.p = k;
    b.addEventListener("click", () => { current = k; thumb = 0; render(); });
    tabs.append(b);
  }
  host.append(tabs, body);
  render();
}

/* ---------- 3. Restaurante: ingredientes que entran y salen ---------- */
const LAYERS = {
  tomate: ["#d9432f", "Tomate"], lechuga: ["#5da24b", "Lechuga"], cebolla: ["#e7d3e6", "Cebolla"],
  tocino: ["#a8442f", "Tocino"], queso: ["#f2b632", "Queso cheddar"], huevo: ["#f6efe0", "Huevo"], palta: ["#8ab04a", "Palta"],
};
function burgerDemo(host) {
  const behavior = {
    kind: "override/behavior", id: "hamburguesa", label: "Hamburguesas",
    dimensions: [
      dim("tamano", "Tamaño", "multiply", [opt("simple", "Simple"), opt("doble", "Doble")], ["simple"]),
      dim("sin", "Sin (salen)", "customize", [opt("tomate", "Tomate"), opt("lechuga", "Lechuga"), opt("cebolla", "Cebolla")], [], { min: 0, max: 3 }),
      dim("extras", "Extras (entran)", "sum", [opt("tocino", "Tocino"), opt("queso", "Queso cheddar"), opt("huevo", "Huevo"), opt("palta", "Palta")], [], { min: 0, max: 4 }),
    ],
  };
  behavior.dimensions[0].operations = { titulo: "replace" };
  const entity = {
    kind: "override/entity", id: "hamburguesa-clasica", behavior: "hamburguesa",
    defaults: { titulo: "Hamburguesa clásica", precio: 6990, calorias: 650 },
    overrides: [
      { when: { tamano: "doble" }, values: { titulo: "Hamburguesa clásica doble", precio: 1.5, calorias: 1.7 } },
      { when: { extras: "tocino" }, values: { precio: 1290, calorias: 180 } },
      { when: { extras: "queso" }, values: { precio: 790, calorias: 110 } },
      { when: { extras: "huevo" }, values: { precio: 690, calorias: 90 } },
      { when: { extras: "palta" }, values: { precio: 990, calorias: 90 } },
    ],
  };
  const picked = { tamano: ["simple"], sin: [], extras: [] };
  const out = h("div", "uc-burger");
  const render = () => {
    const r = override(entity, behavior, picked);
    const sin = r.customization.sin ?? [], extras = r.selection.extras ?? [];
    const stack = h("div", "uc-stack");
    const layer = (cls, color, text, gone) => { const l = h("div", `uc-layer ${cls}${gone ? " gone" : ""}`, text); l.style.background = color; return l; };
    stack.append(layer("bun", "#d9953b", "Pan"));
    for (const k of ["tomate", "lechuga", "cebolla"]) if (!sin.includes(k)) stack.append(layer("veg", LAYERS[k][0], LAYERS[k][1]));
    for (const k of extras) stack.append(layer("extra", LAYERS[k][0], "+ " + LAYERS[k][1]));
    stack.append(layer("patty", "#5a3825", "Carne"));
    if (r.selection.tamano[0] === "doble") stack.append(layer("patty", "#5a3825", "Carne"));
    stack.append(layer("bun", "#c47f2b", "Pan"));
    const info = h("div", "uc-info");
    info.append(h("h4", null, r.values.titulo), h("div", "uc-site-price", clp.format(r.values.precio)), h("p", "uc-caption", `${r.values.calorias} kcal`));
    if (sin.length) info.append(h("p", "uc-caption", "Sin: " + sin.map((k) => LAYERS[k][1]).join(", ")));
    out.replaceChildren(stack, info);
  };
  host.append(controls(behavior, picked, render), out, docs(entity, behavior));
  render();
}

for (const [id, fn] of [["uc-site", siteDemo], ["uc-gallery", galleryDemo], ["uc-burger", burgerDemo]]) {
  const host = document.getElementById(id);
  if (host) fn(host);
}
