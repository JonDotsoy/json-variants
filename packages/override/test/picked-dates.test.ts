// Verifica, de punta a punta con override(), que `picked` acepta varios formatos de fecha
// en cada type temporal: la opción debe validar y el `when` debe coincidir.
import { test } from "node:test";
import assert from "node:assert/strict";
import { override } from "../src/override.ts";

/** Comportamiento con una dimensión de `type`, y una entidad que cambia `t` según el `when`. */
function setup(type: string, option: string, when: string) {
  const behavior: any = {
    kind: "override/behavior",
    id: "fechas",
    dimensions: [{ key: "f", behavior: "override", type, min: 1, max: 1, options: [{ value: option }] }],
  };
  const entity: any = {
    kind: "override/entity",
    id: "e",
    behavior: "fechas",
    defaults: { t: "defecto" },
    overrides: [{ when: { f: when }, values: { t: "coincide" } }],
  };
  return (picked: string) => override(entity, behavior, { f: [picked] });
}

type Case = { type: string; option: string; when: string; match: string[]; miss: string[] };

const cases: Case[] = [
  {
    type: "PlainDate",
    option: "2026",
    when: "2026-12-18",
    match: [
      "2026-12-18", "2026-12-18T00:00", "2026-12-18T10:30:00", "2026-12-18 08:00", "2026-12-18T10:30:00.123456789",
      "2026-12-18T10:30:00-03:00", "2026-12-18T23:30:00-03:00[America/Santiago]",
    ],
    miss: ["2026-12-19", "2026-12-17T23:59:59", "2026-12-18T10:30:00Z", "2026-13-18", "18/12/2026", "no es fecha", ""],
  },
  {
    type: "PlainDateTime",
    option: "2026",
    when: "2026-12-18T10:30",
    match: ["2026-12-18T10:30", "2026-12-18T10:30:00", "2026-12-18 10:30:00.000", "2026-12-18T10:30:00-03:00[America/Santiago]"],
    miss: ["2026-12-18", "2026-12-18T10:31", "2026-12-18T10:30:00Z", "2026-12-18T25:00", "10:30"],
  },
  {
    type: "ZonedDateTime",
    option: "2026",
    when: "2026-12-19T02:30:00Z",
    match: [
      "2026-12-18T23:30:00-03:00", "2026-12-18T23:30:00-03:00[America/Santiago]", "2026-12-19T02:30:00Z",
      "2026-12-19T11:30:00+09:00[Asia/Tokyo]", "2026-12-18 23:30:00-0300",
    ],
    miss: ["2026-12-18T23:30:00", "2026-12-18", "2026-12-18T23:31:00-03:00", "2026-12-19T02:30:00", "no es fecha"],
  },
  {
    type: "PlainZoned",
    option: "America/Santiago",
    when: "America/Santiago",
    match: ["2026-12-18T23:30:00-03:00[America/Santiago]", "2026-12-18T10:00:00-03:00[america/santiago]", "America/Santiago"],
    miss: ["2026-12-18T23:30:00-03:00", "2026-12-19T11:30:00+09:00[Asia/Tokyo]", "2026-12-18", "no es zona"],
  },
  {
    type: "PlainYearMonth",
    option: "2026",
    when: "2026-12",
    match: ["2026-12", "2026-12-18", "2026-12-31T23:59:59", "2026-12-18 08:00", "2026-12-18T10:00:00-03:00[America/Santiago]"],
    miss: ["2026-11", "2027-12", "2026-13", "2026-12-18T10:00:00Z", "diciembre 2026"],
  },
  {
    type: "PlainMonthDay",
    option: "12",
    when: "12-18",
    match: ["12-18", "--12-18", "2026-12-18", "1999-12-18T10:00:00", "2026-12-18T10:00:00-03:00[America/Santiago]"],
    miss: ["12-19", "11-18", "13-18", "2026-12-18T10:00:00Z", "18-12"],
  },
  {
    type: "PlainTime",
    option: "10",
    when: "10:30",
    match: ["10:30", "10:30:00", "T10:30", "10:30:00.000", "2026-12-18T10:30:00", "2026-12-18 10:30:00-03:00[America/Santiago]"],
    miss: ["10:31", "10:30:01", "2026-12-18", "2026-12-18T10:30:00Z", "25:00", "10h30"],
  },
];

for (const c of cases) {
  test(`picked con distintos formatos: ${c.type}`, () => {
    const run = setup(c.type, c.option, c.when);
    for (const picked of c.match) {
      const r = run(picked);
      assert.equal(r.values.t, "coincide", `${c.type}: ${JSON.stringify(picked)} debería coincidir con ${c.when}`);
      assert.equal(r.complete, true, `${c.type}: ${JSON.stringify(picked)} debería ser una opción válida`);
      assert.deepEqual(r.selection.f, [picked], "selection conserva lo elegido tal cual");
    }
    for (const picked of c.miss) {
      assert.equal(run(picked).values.t, "defecto", `${c.type}: ${JSON.stringify(picked)} no debería coincidir con ${c.when}`);
    }
  });
}

test("picked inválido para el type deja la dimensión incompleta", () => {
  const r = setup("PlainDate", "2026", "2026-12-18")("no es fecha");
  assert.equal(r.complete, false);
  assert.deepEqual(r.incomplete, ["f"]);
  assert.equal(r.trace[0].step === "selection" && r.trace[0].discarded[0].reason, "unknown");
});

test("la misma fecha elegida en formatos distintos da el mismo resultado", () => {
  const run = setup("PlainDate", "2026", "2026-12");
  const formats = ["2026-12-18", "2026-12-18T10:00", "2026-12-18 10:00:00", "2026-12-18T10:00:00-03:00[America/Santiago]"];
  assert.equal(new Set(formats.map((f) => run(f).values.t)).size, 1);
});
