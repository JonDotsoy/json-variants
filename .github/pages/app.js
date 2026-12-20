// Demo en vivo de la documentación de override.json.
// La evaluación la hace override.js, compilado para el navegador en lib/override.js
// por .github/pages/build.sh a partir de packages/override/src/override.ts.
import { override, matcherFor, defaultMatchers } from "./lib/override.js";
import { highlight, highlightAll } from "./highlight.js";
import { t, locale } from "./i18n.js";

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const EXAMPLES = {
  hamburguesa: {
    behavior: "examples/behaviors/hamburguesa.json",
    entity: "examples/entities/hamburguesa-clasica.json",
    hint: t(
      "El tamaño multiplica el precio y las calorías, los extras se suman después y «Sin» solo personaliza el pedido. La palta no está disponible.",
      "The size multiplies the price and the calories, extras are added afterwards and \"Sin\" (without) only customizes the order. Avocado (palta) is not available.",
    ),
  },
  polera: {
    behavior: "examples/behaviors/ropa.json",
    entity: "examples/entities/polera-basica.json",
    hint: t(
      "El color cambia título, tono, imagen y galería; la talla XL cambia precio, stock y combina la ficha técnica. Prueba negro + S: el override más específico deja el stock en 0.",
      "Color changes the title, tone, image and gallery; size XL changes price and stock and merges the spec sheet. Try black (negro) + S: the most specific override leaves the stock at 0.",
    ),
  },
  libre: {
    hint: t(
      "Un documento mínimo para empezar: edita los dos JSON para agregar tus propias dimensiones, opciones, campos y overrides.",
      "A minimal document to start with: edit the two JSON documents to add your own dimensions, options, fields and overrides.",
    ),
    docs: () => ({
      behavior: {
        kind: "override/behavior",
        id: "mi-producto",
        label: t("Mi producto", "My product"),
        dimensions: [
          {
            key: "tamano",
            label: t("Tamaño", "Size"),
            behavior: "override",
            min: 1,
            max: 1,
            default: ["mediano"],
            options: [
              { value: "chico", label: t("Chico", "Small") },
              { value: "mediano", label: t("Mediano", "Medium") },
            ],
          },
        ],
      },
      entity: {
        kind: "override/entity",
        id: "mi-producto",
        behavior: "mi-producto",
        defaults: { titulo: t("Mi producto", "My product"), precio: 1000 },
        overrides: [{ when: { tamano: "chico" }, values: { titulo: t("Mi producto chico", "My small product"), precio: 800 } }],
      },
    }),
  },
};

// «Tus documentos»: lo que abriste, arrastraste o recibiste por un enlace.
// Se guarda en localStorage para que sobreviva a recargar la página.
const STORE_KEY = "override-demo:propio";
const custom = loadStored();
EXAMPLES.propio = {
  hint: t(
    "Tus documentos. Edítalos o arrastra otro archivo encima; «Restablecer» vuelve a como los abriste.",
    "Your documents. Edit them or drag another file onto them; \"Reset\" goes back to how you opened them.",
  ),
  docs: () => structuredClone(custom.current ?? custom.original),
};

function loadStored() {
  try {
    const data = JSON.parse(localStorage.getItem(STORE_KEY));
    if (data?.original?.behavior && data?.original?.entity) return data;
  } catch {}
  return { original: null, current: null };
}

function saveStored() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(custom)); } catch {}
}

// El formato no declara tipos: la página deduce cómo mostrar cada clave por su nombre y su valor.
const PRICE_KEYS = ["precio", "price"];
const COLOR_KEYS = ["tono", "color"];
const IMAGE_KEYS = ["imagen", "image", "foto"];
const displayType = (key, value) =>
  typeof value === "number" && PRICE_KEYS.includes(key) ? "money"
  : typeof value === "string" && COLOR_KEYS.includes(key) ? "color"
  : typeof value === "string" && IMAGE_KEYS.includes(key) ? "image"
  : undefined;
const money = new Intl.NumberFormat(locale, { style: "currency", currency: "CLP", maximumFractionDigits: 2 });
const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });

const state = { example: "hamburguesa", behavior: null, entity: null, picked: {} };

const ui = {
  tabs: $$(".tabs [data-example]"),
  hint: $("#example-hint"),
  form: $("#variation-form"),
  result: $("#result"),
  call: $("#call"),
  output: $("#output"),
  trace: $("#trace"),
  behaviorJson: $("#behavior-json"),
  entityJson: $("#entity-json"),
  behaviorError: $("#behavior-error"),
  entityError: $("#entity-error"),
  docsStatus: $("#docs-status"),
  checks: $("#docs-checks"),
  resultPanel: $("#result-panel"),
  demo: $("#demo-app"),
  fileInput: $("#file-input"),
  propioTab: $('.tabs [data-example="propio"]'),
};

// ---------- Carga de ejemplos ----------

async function loadExample(name, { fresh = false } = {}) {
  if (name === "propio" && fresh) custom.current = null;
  state.example = name;
  ui.tabs.forEach((t) => t.setAttribute("aria-selected", String(t.dataset.example === name)));
  const ex = EXAMPLES[name];
  ui.hint.textContent = ex.hint;
  let docs;
  if (ex.docs) {
    docs = ex.docs();
  } else {
    const [behavior, entity] = await Promise.all([fetchJson(ex.behavior), fetchJson(ex.entity)]);
    docs = { behavior, entity };
  }
  delete docs.behavior.$schema;
  delete docs.entity.$schema;
  state.behavior = docs.behavior;
  state.entity = docs.entity;
  state.picked = {};
  syncPicked();
  writeDocs();
  setDocsStatus("");
}

async function fetchJson(url) {
  const res = await fetch(new URL(url, import.meta.url));
  if (!res.ok) throw new Error(t(`No se pudo cargar ${url} (${res.status})`, `Could not load ${url} (${res.status})`));
  return res.json();
}

// ---------- Documentos JSON ----------

function writeDocs() {
  ui.behaviorJson.value = JSON.stringify(state.behavior, null, 2);
  ui.entityJson.value = JSON.stringify(state.entity, null, 2);
  ui.resultPanel.classList.remove("stale");
  if (state.example === "propio") {
    custom.current = structuredClone({ behavior: state.behavior, entity: state.entity });
    saveStored();
  }
  for (const [area, err] of [[ui.behaviorJson, ui.behaviorError], [ui.entityJson, ui.entityError]]) {
    area.classList.remove("invalid");
    err.textContent = "";
  }
  render();
}

function readDoc(area, errorEl, kind) {
  const text = area.value;
  let doc;
  try {
    doc = parseJson(text);
  } catch (e) {
    showDocError(area, errorEl, `${t("JSON inválido", "Invalid JSON")}: ${e.message}`, errorPosition(text, e));
    return null;
  }
  let problem = null;
  if (doc === null || typeof doc !== "object" || Array.isArray(doc)) problem = t("el documento debe ser un objeto JSON.", "the document must be a JSON object.");
  else if (doc.kind !== kind) {
    const other = detectKind(doc);
    problem = other && other !== kind
      ? t(`este documento parece ser ${KIND_NAMES[other]} ("kind": "${other}"). Va en el otro editor.`, `this document looks like ${KIND_NAMES[other]} ("kind": "${other}"). It goes in the other editor.`)
      : t(`"kind" debe ser "${kind}".`, `"kind" must be "${kind}".`);
  } else if (kind === "override/behavior" && !Array.isArray(doc.dimensions)) problem = t(`falta la lista "dimensions".`, `the "dimensions" list is missing.`);
  if (problem) {
    showDocError(area, errorEl, `${t("Documento inválido", "Invalid document")}: ${problem}`);
    return null;
  }
  area.classList.remove("invalid");
  errorEl.textContent = "";
  return doc;
}

const KIND_NAMES = {
  "override/behavior": t("un comportamiento", "a behavior"),
  "override/entity": t("una entidad", "an entity"),
};

/** Acepta JSON con comentarios (jsonc), como en los ejemplos de la documentación. */
function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch (e) {
    const stripped = stripComments(text);
    if (stripped === text) throw e;
    try { return JSON.parse(stripped); } catch { throw e; }
  }
}

function stripComments(text) {
  // Quita // y /* */ fuera de los strings, y comas finales antes de } o ].
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"') j += text[j] === "\\" ? 2 : 1;
      out += text.slice(i, j + 1);
      i = j;
    } else if (c === "/" && text[i + 1] === "/") {
      while (i < text.length && text[i] !== "\n") i++;
      out += "\n";
    } else if (c === "/" && text[i + 1] === "*") {
      const end = text.indexOf("*/", i + 2);
      const chunk = text.slice(i, end === -1 ? text.length : end + 2);
      out += chunk.replace(/[^\n]/g, " ");
      i = end === -1 ? text.length : end + 1;
    } else out += c;
  }
  return out.replace(/,(\s*[}\]])/g, " $1");
}

/** Línea y columna del error de JSON.parse, según lo que diga el navegador. */
function errorPosition(text, err) {
  const lc = /line (\d+) column (\d+)/i.exec(err.message);
  if (lc) {
    const line = Number(lc[1]);
    const col = Number(lc[2]);
    const lines = text.split("\n");
    const pos = lines.slice(0, line - 1).reduce((n, l) => n + l.length + 1, 0) + col - 1;
    return { line, col, pos };
  }
  const p = /position (\d+)/i.exec(err.message);
  if (p) {
    const pos = Number(p[1]);
    const before = text.slice(0, pos).split("\n");
    return { line: before.length, col: before.at(-1).length + 1, pos };
  }
  return null;
}

function showDocError(area, errorEl, message, where) {
  area.classList.add("invalid");
  errorEl.replaceChildren(message);
  if (!where) return;
  errorEl.append(" ");
  const go = el("button", "", t(`Ir a la línea ${where.line}, columna ${where.col}`, `Go to line ${where.line}, column ${where.col}`));
  go.type = "button";
  go.addEventListener("click", () => {
    area.focus();
    area.setSelectionRange(where.pos, Math.min(where.pos + 1, area.value.length));
    // Lleva la línea del error a la vista dentro del textarea.
    const lineHeight = parseFloat(getComputedStyle(area).lineHeight) || 18;
    area.scrollTop = Math.max(0, (where.line - 3) * lineHeight);
  });
  errorEl.append(go);
}

/** Reconoce un documento por su kind o, si falta, por su forma. */
function detectKind(doc) {
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) return null;
  if (doc.kind === "override/behavior" || doc.kind === "override/entity") return doc.kind;
  if (doc.kind) return null;
  if (Array.isArray(doc.dimensions)) return "override/behavior";
  if (doc.defaults || doc.overrides) return "override/entity";
  return null;
}

function debounce(fn, ms) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

const docInputs = { behavior: ui.behaviorJson, entity: ui.entityJson };

/** Lee los dos editores; evalúa con los que estén válidos y marca el resultado si quedó viejo. */
function onDocsInput() {
  const behavior = readDoc(ui.behaviorJson, ui.behaviorError, "override/behavior");
  const entity = readDoc(ui.entityJson, ui.entityError, "override/entity");
  if (behavior) {
    state.behavior = behavior;
    syncPicked();
  }
  if (entity) state.entity = entity;
  ui.resultPanel.classList.toggle("stale", !behavior || !entity);
  if (behavior || entity) render();
  if (state.example === "propio" && behavior && entity) {
    custom.current = { behavior, entity };
    saveStored();
  }
}
const onBehaviorInput = debounce(onDocsInput, 250);
const onEntityInput = debounce(onDocsInput, 250);

/** Conserva lo elegido que sigue existiendo y usa el default en dimensiones nuevas. */
function syncPicked() {
  const next = {};
  for (const d of dimensions()) {
    const values = new Set((d.options ?? []).map((o) => o.value));
    const prev = state.picked[d.key];
    next[d.key] = prev ? prev.filter((v) => values.has(v)) : [...(d.default ?? [])];
  }
  state.picked = next;
}

const dimensions = () => (Array.isArray(state.behavior?.dimensions) ? state.behavior.dimensions : []);
const findDimension = (key) => dimensions().find((d) => d.key === key);
const optionLabel = (d, value) => d?.options?.find((o) => o.value === value)?.label ?? value;

// ---------- Formulario generado desde el comportamiento ----------

function render() {
  renderForm();
  evaluate();
  renderChecks();
}

/** Revisa que la entidad y el comportamiento encajen: lo que override() no reclama, pero suele ser un error. */
function renderChecks() {
  const { behavior, entity } = state;
  if (!behavior || !entity) return ui.checks.replaceChildren();
  const warnings = [];
  if (entity.behavior !== undefined && entity.behavior !== behavior.id) {
    warnings.push(t(
      `La entidad apunta a "behavior": "${entity.behavior}", pero el comportamiento cargado tiene "id": "${behavior.id}".`,
      `The entity points to "behavior": "${entity.behavior}", but the loaded behavior has "id": "${behavior.id}".`,
    ));
  }
  const defaults = entity.defaults ?? {};
  (Array.isArray(entity.overrides) ? entity.overrides : []).forEach((o, i) => {
    const n = `Override #${i + 1}`;
    for (const [key, value] of Object.entries(o?.when ?? {})) {
      const d = findDimension(key);
      if (!d) warnings.push(t(`${n} usa la dimensión "${key}", que no existe en el comportamiento: nunca se cumplirá.`, `${n} uses the dimension "${key}", which does not exist in the behavior: it will never match.`));
      else if (d.behavior === "customize") warnings.push(t(`${n} usa "${key}" en when, pero es una dimensión customize: no cambia valores.`, `${n} uses "${key}" in when, but it is a customize dimension: it does not change values.`));
      else if ((!d.type || d.type === "literal") && !(d.options ?? []).some((opt) => opt.value === value)) {
        warnings.push(t(`${n}: "${key}" no tiene la opción "${value}": nunca se cumplirá.`, `${n}: "${key}" has no option "${value}": it will never match.`));
      }
    }
    for (const key of Object.keys(o?.values ?? {})) {
      if (!(key in defaults)) warnings.push(t(`${n} cambia "${key}", que no está en defaults: solo aparecerá cuando el override se cumpla.`, `${n} changes "${key}", which is not in defaults: it only appears when the override matches.`));
    }
  });
  ui.checks.replaceChildren(...(warnings.length
    ? warnings.map((w) => el("li", "warn", `⚠ ${w}`))
    : [el("li", "ok", t(`✓ La entidad «${entity.id ?? "sin id"}» y el comportamiento «${behavior.id ?? "sin id"}» encajan.`, `✓ The entity "${entity.id ?? "no id"}" and the behavior "${behavior.id ?? "no id"}" fit together.`))]));
}

function renderForm() {
  ui.form.replaceChildren();
  const dims = dimensions();
  if (dims.length === 0) {
    ui.form.innerHTML = `<p class="empty">${t("El comportamiento no tiene dimensiones. Agrega una en el JSON del comportamiento.", "The behavior has no dimensions. Add one in the behavior JSON.")}</p>`;
    return;
  }
  for (const d of dims) {
    const single = d.min >= 1 && d.max === 1;
    const fs = document.createElement("fieldset");
    const legend = document.createElement("legend");
    legend.append(d.label ?? d.key);
    legend.append(el("span", "op", d.behavior));
    legend.append(el("span", "rule", ruleText(d)));
    fs.append(legend);
    const choices = el("div", "choices");
    for (const o of d.options ?? []) {
      const label = el("label", "choice");
      const input = document.createElement("input");
      input.type = single ? "radio" : "checkbox";
      input.name = d.key;
      input.value = o.value;
      input.checked = state.picked[d.key]?.includes(o.value) ?? false;
      input.disabled = o.available === false;
      const text = el("span", "", o.label ?? o.value);
      if (o.available === false) text.title = t("No disponible (available: false)", "Unavailable (available: false)");
      label.append(input, text);
      choices.append(label);
    }
    fs.append(choices);
    ui.form.append(fs);
  }
  enforceMax();
}

function ruleText(d) {
  if (d.min >= 1 && d.max === 1) return t("elige una", "choose one");
  if (d.max === 1) return t("opcional", "optional");
  const min = d.min ? t(`mín. ${d.min}, `, `min. ${d.min}, `) : "";
  return t(`${min}hasta ${d.max}`, `${min}up to ${d.max}`);
}

function enforceMax() {
  for (const d of dimensions()) {
    if (d.min >= 1 && d.max === 1) continue;
    const inputs = $$(`input[name="${CSS.escape(d.key)}"]`, ui.form);
    const count = inputs.filter((i) => i.checked).length;
    for (const i of inputs) {
      const unavailable = d.options.find((o) => o.value === i.value)?.available === false;
      i.disabled = unavailable || (!i.checked && count >= d.max);
    }
  }
}

ui.form.addEventListener("change", (e) => {
  const input = e.target;
  const d = findDimension(input.name);
  if (!d) return;
  if (input.type === "checkbox" && d.max === 1 && input.checked) {
    // Opcional de una sola opción: se comporta como un interruptor.
    $$(`input[name="${CSS.escape(d.key)}"]`, ui.form).forEach((i) => { if (i !== input) i.checked = false; });
  }
  state.picked[d.key] = $$(`input[name="${CSS.escape(d.key)}"]:checked`, ui.form).map((i) => i.value);
  enforceMax();
  evaluate();
});

// ---------- Evaluación con override.js ----------

function evaluate() {
  const { entity, behavior, picked } = state;
  ui.call.textContent = `override(${entity?.id ?? "entity"}, ${behavior?.id ?? "behavior"}, ${JSON.stringify(picked)})`;
  highlight(ui.call);
  let result;
  try {
    result = override(entity, behavior, picked);
  } catch (e) {
    ui.result.innerHTML = "";
    ui.result.append(el("div", "error-box", `${e.name}: ${e.message}`));
    ui.output.textContent = `// ${e.name}: ${e.message}`;
    highlight(ui.output);
    ui.trace.replaceChildren();
    return;
  }
  ui.output.textContent = JSON.stringify(result, null, 2);
  highlight(ui.output);
  renderResult(result);
  renderTrace(result.trace);
}

function renderTrace(trace) {
  const list = (vs) => (vs.length ? vs.join(", ") : t("ninguna", "none"));
  const show = (v) => (typeof v === "string" ? v : JSON.stringify(v));
  const whenText = (w) => Object.entries(w).map(([k, v]) => `${k}=${v}`).join(" + ");
  const verbs = {
    override: t("combinó", "merged"), replace: t("reemplazó", "replaced"), sum: t("sumó", "added"),
    subtract: t("restó", "subtracted"), multiply: t("multiplicó por", "multiplied by"), divide: t("dividió por", "divided by"),
  };
  const items = trace.map((tr) => {
    let text;
    if (tr.step === "selection") {
      const d = findDimension(tr.dimension);
      const src = {
        picked: t("elegido en el formulario", "chosen in the form"),
        default: t("default del comportamiento", "behavior default"),
        none: t("sin elección ni default", "no choice and no default"),
      }[tr.source];
      text = `${d?.label ?? tr.dimension}: ${list(tr.chosen)} (${src})`;
      if (tr.discarded.length) text += `; ${t("descartado", "discarded")}: ${tr.discarded.map((x) => `${x.value} (${x.reason === "unavailable" ? t("no disponible", "unavailable") : t("no existe", "does not exist")})`).join(", ")}`;
    } else if (tr.step === "defaults") {
      text = t(`Partió de los defaults de la entidad: ${tr.keys.join(", ")}`, `Started from the entity defaults: ${tr.keys.join(", ")}`);
    } else if (tr.step === "customization") {
      text = t(`Personalización ${tr.dimension}: ${list(tr.chosen)}`, `Customization ${tr.dimension}: ${list(tr.chosen)}`);
    } else {
      text = `${tr.key}: ${verbs[tr.step]} ${show(tr.operand)} (override #${tr.index + 1}, ${t("cuando", "when")} ${whenText(tr.when)}): ${show(tr.from)} → ${show(tr.to)}`;
    }
    return el("li", "", text);
  });
  ui.trace.replaceChildren(...items);
}

function renderResult(result) {
  const { entity, behavior } = state;
  const defaults = entity.defaults ?? {};
  const values = result.values;
  const keyOfType = (t) => Object.keys(values).find((k) => displayType(k, values[k]) === t);

  const titleKey = ["titulo", "title", "nombre", "name"].find((k) => typeof values[k] === "string");
  const priceKey = keyOfType("money");
  const colorKey = keyOfType("color");

  const box = document.createElement("div");
  const head = el("div", "result-head");
  if (colorKey && typeof values[colorKey] === "string") {
    const sw = el("div", "swatch");
    sw.style.background = values[colorKey];
    head.append(sw);
  }
  head.append(el("div", "result-title", titleKey ? values[titleKey] : entity.id));
  box.append(head);
  if (priceKey && typeof values[priceKey] === "number") box.append(el("div", "result-price", money.format(values[priceKey])));

  const badges = el("div", "badges");
  badges.append(result.complete
    ? el("span", "badge ok", t("Completa", "Complete"))
    : el("span", "badge warn", `${t("Incompleta", "Incomplete")}: ${result.incomplete.map((k) => findDimension(k)?.label ?? k).join(", ")}`));
  if (typeof values.stock === "number") {
    badges.append(result.soldOut ? el("span", "badge bad", t("Agotada", "Sold out")) : el("span", "badge ok", `Stock ${number.format(values.stock)}`));
  }
  for (const [key, chosen] of Object.entries(result.customization)) {
    if (!chosen.length) continue;
    const d = behavior.dimensions.find((x) => x.key === key);
    badges.append(el("span", "badge info", `${d?.label ?? key}: ${chosen.map((v) => optionLabel(d, v)).join(", ")}`));
  }
  box.append(badges);

  const table = el("table", "values");
  const tbody = document.createElement("tbody");
  for (const [key, value] of Object.entries(values)) {
    const tr = document.createElement("tr");
    if (JSON.stringify(value) !== JSON.stringify(defaults[key])) tr.className = "changed";
    tr.append(el("td", "", key));
    const td = document.createElement("td");
    td.append(formatValue(value, displayType(key, value)));
    tr.append(td);
    tbody.append(tr);
  }
  table.append(tbody);
  box.append(table);
  box.append(el("p", "legend-changed", t("● cambió respecto de defaults en esta variación", "● changed from defaults in this variation")));

  ui.result.replaceChildren(box);
}

function formatValue(value, type) {
  const frag = document.createDocumentFragment();
  if (typeof value === "number") {
    frag.append(type === "money" ? money.format(value) : number.format(value));
  } else if (typeof value === "string") {
    if (type === "color") {
      const sw = el("span", "inline-swatch");
      sw.style.background = value;
      frag.append(sw);
    }
    frag.append(type === "image" || type === "color" ? el("code", "", value) : value);
  } else {
    const pre = document.createElement("pre");
    const code = el("code", "", JSON.stringify(value, null, 2));
    highlight(code);
    pre.append(code);
    frag.append(pre);
  }
  return frag;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

$("#reset").addEventListener("click", () =>
  loadExample(state.example, { fresh: true }).then(() =>
    setDocsStatus(state.example === "propio" ? t("Documentos restablecidos a como los abriste.", "Documents reset to how you opened them.") : t("Ejemplo restablecido.", "Example reset."))));

async function copy(text, what) {
  try {
    await navigator.clipboard.writeText(text);
    setDocsStatus(t(`${what} copiado al portapapeles.`, `${what} copied to the clipboard.`));
  } catch {
    setDocsStatus(t("No se pudo copiar. Selecciona el texto y cópialo a mano.", "Could not copy. Select the text and copy it by hand."), "bad");
  }
}

function setDocsStatus(text, kind = "ok") {
  ui.docsStatus.textContent = text;
  ui.docsStatus.className = `docs-status ${kind}`;
}

const slug = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// ---------- Abrir, arrastrar y soltar archivos ----------

const SLOT_OF = { "override/behavior": "behavior", "override/entity": "entity" };
const SLOT_NAMES = { behavior: t("comportamiento", "behavior"), entity: t("entidad", "entity") };

/** Lee archivos (o texto arrastrado) y los reparte por kind entre los dos editores. */
async function importSources(sources, target) {
  const found = {};
  const notes = [];
  for (const { name, text } of sources) {
    let parsed;
    try {
      parsed = parseJson(text);
    } catch (e) {
      // JSON roto: si hay un editor de destino, se deja ahí para corregirlo en vivo.
      if (target && sources.length === 1) {
        docInputs[target].value = text;
        flash(target);
        onDocsInput();
        setDocsStatus(t(`${name} no es JSON válido; quedó en el editor de ${SLOT_NAMES[target]} para que lo corrijas.`, `${name} is not valid JSON; it stayed in the ${SLOT_NAMES[target]} editor so you can fix it.`), "warn");
        return;
      }
      notes.push(t(`${name}: JSON inválido (${e.message})`, `${name}: invalid JSON (${e.message})`));
      continue;
    }
    // Acepta un documento, una lista de documentos o { behavior, entity }.
    const docs = Array.isArray(parsed) ? parsed
      : parsed && !parsed.kind && parsed.behavior && parsed.entity && typeof parsed.behavior === "object" ? [parsed.behavior, parsed.entity]
      : [parsed];
    for (const doc of docs) {
      const slot = SLOT_OF[detectKind(doc)] ?? (docs.length === 1 && target) ?? null;
      if (!slot) {
        notes.push(t(`${name}: no se reconoce si es comportamiento o entidad (falta "kind")`, `${name}: cannot tell whether it is a behavior or an entity ("kind" is missing)`));
        continue;
      }
      if (!doc.kind) doc.kind = Object.keys(SLOT_OF).find((k) => SLOT_OF[k] === slot);
      found[slot] = { doc, name };
    }
  }
  if (!found.behavior && !found.entity) {
    setDocsStatus(notes.join(". ") || t("No se encontró ningún documento.", "No document found."), "bad");
    return;
  }
  const behavior = found.behavior?.doc ?? state.behavior;
  const entity = found.entity?.doc ?? state.entity;
  delete behavior.$schema;
  delete entity.$schema;
  custom.original = structuredClone({ behavior, entity });
  custom.current = null;
  saveStored();
  ui.propioTab.hidden = false;
  await loadExample("propio");
  for (const slot of Object.keys(found)) flash(slot);
  const loaded = Object.entries(found).map(([slot, f]) => `${f.name} → ${SLOT_NAMES[slot]}`).join(", ");
  setDocsStatus([t(`Cargado: ${loaded}.`, `Loaded: ${loaded}.`), ...notes].join(" "), notes.length ? "warn" : "ok");
}

function flash(slot) {
  const panel = $(`.doc-panel[data-doc="${slot}"]`);
  panel.classList.remove("flash");
  void panel.offsetWidth;
  panel.classList.add("flash");
}

const readFiles = (files) => Promise.all([...files].map(async (f) => ({ name: f.name, text: await f.text() })));

let openTarget = null;
$("#open-files").addEventListener("click", () => { openTarget = null; ui.fileInput.click(); });
ui.fileInput.addEventListener("change", async () => {
  const files = ui.fileInput.files;
  if (files.length) await importSources(await readFiles(files), openTarget).catch((e) => setDocsStatus(e.message, "bad"));
  ui.fileInput.value = "";
});

// Arrastrar: el overlay aparece en los dos editores; soltar sobre uno lo usa como destino.
let dragDepth = 0;
const hasPayload = (e) => [...(e.dataTransfer?.types ?? [])].some((t) => t === "Files" || t === "text/plain");
ui.demo.addEventListener("dragenter", (e) => {
  if (!hasPayload(e)) return;
  dragDepth++;
  ui.demo.classList.add("dragging");
});
ui.demo.addEventListener("dragleave", () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (!dragDepth) ui.demo.classList.remove("dragging");
});
ui.demo.addEventListener("dragover", (e) => {
  if (!hasPayload(e)) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = "copy";
  const panel = e.target.closest?.(".doc-panel");
  $$(".doc-panel", ui.demo).forEach((p) => p.classList.toggle("drop-target", p === panel));
});
ui.demo.addEventListener("drop", async (e) => {
  e.preventDefault();
  dragDepth = 0;
  ui.demo.classList.remove("dragging");
  $$(".doc-panel", ui.demo).forEach((p) => p.classList.remove("drop-target"));
  const target = e.target.closest?.(".doc-panel")?.dataset.doc ?? null;
  const files = e.dataTransfer.files;
  const sources = files.length
    ? await readFiles(files)
    : [{ name: t("El texto arrastrado", "The dragged text"), text: e.dataTransfer.getData("text/plain") }];
  importSources(sources, target).catch((err) => setDocsStatus(err.message, "bad"));
});
// Evita que el navegador abra el archivo si se suelta fuera de la demo.
window.addEventListener("dragover", (e) => { if (!ui.demo.contains(e.target)) e.preventDefault(); });
window.addEventListener("drop", (e) => { if (!ui.demo.contains(e.target)) e.preventDefault(); });

// Acciones de cada editor.
$$(".doc-panel", ui.demo).forEach((panel) => {
  const slot = panel.dataset.doc;
  const area = docInputs[slot];
  panel.querySelector(".doc-actions").addEventListener("click", (e) => {
    const action = e.target.closest("button")?.dataset.action;
    if (action === "open") {
      openTarget = slot;
      ui.fileInput.click();
    } else if (action === "format") {
      try {
        area.value = JSON.stringify(parseJson(area.value), null, 2);
        onDocsInput();
        setDocsStatus(t(`JSON de ${SLOT_NAMES[slot]} formateado.`, `${SLOT_NAMES[slot][0].toUpperCase()}${SLOT_NAMES[slot].slice(1)} JSON formatted.`));
      } catch (err) {
        onDocsInput();
        setDocsStatus(t(`No se puede formatear: el JSON de ${SLOT_NAMES[slot]} tiene errores.`, `Cannot format: the ${SLOT_NAMES[slot]} JSON has errors.`), "bad");
      }
    } else if (action === "download") {
      let name = slot;
      try { name = parseJson(area.value).id || slot; } catch {}
      const url = URL.createObjectURL(new Blob([area.value.endsWith("\n") ? area.value : area.value + "\n"], { type: "application/json" }));
      const a = Object.assign(document.createElement("a"), { href: url, download: `${slug(name) || slot}.json` });
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } else if (action === "copy") {
      copy(area.value, t(`Documento de ${SLOT_NAMES[slot]}`, `${SLOT_NAMES[slot][0].toUpperCase()}${SLOT_NAMES[slot].slice(1)} document`));
    }
  });
  // Tab inserta dos espacios (Esc y luego Tab sale del editor).
  let escaped = false;
  area.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { escaped = true; return; }
    if (e.key !== "Tab" || e.shiftKey || escaped || e.ctrlKey || e.metaKey || e.altKey) { escaped = false; return; }
    e.preventDefault();
    area.setRangeText("  ", area.selectionStart, area.selectionEnd, "end");
    area.dispatchEvent(new Event("input"));
  });
});

// ---------- Compartir por enlace ----------
// Los dos documentos y lo elegido viajan comprimidos en ?demo=… (deflate + base64url).

async function encodeShare(data) {
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  const buf = new Uint8Array(await new Response(stream).arrayBuffer());
  let bin = "";
  for (const b of buf) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function decodeShare(text) {
  const bin = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return JSON.parse(await new Response(stream).text());
}

$("#share").addEventListener("click", async () => {
  if (!state.behavior || !state.entity) return;
  try {
    const code = await encodeShare({ behavior: state.behavior, entity: state.entity, picked: state.picked });
    const url = new URL(location.href);
    url.search = `?demo=${code}`;
    url.hash = "demo";
    await copy(url.href, t("Enlace", "Link"));
  } catch (e) {
    setDocsStatus(t(`No se pudo crear el enlace: ${e.message}`, `Could not create the link: ${e.message}`), "bad");
  }
});

async function loadShared() {
  const code = new URLSearchParams(location.search).get("demo");
  if (!code) return false;
  try {
    const { behavior, entity, picked } = await decodeShare(code);
    if (detectKind(behavior) !== "override/behavior" || detectKind(entity) !== "override/entity") throw new Error(t("el enlace no trae los dos documentos", "the link does not carry both documents"));
    custom.original = { behavior, entity };
    custom.current = null;
    saveStored();
    ui.propioTab.hidden = false;
    await loadExample("propio");
    if (picked && typeof picked === "object") {
      state.picked = picked;
      syncPicked();
      render();
    }
    setDocsStatus(t("Documentos cargados desde el enlace compartido.", "Documents loaded from the shared link."));
  } catch (e) {
    await loadExample(state.example);
    setDocsStatus(t(`No se pudo leer el enlace compartido: ${e.message}`, `Could not read the shared link: ${e.message}`), "bad");
  }
  return true;
}

// ---------- Navegación ----------

ui.behaviorJson.addEventListener("input", onBehaviorInput);
ui.entityJson.addEventListener("input", onEntityInput);
ui.tabs.forEach((t) => t.addEventListener("click", () => loadExample(t.dataset.example).catch(showLoadError)));

function showLoadError(e) {
  ui.result.replaceChildren(el("div", "error-box", e.message));
}

// Evaluador de patterns: prueba un matcher de override.js con un pattern y un value.
const EVAL_DEFAULTS = {
  literal: ["hamburguesa", "hamburguesa"],
  locale: ["es", "es-CL"],
  PlainDate: ["2026-01-01..2027-02-15", "2026-05-25"],
  PlainDateTime: ["2026-01-01T00:00..2026-12-31T23:59", "2026-05-25T10:30"],
  ZonedDateTime: ["2026-05-25", "2026-05-25T23:30:00-03:00[America/Santiago]"],
  PlainYearMonth: ["2026-01..2026-06", "2026-05"],
  PlainMonthDay: ["12-20..01-05", "12-25"],
  PlainTime: ["22:00..06:00", "23:30"],
  PlainZoned: ["America/Santiago", "2026-05-25T10:00:00-04:00[America/Santiago]"],
  semver: ["^1.2.0", "1.4.3"],
};
const evalUi = { type: $("#eval-type"), pattern: $("#eval-pattern"), value: $("#eval-value"), result: $("#eval-result") };

function runEval() {
  const { type, pattern, value, result } = evalUi;
  try {
    const ok = matcherFor(type.value)(pattern.value, value.value);
    result.className = "eval-result " + (ok ? "match" : "nomatch");
    result.textContent = ok ? t("✓ Coincide", "✓ Match") : t("✗ No coincide", "✗ No match");
  } catch (e) {
    result.className = "eval-result nomatch";
    result.textContent = "Error: " + e.message;
  }
}
for (const name of Object.keys(defaultMatchers)) evalUi.type.append(new Option(name, name));
evalUi.type.value = "PlainDate";
function loadEvalDefaults() {
  [evalUi.pattern.value, evalUi.value.value] = EVAL_DEFAULTS[evalUi.type.value] ?? ["", ""];
  runEval();
}
evalUi.type.addEventListener("change", loadEvalDefaults);
evalUi.pattern.addEventListener("input", runEval);
evalUi.value.addEventListener("input", runEval);
loadEvalDefaults();

const sidebar = $(".sidebar");
const toggle = $(".menu-toggle");
toggle.addEventListener("click", () => {
  const open = sidebar.classList.toggle("open");
  toggle.setAttribute("aria-expanded", String(open));
});
sidebar.addEventListener("click", (e) => {
  if (e.target.closest("a")) {
    sidebar.classList.remove("open");
    toggle.setAttribute("aria-expanded", "false");
  }
});

const links = new Map($$(".sidebar a").map((a) => [a.getAttribute("href").slice(1), a]));
const observer = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    links.forEach((a) => a.classList.remove("active"));
    links.get(entry.target.id)?.classList.add("active");
  }
}, { rootMargin: "-70px 0px -70% 0px" });
links.forEach((_, id) => { const s = document.getElementById(id); if (s) observer.observe(s); });

if (custom.original) ui.propioTab.hidden = false;
loadShared()
  .then((shared) => (shared ? undefined : loadExample(state.example)))
  .then(() => {
    // La demo cambia de alto al cargar: vuelve a ir al ancla pedida en la URL.
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  })
  .catch(showLoadError);

// Resalta los bloques de código estáticos de la documentación.
highlightAll();

// El selector de idioma conserva el ancla actual (#demo, #crear…).
for (const a of $$("a.lang")) a.addEventListener("click", () => { a.hash = location.hash; });
