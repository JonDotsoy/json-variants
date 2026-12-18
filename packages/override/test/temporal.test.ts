// Lo que aporta Temporal (temporal-polyfill) a los matchers de fecha y hora.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as m from "../src/matchers.ts";

test("precisión de nanosegundos", () => {
  assert.equal(m.PlainTime("10:30:15.123456789", "10:30:15.123456789"), true);
  assert.equal(m.PlainTime("10:30:15.123456789", "10:30:15.123456788"), false);
  assert.equal(m.PlainTime(">10:30:15.123456788", "10:30:15.123456789"), true);
  assert.equal(m.PlainDateTime(">=2026-12-18T10:00:00.000000002", "2026-12-18T10:00:00.000000001"), false);
  assert.equal(m.ZonedDateTime("2026-12-18T10:00:00.000000001Z", "2026-12-18T07:00:00.000000001-03:00"), true);
  assert.equal(m.ZonedDateTime("2026-12-18T10:00:00.000000001Z", "2026-12-18T10:00:00.000000002Z"), false);
  assert.equal(m.ZonedDateTime(">2026-12-18T10:00:00.000000001Z", "2026-12-18T10:00:00.000000002Z"), true);
});

test("el calendario es el de Temporal: fechas inexistentes nunca coinciden", () => {
  for (const bad of ["2026-02-30", "2026-13-01", "2026-04-31", "2025-02-29"]) {
    assert.equal(m.PlainDate("2026", bad), false, bad);
  }
  assert.equal(m.PlainDate("2024-02-29", "2024-02-29"), true, "bisiesto");
  assert.equal(m.PlainMonthDay("02-29", "02-29"), true);
  assert.equal(m.PlainMonthDay("02-30", "02-28"), false);
  assert.equal(m.PlainYearMonth("2026-12", "2026-13"), false);
});

test("ZonedDateTime valida que el offset corresponda a la zona", () => {
  const ok = "2026-12-18T23:30:00-03:00[America/Santiago]";
  const mal = "2026-12-18T23:30:00-04:00[America/Santiago]"; // en diciembre Santiago está en -03:00
  assert.equal(m.ZonedDateTime("2026-12-18", ok), true);
  assert.equal(m.ZonedDateTime("2026-12-18", mal), false);
  assert.equal(m.PlainZoned("America/Santiago", ok), true);
  assert.equal(m.PlainZoned("America/Santiago", mal), false);
  // en invierno sí es -04:00
  assert.equal(m.PlainZoned("America/Santiago", "2026-07-01T12:00:00-04:00[America/Santiago]"), true);
});

test("PlainZoned valida la zona con Temporal", () => {
  assert.equal(m.PlainZoned("america/santiago", "2026-12-18T10:00:00-03:00[America/Santiago]"), true);
  assert.equal(m.PlainZoned("Mars/Olympus", "Mars/Olympus"), false);
  assert.equal(m.PlainZoned("-03:00", "2026-12-18T10:00:00-03:00"), true);
});

test("Z y offsets en los tipos Plain: Z es inválido, el offset se ignora", () => {
  for (const [name, f] of [["PlainDate", m.PlainDate], ["PlainDateTime", m.PlainDateTime]] as const) {
    assert.equal(f("2026-12-18", "2026-12-18T10:00:00Z"), false, `${name} con Z`);
    assert.equal(f("2026-12-18", "2026-12-18T10:00:00-03:00"), true, `${name} con offset`);
  }
  assert.equal(m.PlainTime("10:00", "10:00:00Z"), false);
});
