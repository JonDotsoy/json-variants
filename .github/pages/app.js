// Demo y editor libre de la documentación de override.json.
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
      "Un documento mínimo para empezar. Usa el editor libre de abajo para agregar tus propias dimensiones, opciones, campos y overrides.",
      "A minimal document to start with. Use the free editor below to add your own dimensions, options, fields and overrides.",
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

const NUMERIC = new Set(["money", "number", "integer"]);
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
  status: $("#editor-status"),
};

// ---------- Carga de ejemplos ----------

async function loadExample(name) {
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
  setStatus("");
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
  for (const [area, err] of [[ui.behaviorJson, ui.behaviorError], [ui.entityJson, ui.entityError]]) {
    area.classList.remove("invalid");
    err.textContent = "";
  }
  render();
}

function readDoc(area, errorEl, kind) {
  try {
    const doc = JSON.parse(area.value);
    if (doc === null || typeof doc !== "object" || Array.isArray(doc)) throw new Error(t("debe ser un objeto JSON", "must be a JSON object"));
    if (doc.kind !== kind) throw new Error(t(`"kind" debe ser "${kind}"`, `"kind" must be "${kind}"`));
    area.classList.remove("invalid");
    errorEl.textContent = "";
    return doc;
  } catch (e) {
    area.classList.add("invalid");
    errorEl.textContent = `${t("JSON inválido", "Invalid JSON")}: ${e.message}`;
    return null;
  }
}

function debounce(fn, ms) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

const onBehaviorInput = debounce(() => {
  const doc = readDoc(ui.behaviorJson, ui.behaviorError, "override/behavior");
  if (!doc) return;
  state.behavior = doc;
  syncPicked();
  render();
}, 250);

const onEntityInput = debounce(() => {
  const doc = readDoc(ui.entityJson, ui.entityError, "override/entity");
  if (!doc) return;
  state.entity = doc;
  render();
}, 250);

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
  refreshEditorSelects();
}

function renderForm() {
  ui.form.replaceChildren();
  const dims = dimensions();
  if (dims.length === 0) {
    ui.form.innerHTML = `<p class="empty">${t("El comportamiento no tiene dimensiones. Agrega una con el editor libre.", "The behavior has no dimensions. Add one with the free editor.")}</p>`;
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

// ---------- Editor libre ----------

const forms = {
  dimension: $("#add-dimension"),
  option: $("#add-option"),
  field: $("#add-field"),
  override: $("#add-override"),
};

const slug = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function setStatus(text, kind = "ok") {
  ui.status.textContent = text;
  ui.status.className = `editor-status ${kind}`;
}

function fillSelect(select, items, { empty } = {}) {
  const prev = select.value;
  select.replaceChildren();
  if (empty) select.append(new Option(empty, ""));
  for (const [value, label] of items) select.append(new Option(label, value));
  if ([...select.options].some((o) => o.value === prev)) select.value = prev;
}

function refreshEditorSelects() {
  const dims = dimensions();
  const all = dims.map((d) => [d.key, d.label ?? d.key]);
  // Una dimensión customize no puede aparecer en when.
  const conditional = dims.filter((d) => d.behavior !== "customize").map((d) => [d.key, d.label ?? d.key]);
  fillSelect(forms.option.elements.dimension, all);
  fillSelect(forms.override.elements.dimension, conditional);
  fillSelect(forms.override.elements.dimension2, conditional, { empty: "—" });
  fillSelect(forms.override.elements.field, Object.keys(state.entity?.defaults ?? {}).map((k) => [k, k]));
  refreshOptionSelects();
}

function refreshOptionSelects() {
  const f = forms.override.elements;
  const opts = (key) => (findDimension(key)?.options ?? []).map((o) => [o.value, o.label ?? o.value]);
  fillSelect(f.option, opts(f.dimension.value));
  fillSelect(f.option2, opts(f.dimension2.value), { empty: "—" });
}

forms.override.elements.dimension.addEventListener("change", refreshOptionSelects);
forms.override.elements.dimension2.addEventListener("change", refreshOptionSelects);

/** Convierte lo escrito en el editor al tipo de la clave. */
function parseValue(raw, type) {
  const text = raw.trim();
  if (NUMERIC.has(type)) {
    const n = Number(text.replace(",", "."));
    if (!Number.isFinite(n)) throw new Error(t(`"${text}" no es un número`, `"${text}" is not a number`));
    if (type === "integer" && !Number.isInteger(n)) throw new Error(t(`"${text}" no es un entero`, `"${text}" is not an integer`));
    return n;
  }
  if (type === "boolean") {
    if (/^(true|yes|sí|si)$/i.test(text)) return true;
    if (/^(false|no)$/i.test(text)) return false;
    throw new Error(t("usa true o false", "use true or false"));
  }
  if (type === "list" || type === "object") {
    const v = JSON.parse(text);
    if (type === "list" && !Array.isArray(v)) throw new Error(t("se esperaba una lista JSON, por ejemplo [\"a\", \"b\"]", "expected a JSON list, for example [\"a\", \"b\"]"));
    if (type === "object" && (v === null || typeof v !== "object" || Array.isArray(v))) throw new Error(t("se esperaba un objeto JSON", "expected a JSON object"));
    return v;
  }
  if (type) return text.startsWith('"') ? JSON.parse(text) : text;
  // Sin tipo declarado: JSON si se puede, si no, texto.
  try { return JSON.parse(text); } catch { return text; }
}

function inferType(key) {
  const v = state.entity.defaults?.[key];
  if (typeof v === "number") return "number";
  if (typeof v === "boolean") return "boolean";
  if (Array.isArray(v)) return "list";
  if (v && typeof v === "object") return "object";
  return "text";
}

function handle(form, fn) {
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!state.behavior || !state.entity) return;
    try {
      const message = fn(new FormData(form));
      writeDocs();
      setStatus(message, "ok");
      form.querySelectorAll("input:not([type=checkbox]):not([type=number])").forEach((i) => { i.value = ""; });
    } catch (err) {
      setStatus(err.message, "bad");
    }
  });
}

handle(forms.dimension, (data) => {
  const key = slug(String(data.get("key")));
  if (!key) throw new Error(t("La clave de la dimensión es obligatoria.", "The dimension key is required."));
  if (findDimension(key)) throw new Error(t(`Ya existe una dimensión "${key}".`, `A dimension "${key}" already exists.`));
  const labels = String(data.get("options")).split(",").map((s) => s.trim()).filter(Boolean);
  const options = [];
  for (const label of labels) {
    const value = slug(label);
    if (value && !options.some((o) => o.value === value)) options.push({ value, label });
  }
  if (options.length === 0) throw new Error(t("Agrega al menos una opción, separadas por coma.", "Add at least one option, separated by commas."));
  const behavior = String(data.get("behavior"));
  const min = Number(data.get("min"));
  const max = Number(data.get("max"));
  if (!(min >= 0 && max >= 1 && min <= max)) throw new Error(t("Revisa mínimo y máximo: 0 ≤ mín ≤ máx y máx ≥ 1.", "Check minimum and maximum: 0 ≤ min ≤ max and max ≥ 1."));
  if (max > options.length) throw new Error(t(`El máximo (${max}) supera la cantidad de opciones (${options.length}).`, `The maximum (${max}) exceeds the number of options (${options.length}).`));
  const dimension = {
    key,
    label: String(data.get("label")).trim() || key,
    behavior,
    min,
    max,
    default: options.slice(0, min).map((o) => o.value),
    options,
  };
  state.behavior.dimensions = [...dimensions(), dimension];
  state.picked[key] = [...dimension.default];
  return t(`Dimensión "${key}" agregada con ${options.length} opciones.`, `Dimension "${key}" added with ${options.length} options.`);
});

handle(forms.option, (data) => {
  const d = findDimension(String(data.get("dimension")));
  if (!d) throw new Error(t("Elige una dimensión.", "Choose a dimension."));
  const label = String(data.get("label")).trim();
  const value = slug(String(data.get("value"))) || slug(label);
  if (!value) throw new Error(t("El valor de la opción es obligatorio.", "The option value is required."));
  if (d.options.some((o) => o.value === value)) throw new Error(t(`"${d.key}" ya tiene la opción "${value}".`, `"${d.key}" already has the option "${value}".`));
  const option = { value, label: label || String(data.get("value")).trim() };
  if (!data.get("available")) option.available = false;
  d.options.push(option);
  return t(`Opción "${value}" agregada a "${d.key}".`, `Option "${value}" added to "${d.key}".`);
});

handle(forms.field, (data) => {
  const key = slug(String(data.get("key")));
  if (!key) throw new Error(t("La clave del campo es obligatoria.", "The field key is required."));
  const entity = state.entity;
  entity.defaults ??= {};
  if (key in entity.defaults) throw new Error(t(`El campo "${key}" ya existe en defaults.`, `The field "${key}" already exists in defaults.`));
  const type = String(data.get("type"));
  const value = parseValue(String(data.get("value")), type);
  entity.defaults[key] = value;
  return t(`Campo "${key}" (${type}) agregado a defaults.`, `Field "${key}" (${type}) added to defaults.`);
});

handle(forms.override, (data) => {
  const dim = String(data.get("dimension"));
  const opt = String(data.get("option"));
  if (!dim || !opt) throw new Error(t("Elige la dimensión y la opción de la condición.", "Choose the dimension and option of the condition."));
  const when = { [dim]: opt };
  const dim2 = String(data.get("dimension2") ?? "");
  const opt2 = String(data.get("option2") ?? "");
  if (dim2 && opt2) {
    if (dim2 === dim) throw new Error(t("Las dos condiciones usan la misma dimensión.", "Both conditions use the same dimension."));
    when[dim2] = opt2;
  }
  const field = String(data.get("field"));
  if (!field) throw new Error(t("Agrega primero un campo en defaults.", "Add a field in defaults first."));
  const value = parseValue(String(data.get("value")), inferType(field));

  const entity = state.entity;
  entity.overrides ??= [];
  const sameWhen = (w) => Object.keys(w).length === Object.keys(when).length && Object.entries(when).every(([k, v]) => w[k] === v);
  const existing = entity.overrides.find((o) => sameWhen(o.when));
  if (existing) existing.values[field] = value;
  else entity.overrides.push({ when, values: { [field]: value } });

  // Elige las opciones de la condición para ver el efecto en el resultado.
  for (const [k, v] of Object.entries(when)) {
    const d = findDimension(k);
    const current = state.picked[k] ?? [];
    if (current.includes(v)) continue;
    state.picked[k] = d.max === 1 ? [v] : current.length < d.max ? [...current, v] : current;
  }
  const cond = Object.entries(when).map(([k, v]) => `${k} = ${v}`).join(t(" y ", " and "));
  return `${existing ? t("Override actualizado", "Override updated") : t("Override agregado", "Override added")}: ${t("cuando", "when")} ${cond}, ${field} → ${JSON.stringify(value)}.`;
});

$("#reset").addEventListener("click", () => loadExample(state.example).then(() => setStatus(t("Ejemplo restablecido.", "Example reset."))));

async function copy(text, what) {
  try {
    await navigator.clipboard.writeText(text);
    setStatus(t(`${what} copiado al portapapeles.`, `${what} copied to the clipboard.`));
  } catch {
    setStatus(t("No se pudo copiar. Selecciona el texto del documento y cópialo a mano.", "Could not copy. Select the document text and copy it by hand."), "bad");
  }
}
$("#copy-entity").addEventListener("click", () => copy(ui.entityJson.value, t("Documento de entidad", "Entity document")));
$("#copy-behavior").addEventListener("click", () => copy(ui.behaviorJson.value, t("Documento de comportamiento", "Behavior document")));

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

loadExample(state.example)
  .then(() => {
    // La demo cambia de alto al cargar: vuelve a ir al ancla pedida en la URL.
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  })
  .catch(showLoadError);

// Resalta los bloques de código estáticos de la documentación.
highlightAll();

// El selector de idioma conserva el ancla actual (#demo, #crear…).
for (const a of $$("a.lang")) a.addEventListener("click", () => { a.hash = location.hash; });
