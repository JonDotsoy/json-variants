// Lógica en el pattern de los matchers incluidos: `||` es OR y un espacio es AND (AND antes que OR).
import { test } from "node:test";
import assert from "node:assert/strict";
import { override } from "../src/override.ts";
import * as m from "../src/matchers.ts";

const stgo = "2026-12-18T23:30:00-03:00[America/Santiago]";

type Case = [string, m.Matcher, string, string[], string[]];

const or: Case[] = [
  ["literal", m.literal, "1 || 2", ["1", "2"], ["3", "12"]],
  ["literal sin espacios", m.literal, "POL||CAM||ABR", ["POL", "CAM", "ABR"], ["POLERA", ""]],
  ["locale", m.locale, "es || en-US", ["es-CL", "es", "en-US"], ["en-GB", "fr"]],
  ["PlainDate", m.PlainDate, "2026-12-18 || 2027", ["2026-12-18T10:00", "2027-03-01"], ["2026-12-19", "2028-01-01"]],
  ["PlainDate con rangos y operadores", m.PlainDate, "2026-01-01..2026-01-31 || >=2026-12-01", ["2026-01-15", "2026-12-18"], ["2026-06-01"]],
  ["PlainDateTime", m.PlainDateTime, "2026-12-18T10:30 || 2026-11", ["2026-12-18T10:30:00", "2026-11-05"], ["2026-12-18T10:31", "2026-10-01"]],
  ["ZonedDateTime", m.ZonedDateTime, "2026-12-19 || 2026-12-18", [stgo, "2026-12-19T01:00:00+09:00"], ["2026-12-17T10:00:00-03:00"]],
  ["PlainYearMonth", m.PlainYearMonth, "2026-12 || 2027-01..2027-03", ["2026-12-18", "2027-02"], ["2026-11", "2027-04"]],
  ["PlainMonthDay", m.PlainMonthDay, "12-25 || 01-01 || 07", ["12-25", "--01-01", "2026-07-14"], ["12-24", "08-01"]],
  ["PlainTime", m.PlainTime, "09:00..12:00 || 22", ["10:00", "22:45"], ["13:00", "21:59"]],
  ["PlainZoned", m.PlainZoned, "America/Santiago || Asia/Tokyo || Z", [stgo, "2026-12-19T11:30:00+09:00[Asia/Tokyo]", "2026-12-18T10:00:00Z"], ["2026-12-18T10:00:00-03:00"]],
];

const and: Case[] = [
  ["PlainDate: rango con dos operadores", m.PlainDate, ">=2026-01-01 <=2026-12-31", ["2026-01-01", "2026-06-15", "2026-12-31T23:00"], ["2025-12-31", "2027-01-01"]],
  ["PlainDate: operador y parcial", m.PlainDate, ">2026-12-01 2026", ["2026-12-18"], ["2026-11-30", "2027-01-05"]],
  ["PlainDateTime", m.PlainDateTime, ">=2026-12-18T09:00 <2026-12-18T17:00", ["2026-12-18T09:00", "2026-12-18T16:59:59"], ["2026-12-18T08:59", "2026-12-18T17:00"]],
  ["PlainTime", m.PlainTime, ">=09:00 <18:00", ["09:00", "17:59"], ["08:59", "18:00"]],
  ["PlainYearMonth", m.PlainYearMonth, ">=2026-03 <=2026-09", ["2026-03", "2026-09"], ["2026-02", "2026-10"]],
  ["PlainMonthDay", m.PlainMonthDay, ">=03-01 <=05-31", ["03-01", "05-31"], ["02-28", "06-01"]],
  ["ZonedDateTime", m.ZonedDateTime, ">=2026-12-19T00:00:00Z <2026-12-19T12:00:00Z", [stgo], ["2026-12-19T12:00:00Z", "2026-12-18T10:00:00Z"]],
  ["locale", m.locale, "es es-CL", ["es-CL"], ["es", "es-MX"]],
  ["literal: AND de textos distintos nunca coincide", m.literal, "a b", [], ["a", "b"]],
];

const mixed: Case[] = [
  ["AND antes que OR", m.PlainDate, ">=2026-01-01 <=2026-01-31 || 2027", ["2026-01-15", "2027-06-01"], ["2026-02-01", "2025-01-15"]],
  ["varios AND con OR", m.PlainTime, ">=06:00 <09:00 || >=18:00 <22:00", ["07:00", "20:00"], ["12:00", "23:00", "05:59"]],
];

for (const [name, matcher, pattern, yes, no] of [...or, ...and, ...mixed]) {
  test(`lógica: ${name}`, () => {
    for (const v of yes) assert.equal(matcher(pattern, v), true, `${pattern} · ${v}`);
    for (const v of no) assert.equal(matcher(pattern, v), false, `${pattern} · ${v}`);
  });
}

test("lógica: bordes", () => {
  assert.equal(m.literal("1 ||", "1"), true, "término vacío se descarta");
  assert.equal(m.literal("|| 1", ""), false);
  assert.equal(m.literal("1 | 2", "1"), false, "un solo | ya no es OR");
  assert.equal(m.literal("1 | 2", "1 | 2"), true, "pero el pattern entero sigue valiendo");
  assert.equal(m.literal("Talla grande", "Talla grande"), true, "un literal con espacios coincide entero");
  assert.equal(m.PlainDate("2026 || no es fecha", "2026-12-18"), true, "un término inválido no rompe a los demás");
  assert.equal(m.PlainDate("no es fecha || tampoco", "2026-12-18"), false);
  assert.equal(m.PlainDate(">= 2026-12-18", "2026-12-18"), true, "espacio entre operador y valor");
  assert.equal(m.PlainDateTime("2026-12-18 10:30", "2026-12-18T10:30:00"), true, "fecha y hora con espacio");
  assert.equal(m.PlainDateTime("2026-12-18 10:30 || 2027", "2026-12-18T10:30:00"), true, "idem dentro de un OR");
  assert.equal(m.PlainDateTime(">=2026-12-18 09:00 <2026-12-18 17:00", "2026-12-18T10:00"), true, "idem dentro de un AND");
});

test("un matcher propio recibe el pattern tal cual", () => {
  const seen: string[] = [];
  const b: any = { kind: "override/behavior", id: "x", dimensions: [{ key: "k", behavior: "override", min: 1, max: 1, options: [{ value: "a || b c" }], type: (p: string, v: string) => (seen.push(p), p === v) }] };
  const e: any = { kind: "override/entity", id: "e", behavior: "x", defaults: {} };
  override(e, b, { k: ["a || b c"] });
  assert.ok(seen.length > 0 && seen.every((p) => p === "a || b c"));
  const withLogic = m.withLogic((p, v) => p === v);
  assert.equal(withLogic("a || b", "b"), true, "withLogic se la da a un matcher propio");
});

test("override(): option y when con OR y AND, con picked en varios formatos", () => {
  const behavior: any = {
    kind: "override/behavior", id: "f",
    dimensions: [{ key: "d", behavior: "override", type: "PlainDate", min: 1, max: 1, options: [{ value: "2026 || 2027" }] }],
  };
  const entity: any = {
    kind: "override/entity", id: "e", behavior: "f", defaults: { t: "defecto" },
    overrides: [
      { when: { d: "2026-12-24 || 2026-12-31" }, values: { t: "fiesta" } },
      { when: { d: ">=2026-07-01 <=2026-07-15" }, values: { t: "vacaciones" } },
    ],
  };
  const run = (d: string) => override(entity, behavior, { d: [d] });
  for (const d of ["2026-12-24", "2026-12-31T20:00:00", "2026-12-31 20:00-03:00[America/Santiago]"]) {
    const r = run(d);
    assert.equal(r.complete, true, d);
    assert.equal(r.values.t, "fiesta", d);
  }
  assert.equal(run("2026-07-10T09:00:00").values.t, "vacaciones");
  assert.equal(run("2026-07-16").values.t, "defecto");
  assert.equal(run("2026-12-25").values.t, "defecto");
  assert.equal(run("2028-01-01").complete, false, "fuera de las opciones");

  const loc: any = { kind: "override/behavior", id: "l", dimensions: [{ key: "i", behavior: "override", type: "locale", min: 1, max: 1, options: [{ value: "es || en" }] }] };
  const ent: any = { kind: "override/entity", id: "e", behavior: "l", defaults: { t: "?" }, overrides: [{ when: { i: "es-MX || es-CL" }, values: { t: "latam" } }] };
  assert.equal(override(ent, loc, { i: ["es-CL"] }).values.t, "latam");
  assert.equal(override(ent, loc, { i: ["es-ES"] }).values.t, "?");
});
