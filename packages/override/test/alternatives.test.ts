// Grupos "or" con `|` en el pattern, en todos los matchers incluidos.
import { test } from "node:test";
import assert from "node:assert/strict";
import { override } from "../src/override.ts";
import * as m from "../src/matchers.ts";

const stgo = "2026-12-18T23:30:00-03:00[America/Santiago]";

const cases: [string, m.Matcher, string, string[], string[]][] = [
  ["literal", m.literal, "1 | 2", ["1", "2"], ["3", "1 ", "12"]],
  ["literal sin espacios", m.literal, "POL|CAM|ABR", ["POL", "CAM", "ABR"], ["POLERA", ""]],
  ["locale", m.locale, "es | en-US", ["es-CL", "es", "en-US"], ["en-GB", "fr"]],
  ["PlainDate", m.PlainDate, "2026-12-18 | 2027", ["2026-12-18T10:00", "2027-03-01"], ["2026-12-19", "2028-01-01"]],
  ["PlainDate con rangos y operadores", m.PlainDate, "2026-01-01..2026-01-31 | >=2026-12-01", ["2026-01-15", "2026-12-18"], ["2026-06-01"]],
  ["PlainDateTime", m.PlainDateTime, "2026-12-18T10:30 | 2026-11", ["2026-12-18T10:30:00", "2026-11-05"], ["2026-12-18T10:31", "2026-10-01"]],
  ["ZonedDateTime", m.ZonedDateTime, "2026-12-19 | 2026-12-18", [stgo, "2026-12-19T01:00:00+09:00"], ["2026-12-17T10:00:00-03:00"]],
  ["PlainYearMonth", m.PlainYearMonth, "2026-12 | 2027-01..2027-03", ["2026-12-18", "2027-02"], ["2026-11", "2027-04"]],
  ["PlainMonthDay", m.PlainMonthDay, "12-25 | 01-01 | 07", ["12-25", "--01-01", "2026-07-14"], ["12-24", "08-01"]],
  ["PlainTime", m.PlainTime, "09:00..12:00 | 22", ["10:00", "22:45"], ["13:00", "21:59"]],
  ["PlainZoned", m.PlainZoned, "America/Santiago | Asia/Tokyo | Z", [stgo, "2026-12-19T11:30:00+09:00[Asia/Tokyo]", "2026-12-18T10:00:00Z"], ["2026-12-18T10:00:00-03:00"]],
];

for (const [name, matcher, pattern, yes, no] of cases) {
  test(`alternativas con |: ${name}`, () => {
    for (const v of yes) assert.equal(matcher(pattern, v), true, `${pattern} · ${v}`);
    for (const v of no) assert.equal(matcher(pattern, v), false, `${pattern} · ${v}`);
  });
}

test("alternativas: bordes", () => {
  assert.equal(m.literal("1 |", "1"), true, "alternativa vacía se descarta");
  assert.equal(m.literal("| 1", ""), false, "un valor vacío no coincide con una alternativa vacía");
  assert.equal(m.literal("a|b", "a|b"), true, "el pattern entero también vale");
  assert.equal(m.PlainDate("2026 | no es fecha", "2026-12-18"), true, "una alternativa inválida no rompe a las demás");
  assert.equal(m.PlainDate("no es fecha | tampoco", "2026-12-18"), false);
});

test("un matcher propio recibe el pattern con los | intactos", () => {
  const seen: string[] = [];
  const b: any = { kind: "override/behavior", id: "x", dimensions: [{ key: "k", behavior: "override", min: 1, max: 1, options: [{ value: "a | b" }], type: (p: string, v: string) => (seen.push(p), p === v) }] };
  const e: any = { kind: "override/entity", id: "e", behavior: "x", defaults: {} };
  override(e, b, { k: ["a | b"] });
  assert.ok(seen.length > 0 && seen.every((p) => p === "a | b"));
});

test("override(): option y when con alternativas, con picked en varios formatos", () => {
  const behavior: any = {
    kind: "override/behavior", id: "f",
    dimensions: [{ key: "d", behavior: "override", type: "PlainDate", min: 1, max: 1, options: [{ value: "2026 | 2027" }] }],
  };
  const entity: any = {
    kind: "override/entity", id: "e", behavior: "f", defaults: { t: "defecto" },
    overrides: [{ when: { d: "2026-12-24 | 2026-12-31" }, values: { t: "fiesta" } }],
  };
  const run = (d: string) => override(entity, behavior, { d: [d] });
  for (const d of ["2026-12-24", "2026-12-31T20:00:00", "2026-12-31 20:00-03:00[America/Santiago]"]) {
    const r = run(d);
    assert.equal(r.complete, true, d);
    assert.equal(r.values.t, "fiesta", d);
  }
  assert.equal(run("2026-12-25").values.t, "defecto");
  assert.equal(run("2027-12-24").values.t, "defecto");
  assert.equal(run("2028-01-01").complete, false, "fuera de las opciones");

  const loc: any = { kind: "override/behavior", id: "l", dimensions: [{ key: "i", behavior: "override", type: "locale", min: 1, max: 1, options: [{ value: "es | en" }] }] };
  const ent: any = { kind: "override/entity", id: "e", behavior: "l", defaults: { t: "?" }, overrides: [{ when: { i: "es-MX | es-CL" }, values: { t: "latam" } }] };
  assert.equal(override(ent, loc, { i: ["es-CL"] }).values.t, "latam");
  assert.equal(override(ent, loc, { i: ["es-ES"] }).values.t, "?");
});
