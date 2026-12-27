// Verifica que src/json-variants.js produce los resultados de los ejemplos del repositorio.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readJSON } from "./helpers.js";

import { override } from "../src/json-variants.ts";

const resolve = (e: any, b: any, picked?: any) => override(e, b, picked).values;

const ropa = readJSON("examples/dimensions/ropa.json");
const hamburguesa = readJSON("examples/dimensions/hamburguesa.json");
const polera = readJSON("examples/entities/polera-basica.json");
const clasica = readJSON("examples/entities/hamburguesa-clasica.json");

test("sin elección se usan los default de las dimensiones", () => {
  const v = resolve(polera, ropa, {});
  assert.equal(v.precio, 9990);
  assert.equal(v.titulo, "Polera básica blanca");
});

test("gana el último override que coincide, sin importar cuántas condiciones tenga", () => {
  const e = structuredClone(polera);
  e.overrides.push({ when: { talla: "S" }, values: { stock: 20 } });
  const v = resolve(e, ropa, { color: ["negro"], talla: ["S"] });
  assert.equal(v.stock, 20);
  assert.equal(v.titulo, "Polera básica negra");
});

test("cada override que coincide sobrescribe al anterior y el trace lo muestra", () => {
  const e: any = {
    kind: "json-variants/entity", id: "e", defaults: { titulo: "base" },
    overrides: [
      { when: { region: "america" }, values: { titulo: "A" } },
      { when: { region: "america", idioma: "es" }, values: { titulo: "B" } },
      { when: { region: "america" }, values: { titulo: "C" } },
    ],
  };
  const r = override(e, undefined, { region: ["america"], idioma: ["es"] });
  assert.equal(r.values.titulo, "C");
  const steps = r.trace.filter((t: any) => t.key === "titulo") as any[];
  assert.deepEqual(steps.map((s) => [s.index, s.from, s.to]), [[0, "base", "A"], [1, "A", "B"], [2, "B", "C"]]);
});

test("entre overrides de dimensiones distintas gana el que está más abajo en la lista", () => {
  const e = structuredClone(polera);
  e.overrides.push({ when: { talla: "M" }, values: { titulo: "A" } });
  e.overrides.push({ when: { color: "blanco" }, values: { titulo: "B" } });
  assert.equal(resolve(e, ropa, { color: ["blanco"], talla: ["M"] }).titulo, "B");
});

test("solo compiten las claves compartidas", () => {
  const v = resolve(polera, ropa, { color: ["negro"], talla: ["XL"] });
  assert.equal(v.precio, 10990);
  assert.equal(v.sku, "POL-BAS-NEG");
});

test("override combina objetos clave a clave", () => {
  const v = resolve(polera, ropa, { talla: ["XL"] });
  assert.deepEqual(v.ficha, { material: "100% algodón", gramaje: "180 g/m²", largo: "76 cm" });
});

test("push agrega los valores de todos los overrides que coinciden y la aplicación calcula", () => {
  const v = resolve(clasica, hamburguesa, { tamano: ["doble"], extras: ["queso", "tocino"] });
  assert.deepEqual(v.precio_extras, [0, 1290, 790]);
  assert.deepEqual(v.calorias_extras, [0, 180, 110]);
  assert.equal(v.titulo, "Hamburguesa clásica doble");
  const suma = (l: number[]) => l.reduce((a, b) => a + b, 0);
  assert.equal(v.precio_base * v.factor_precio + suma(v.precio_extras), 12565);
  assert.equal(v.calorias_base * v.factor_calorias + suma(v.calorias_extras), 1395);
});

test("una opción no disponible no coincide", () => {
  assert.deepEqual(resolve(clasica, hamburguesa, { extras: ["palta"] }).precio_extras, [0]);
});

test("la API entrega selección y disponibilidad", () => {
  const r = override(polera, ropa, { color: ["negro"], talla: ["S"], empaque: ["regalo"] });
  assert.equal(r.values.stock, 0);
  assert.equal(r.soldOut, true);
  assert.equal(r.complete, true);
  assert.deepEqual(r.selection, { color: ["negro"], talla: ["S"], empaque: ["regalo"] });
});

test("la variación queda incompleta si faltan opciones y no es inválida", () => {
  const r = override(polera, ropa, { talla: ["XXL"] });
  assert.equal(r.complete, false);
  assert.deepEqual(r.incomplete, ["talla"]);
});

test("más opciones que max avisa y conserva la selección", () => {
  const r = override(polera, ropa, { color: ["negro", "rojo"] });
  assert.deepEqual(r.selection.color, ["negro", "rojo"]);
  assert.deepEqual(r.diagnostics.map((d) => d.code), ["max-exceeded"]);
});

test("si la entidad declara dimensions, el documento es obligatorio y debe ser el suyo", () => {
  assert.throws(() => override(polera, hamburguesa), /uses the dimensions document ropa, not hamburguesa/);
  assert.throws(() => override(polera), /requires the dimensions document ropa/);
  assert.throws(() => override(polera, null), /requires the dimensions document ropa/);
});

test("una entidad de la definición anterior se rechaza con una explicación", () => {
  const { dimensions, ...e } = structuredClone(polera);
  assert.throws(() => override({ ...e, behavior: "ropa" } as any), /"behavior", which no longer exists/);
});

test("no muta los documentos de entrada", () => {
  const copy = structuredClone(polera);
  override(polera, ropa, { color: ["negro"] });
  assert.deepEqual(polera, copy);
});

test("trace explica cómo se obtuvo cada valor", () => {
  const e = structuredClone(polera);
  const r = override(e, ropa, { color: ["negro"], talla: ["XX"] });
  const sel = r.trace.filter((t: any) => t.step === "selection") as any[];
  assert.equal(sel.length, ropa.dimensions.length);
  assert.equal(sel.find((t) => t.dimension === "color").source, "picked");
  assert.deepEqual(sel.find((t) => t.dimension === "talla").discarded, [{ value: "XX", reason: "unknown" }]);
  assert.equal(r.trace.find((t: any) => t.step === "defaults")!.step, "defaults");
  const ov = r.trace.filter((t: any) => t.key === "titulo") as any[];
  assert.equal(ov.at(-1).to, "Polera básica negra");
});

test("OVERRIDE_TRACE apaga el trace (globalThis y process.env)", () => {
  const g = globalThis as any;
  try {
    g.OVERRIDE_TRACE = false;
    assert.deepEqual(override(polera, ropa, {}).trace, []);
    delete g.OVERRIDE_TRACE;
    process.env.OVERRIDE_TRACE = "0";
    const r = override(polera, ropa, { color: ["negro"] });
    assert.deepEqual(r.trace, []);
    assert.equal(r.values.titulo, "Polera básica negra");
  } finally {
    delete g.OVERRIDE_TRACE;
    delete process.env.OVERRIDE_TRACE;
  }
  assert.ok(override(polera, ropa, {}).trace.length > 0);
});

test("dimensión locale: es-CL hace match con es y con es-CL", () => {
  const b: any = {
    kind: "json-variants/dimensions", id: "i18n",
    dimensions: [{ key: "idioma", type: "locale", min: 1, max: 1, default: ["es"],
      options: [{ value: "es" }, { value: "en" }, { value: "pt-BR", available: false }] }],
  };
  const e: any = {
    kind: "json-variants/entity", id: "x", dimensions: "i18n", defaults: { t: "?" },
    overrides: [
      { when: { idioma: "es" }, values: { t: "hola" } },
      { when: { idioma: "en" }, values: { t: "hi" } },
    ],
  };
  const r = override(e, b, { idioma: ["es-CL"] });
  assert.equal(r.values.t, "hola");
  assert.deepEqual(r.selection.idioma, ["es-CL"]);
  assert.equal(override(e, b, { idioma: ["en-US"] }).values.t, "hi");
  e.overrides.push({ when: { idioma: "es-MX" }, values: { t: "qué onda" } });
  assert.equal(override(e, b, { idioma: ["es-CL"] }).values.t, "hola");
  assert.equal(override(e, b, { idioma: ["es-MX"] }).values.t, "qué onda");
  assert.equal(override(e, b, { idioma: ["fr"] }).complete, false);
  assert.equal((override(e, b, { idioma: ["pt-BR"] }).trace[0] as any).discarded[0].reason, "unavailable");
  delete b.dimensions[0].type;
  assert.equal(override(e, b, { idioma: ["es-CL"] }).complete, false);
});

test("un type sin matcher lanza error", () => {
  const b: any = {
    kind: "json-variants/dimensions", id: "m",
    dimensions: [{ key: "sku", type: "prefijo", min: 1, max: 1, options: [{ value: "POL" }] }],
  };
  const e: any = { kind: "json-variants/entity", id: "x", dimensions: "m", defaults: {} };
  assert.throws(() => override(e, b, { sku: ["POL"] }), /prefijo/);
});

test("type como función es un matcher propio", () => {
  const b: any = {
    kind: "json-variants/dimensions", id: "m",
    dimensions: [{ key: "sku", min: 1, max: 1, options: [{ value: "POL" }],
      type: (p: string, v: string) => v.startsWith(p) }],
  };
  const e: any = {
    kind: "json-variants/entity", id: "x", dimensions: "m", defaults: { t: "?" },
    overrides: [{ when: { sku: "POL" }, values: { t: "polera" } }],
  };
  assert.equal(override(e, b, { sku: ["POL-NEG"] }).values.t, "polera");
});

test("matchers PlainDate y PlainDateTime", async () => {
  const { PlainDate: d, PlainDateTime: dt } = await import("../src/matchers.ts");
  const check = (m: any, yes: [string, string][], no: [string, string][]) => {
    for (const [p, v] of yes) assert.equal(m(p, v), true, `${p} · ${v}`);
    for (const [p, v] of no) assert.equal(m(p, v), false, `${p} · ${v}`);
  };
  check(d, [
    ["2026", "2026-12-18"], ["2026-12", "2026-12-18T10:30:00"], ["2026-12-18", "2026-12-18 08:00"],
    ["2026-12-18", "2026-12-18T23:30:00-03:00[America/Santiago]"],
    ["2026-12-01..2026-12-31", "2026-12-18T10:00:00"], ["2026-12-01T23:00..2026-12-31", "2026-12-01"],
    [">2026-12-18", "2026-12-19"], [">=2026-12-18", "2026-12-18T00:00"], ["<2026-12-18", "2026-12-17T23:59:59"], ["<=2026-12-18", "2026-12-18T23:59:59"],
  ], [
    ["2026-11", "2026-12-18"], ["2026-12-18", "2026-12-19T01:00:00+09:00[Asia/Tokyo]".replace("19", "17")],
    [">2026-12-18", "2026-12-18T23:00"], ["<=2026-12-18", "2026-12-19"],
    ["2026-12-18", "2026-12-18T10:00Z"], ["2026-02-30", "2026-02-28"], ["2026-12-18", "no es fecha"], [">basura", "2026-12-18"],
  ]);
  check(dt, [
    ["2026-12", "2026-12-18T10:30:00"], ["2026-12-18", "2026-12-18 08:00"],
    ["2026-12-18T10:30", "2026-12-18T10:30:00"], ["2026-12-18T10:30", "2026-12-18T10:30:00-03:00[America/Santiago]"],
    ["2026-12-18T09:00..2026-12-18T11:00", "2026-12-18T10:00"], ["2026-12-01..2026-12-31", "2026-12-18T10:00:00"],
    [">2026-12-18T10:00", "2026-12-18T10:00:01"], [">=2026-12-18T10:00", "2026-12-18T10:00:00"],
    ["<2026-12-18T10:00", "2026-12-18"], ["<=2026-12-18", "2026-12-18T23:59:59"], [">=2026-12-18T00:00", "2026-12-18"],
  ], [
    [">2026-12-18T10:00", "2026-12-18T10:00:00"], ["2026-12-18T09:00..2026-12-18T11:00", "2026-12-18T12:00"],
    [">2026-12-18", "2026-12-18T23:00"], ["2026-12-18T10:30", "2026-12-18T10:31"],
    ["2026-12-18T10:30", "2026-12-18T10:30:00Z"], ["2026-12-18T25:00", "2026-12-18T10:00"], ["2026-12-18", "2026-12-18T24:00"],
  ]);
  const b: any = { kind: "json-variants/dimensions", id: "f", dimensions: [{ key: "fecha", type: "PlainDateTime", min: 1, max: 1, options: [{ value: "2026" }] }] };
  const e: any = { kind: "json-variants/entity", id: "x", dimensions: "f", defaults: { t: "?" }, overrides: [{ when: { fecha: "2026-12" }, values: { t: "navidad" } }] };
  assert.equal(override(e, b, { fecha: ["2026-12-18T10:00:00"] }).values.t, "navidad");
});

test("matcher ZonedDateTime", async () => {
  const { ZonedDateTime: z } = await import("../src/matchers.ts");
  const stgo = "2026-12-18T23:30:00-03:00[America/Santiago]";
  const tokyo = "2026-12-19T01:00:00+09:00[Asia/Tokyo]";
  const yes: [string, string][] = [
    ["2026-12-18", stgo], ["2026-12-19", tokyo], ["2026-12", stgo], ["2026", tokyo],
    ["2026-12-19T02:30:00Z", stgo], [stgo, "2026-12-19T02:30:00Z"],
    ["2026-12-18T23:30", stgo], ["2026-12-18T23:30:00-03:00", stgo],
    ["2026-12-18T00:00:00Z..2026-12-19T00:00:00Z", "2026-12-18T10:00:00-03:00"],
    [">2026-12-19T02:00:00Z", stgo], [">=2026-12-19T02:30:00Z", stgo], ["<2026-12-19T03:00:00Z", stgo],
    ["<=2026-12-18", stgo], [">2026-12-18", tokyo], ["2026-12-18..2026-12-19", tokyo],
  ];
  const no: [string, string][] = [
    ["2026-12-18", tokyo], ["2026-12-19T02:30:00Z", "2026-12-19T02:30:01Z"],
    [">2026-12-19T02:30:00Z", stgo], ["<2026-12-19T02:30:00Z", stgo], [">2026-12-18", stgo],
    ["2026-12-18T23:31", stgo],
    ["2026-12-18", "2026-12-18T23:30:00"], ["2026-12-18", "2026-12-18"], ["2026-12-18", "no es fecha"],
    ["2026-12-18T10:00+25:00", stgo], [">basura", stgo],
  ];
  for (const [p, v] of yes) assert.equal(z(p, v), true, `${p} · ${v}`);
  for (const [p, v] of no) assert.equal(z(p, v), false, `${p} · ${v}`);
});

test("matchers PlainYearMonth y PlainMonthDay", async () => {
  const { PlainYearMonth: ym, PlainMonthDay: md } = await import("../src/matchers.ts");
  const check = (m: any, yes: [string, string][], no: [string, string][]) => {
    for (const [p, v] of yes) assert.equal(m(p, v), true, `${p} · ${v}`);
    for (const [p, v] of no) assert.equal(m(p, v), false, `${p} · ${v}`);
  };
  check(ym, [
    ["2026", "2026-12"], ["2026-12", "2026-12"], ["2026-12", "2026-12-18T10:00:00"],
    ["2026-01..2026-06", "2026-03"], ["2026-01..2026-06", "2026-06"], ["2025-11..2026-02", "2026-01"],
    [">2026-11", "2026-12"], [">=2026-12", "2026-12"], ["<2027-01", "2026-12"], ["<=2026-12", "2026-12-31"],
  ], [
    ["2026", "2027-01"], ["2026-11", "2026-12"], ["2026-01..2026-06", "2026-07"], [">2026-12", "2026-12"],
    ["2026-13", "2026-12"], ["2026-12", "2026-13"], ["2026-12", "no es fecha"], ["2026-12", "2026-12-18T10:00Z"],
  ]);
  check(md, [
    ["12", "12-18"], ["12-18", "--12-18"], ["--12-18", "12-18"], ["12-18", "2026-12-18T10:00:00"],
    ["02-29", "02-29"], ["12-01..12-31", "12-18"], ["12-20..01-05", "12-25"], ["12-20..01-05", "01-03"],
    [">12-17", "12-18"], [">=12-18", "12-18"], ["<12-19", "12-18"], ["<=12-18", "--12-18"],
  ], [
    ["11", "12-18"], ["12-19", "12-18"], ["12-20..01-05", "06-15"], ["12-01..12-15", "12-18"],
    [">12-18", "12-18"], ["02-30", "02-28"], ["12-18", "13-01"], ["12-18", "no es fecha"],
  ]);
});

test("fechas con mes inválido no lanzan", async () => {
  const { PlainDate: d, ZonedDateTime: z } = await import("../src/matchers.ts");
  assert.equal(d("2026-12-18", "2026-13-01"), false);
  assert.equal(z("2026-12-18", "2026-13-01T10:00:00Z"), false);
});

test("matcher PlainTime", async () => {
  const { PlainTime: t } = await import("../src/matchers.ts");
  const yes: [string, string][] = [
    ["10", "10:30"], ["10:30", "10:30:00"], ["10:30", "T10:30"], ["10:30:15.5", "10:30:15.500"],
    ["10:30", "2026-12-18T10:30:00-03:00[America/Santiago]"],
    ["09:00..17:00", "12:00"], ["09:00..17:00", "17:00"], ["22:00..06:00", "23:30"], ["22:00..06:00", "05:59"],
    [">10:00", "10:00:01"], [">=10:00", "10:00"], ["<12:00", "11:59:59"], ["<=12:00", "12:00:00"],
  ];
  const no: [string, string][] = [
    ["11", "10:30"], ["10:30", "10:31"], ["09:00..17:00", "17:00:01"], ["22:00..06:00", "12:00"],
    [">10:00", "10:00"], ["24:00", "10:00"], ["10:00", "25:00"], ["10:00", "2026-12-18"],
    ["10:30", "2026-12-18T10:30:00Z"], ["10:00", "no es hora"], [">basura", "10:00"],
  ];
  for (const [p, v] of yes) assert.equal(t(p, v), true, `${p} · ${v}`);
  for (const [p, v] of no) assert.equal(t(p, v), false, `${p} · ${v}`);
});

test("matcher PlainZoned: extrae la zona del value y la compara", async () => {
  const { PlainZoned: z } = await import("../src/matchers.ts");
  const stgo = "2026-12-18T23:30:00-03:00[America/Santiago]";
  const yes: [string, string][] = [
    ["America/Santiago", stgo], ["america/santiago", stgo], ["America/Santiago", "America/Santiago"],
    ["-03:00", stgo], ["-03:00", "2026-12-18T10:00:00-03:00"], ["-0300", "2026-12-18T10:00:00-03:00"], ["-03", "-03:00"],
    ["Z", "2026-12-18T10:00:00Z"], ["+00:00", "2026-12-18T10:00:00Z"], ["UTC", "2026-12-18T10:00:00Z[UTC]"], ["UTC", "2026-12-18T10:00:00Z"], ["utc", "2026-12-18T10:00:00+00:00"], ["UTC", "UTC"], ["Z", "UTC"], ["+00:00", "utc"],
    ["Asia/Tokyo", "2026-12-19T11:30:00+09:00[Asia/Tokyo]"], ["+09:00", "2026-12-19T11:30:00+09:00[Asia/Tokyo]"],
  ];
  const no: [string, string][] = [
    ["America/Santiago", "2026-12-18T23:30:00-03:00"], // el offset no basta para una zona IANA
    ["America/Santiago", "2026-12-18T23:30:00-03:00[America/Sao_Paulo]"], ["America/Santiago", "Asia/Tokyo"],
    ["-03:00", "2026-12-19T02:30:00Z"], ["-04:00", stgo], ["Z", stgo],
    ["America/Santiago", "2026-12-18T23:30:00"], ["America/Santiago", "2026-12-18"], ["-03:00", "no es zona"], ["UTC", stgo], ["UTC", "2026-12-18T10:00:00"],
    ["Mars/Olympus", "2026-12-18T10:00:00-03:00[Mars/Olympus]"], ["no es zona", stgo], ["-25:00", "2026-12-18T10:00:00-25:00"],
  ];
  for (const [p, v] of yes) assert.equal(z(p, v), true, `${p} · ${v}`);
  for (const [p, v] of no) assert.equal(z(p, v), false, `${p} · ${v}`);
});

const propiedad = (key: string, operation = "push") => ({ key, operation });
const doc = (...dimensions: any[]): any => ({ kind: "json-variants/dimensions", id: "d", dimensions });
const extras = { key: "extras", label: "Extras", min: 0, max: 3, options: [{ value: "a" }, { value: "b" }, { value: "c" }] };
const entidad = (defaults: any, overrides: any[] = []): any => ({ kind: "json-variants/entity", id: "e", dimensions: "d", defaults, overrides });

test("push: el resultado siempre es una lista", () => {
  const D = doc(extras, propiedad("p"));
  assert.deepEqual(resolve(entidad({ p: 0 }), D), { p: [0] });
  assert.deepEqual(resolve(entidad({ p: [] }), D), { p: [] });
  assert.deepEqual(resolve(entidad({ p: null }), D), { p: [null] });
  assert.deepEqual(resolve(entidad({}), D), { p: [] });
});

test("push: una lista agrega sus elementos y un objeto se agrega entero", () => {
  const D = doc(extras, propiedad("p"));
  const e = entidad({ p: 0 }, [
    { when: { extras: "a" }, values: { p: [1, 2] } },
    { when: { extras: "b" }, values: { p: { monto: 3 } } },
  ]);
  assert.deepEqual(resolve(e, D, { extras: ["b", "a"] }).p, [0, 1, 2, { monto: 3 }]);
});

test("push: agrega en el orden de la lista, y un override posterior no reemplaza al anterior", () => {
  const talla = { key: "talla", label: "Talla", min: 0, max: 1, options: [{ value: "L" }] };
  const e = entidad({ p: 0 }, [
    { when: { extras: "a", talla: "L" }, values: { p: 1 } },
    { when: { extras: "a" }, values: { p: 2 } },
  ]);
  assert.deepEqual(resolve(e, doc(extras, talla, propiedad("p")), { extras: ["a"], talla: ["L"] }).p, [0, 1, 2]);
});

test("operation override es lo mismo que no declarar la propiedad", () => {
  const e = entidad({ p: 0 }, [{ when: { extras: "a" }, values: { p: 1 } }]);
  assert.equal(resolve(e, doc(extras, propiedad("p", "override")), { extras: ["a"] }).p, 1);
  assert.equal(resolve(e, doc(extras), { extras: ["a"] }).p, 1);
});

test("una dimensión de propiedad no se elige ni aparece en la selección", () => {
  const r = override(entidad({ p: 0 }), doc(extras, propiedad("p")), { p: ["x"], otra: ["y"] });
  assert.deepEqual(r.selection, { extras: [] });
  assert.equal(r.complete, true);
});

test("sin dimensions, la selección se usa tal cual y todo se sobrescribe", () => {
  const e: any = {
    kind: "json-variants/entity", id: "e", defaults: { p: 0 },
    overrides: [{ when: { x: "a" }, values: { p: 1 } }, { when: { x: "b" }, values: { p: 2 } }],
  };
  const r = override(e, undefined, { x: ["a", "b"], libre: ["z"] });
  assert.equal(r.values.p, 2);
  assert.deepEqual(r.selection, { x: ["a", "b"], libre: ["z"] });
  assert.equal(r.complete, true);
  assert.deepEqual(override(e).values, { p: 0 });
});

test("el trace muestra la conversión a lista y cada valor agregado", () => {
  const e = entidad({ p: 0 }, [{ when: { extras: "a" }, values: { p: 5 } }]);
  const { trace } = override(e, doc(extras, propiedad("p")), { extras: ["a"] });
  assert.deepEqual(trace.map((t) => t.step), ["selection", "defaults", "list", "push"]);
  assert.deepEqual(trace.at(-1), { step: "push", key: "p", when: { extras: "a" }, index: 0, operand: 5, from: [0], to: [0, 5] });
});

test("nombres como constructor o __proto__ son claves comunes", () => {
  for (const k of ["__proto__", "constructor", "toString"]) {
    const dim = { key: k, label: k, min: 0, max: 1, options: [{ value: "a" }] };
    const e = JSON.parse(`{"kind":"json-variants/entity","id":"e","dimensions":"d","defaults":{"${k}":1,"p":0},
      "overrides":[{"when":{"${k}":"a"},"values":{"${k}":2,"p":9}}]}`);
    assert.equal(resolve(e, doc(dim)).p, 0, k);
    const r = override(e, doc(dim), JSON.parse(`{"${k}":["a"]}`));
    assert.equal(Object.getOwnPropertyDescriptor(r.values, k)?.value, 2, k);
    assert.equal(r.values.p, 9, k);
    assert.equal(Object.getPrototypeOf(r.values), Object.prototype, k);
    assert.deepEqual(Object.getOwnPropertyDescriptor(override(e, doc(propiedad(k))).values, k)?.value, [1], k);
  }
});

test("override.matchers: son los matchers por nombre y sirven como type", () => {
  assert.equal(override.matchers.literal("a", "a"), true);
  assert.equal(override.matchers.locale("es", "es-CL"), true);
  const b: any = { kind: "json-variants/dimensions", id: "lb", dimensions: [{ key: "idioma", type: override.matchers.locale, min: 1, max: 1, options: [{ value: "es" }] }] };
  const e: any = { kind: "json-variants/entity", id: "l", dimensions: "lb", defaults: { t: "hola" }, overrides: [{ when: { idioma: "es" }, values: { t: "ok" } }] };
  assert.equal(override(e, b, { idioma: ["es-CL"] }).values.t, "ok");
});

test("rechaza los kind anteriores a JSON Variants", () => {
  const old = (kind: string) => ({ kind, id: "x", defaults: {}, dimensions: [] }) as any;
  assert.throws(() => override(old("override/entity")), /json-variants\/entity/);
  const entity = { kind: "json-variants/entity", id: "x", dimensions: "x", defaults: {} } as const;
  assert.throws(() => override(entity, old("override/dimensions")), /json-variants\/dimensions/);
});

const parche = (defaults: any, ...patches: any[]) =>
  resolve(
    entidad(defaults, patches.map((p) => ({ when: { extras: "a" }, values: { p } }))),
    doc(extras, propiedad("p", "merge")),
    { extras: ["a"] },
  );

test("merge: null elimina el campo", () => {
  assert.deepEqual(parche({ p: { a: "b" } }, { a: null }), { p: {} });
});

// Apéndice A de la RFC 7396: [original, parche, resultado].
test("merge: sigue los ejemplos de JSON Merge Patch", () => {
  const casos: [any, any, any][] = [
    [{ a: "b" }, { a: "c" }, { a: "c" }],
    [{ a: "b" }, { b: "c" }, { a: "b", b: "c" }],
    [{ a: "b" }, { a: null }, {}],
    [{ a: "b", b: "c" }, { a: null }, { b: "c" }],
    [{ a: ["b"] }, { a: "c" }, { a: "c" }],
    [{ a: "c" }, { a: ["b"] }, { a: ["b"] }],
    [{ a: { b: "c" } }, { a: { b: "d", c: null } }, { a: { b: "d" } }],
    [{ a: [{ b: "c" }] }, { a: [1] }, { a: [1] }],
    [["a", "b"], ["c", "d"], ["c", "d"]],
    [{ a: "b" }, ["c"], ["c"]],
    [{ a: "foo" }, null, null],
    [{ a: "foo" }, "bar", "bar"],
    [{ e: null }, { a: 1 }, { e: null, a: 1 }],
    [[1, 2], { a: "b", c: null }, { a: "b" }],
    [{}, { a: { bb: { ccc: null } } }, { a: { bb: {} } }],
  ];
  for (const [original, patch, result] of casos) {
    assert.deepEqual(parche({ p: original }, patch), { p: result }, JSON.stringify([original, patch]));
  }
});

test("merge: los parches se aplican en el orden de la lista, sin tocar los documentos", () => {
  const defaults = { p: { a: 1, b: { c: 2 } } };
  assert.deepEqual(parche(defaults, { a: null, b: { d: 3 } }, { a: 4 }).p, { a: 4, b: { c: 2, d: 3 } });
  assert.deepEqual(defaults, { p: { a: 1, b: { c: 2 } } });
});

test("merge: una propiedad que no está en defaults parte vacía, y sin coincidencias no cambia", () => {
  assert.deepEqual(parche({}, { a: 1, b: null }), { p: { a: 1 } });
  assert.deepEqual(resolve(entidad({ p: { a: null } }), doc(extras, propiedad("p", "merge"))), { p: { a: null } });
});

test("merge: __proto__ es una clave común y el trace nombra la operación", () => {
  const p = parche({ p: {} }, JSON.parse('{"__proto__":{"x":1}}')).p;
  assert.deepEqual(Object.keys(p), ["__proto__"]);
  assert.equal(Object.getPrototypeOf(p), Object.prototype);
  const e = entidad({ p: { a: "b" } }, [{ when: { extras: "a" }, values: { p: { a: null } } }]);
  const { trace } = override(e, doc(extras, propiedad("p", "merge")), { extras: ["a"] });
  assert.deepEqual(trace.at(-1), { step: "merge", key: "p", when: { extras: "a" }, index: 0, operand: { a: null }, from: { a: "b" }, to: {} });
});

test("min y max son opcionales y valen 1 por defecto", () => {
  const d = doc({ key: "color", label: "Color", options: [{ value: "a" }, { value: "b" }] });
  const e = entidad({});
  assert.deepEqual(override(e, d, {}).incomplete, ["color"]);
  assert.equal(override(e, d, { color: ["a"] }).complete, true);
  assert.deepEqual(override(e, d, { color: ["a", "b"] }).diagnostics.map((x) => x.code), ["max-exceeded"]);
});
