// Scripts de la página de documentación de JSON Variants: evaluador de patterns, índice
// lateral y resaltado de código. El editor vive en su propia página (editor/, en React).
// Los matchers vienen de json-variants, compilado para el navegador en lib/json-variants.js
// por .github/pages/build.sh a partir de packages/override/src/json-variants.ts.
import { matcherFor, defaultMatchers } from "./lib/json-variants.js";
import { highlightAll } from "./highlight.js";
import { t } from "./i18n.js";

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// Evaluador de patterns: prueba un matcher de json-variants con un pattern y un value.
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

// Resalta los bloques de código estáticos de la documentación.
highlightAll();

// El selector de idioma conserva el ancla actual (#demo, #crear…).
for (const a of $$("a.lang")) a.addEventListener("click", () => { a.hash = location.hash; });
