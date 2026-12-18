// type "semver": el valor es una versión y el pattern un rango de semver.
import { test } from "node:test";
import assert from "node:assert/strict";
import { override } from "../src/override.ts";
import * as m from "../src/matchers.ts";

const cases: [string, string[], string[]][] = [
  ["1.2.3", ["1.2.3", "v1.2.3", "1.2.3+build.5"], ["1.2.4", "1.2.3-beta.1"]],
  [">=1.2.3", ["1.2.3", "1.10.0", "2.0.0"], ["1.2.2", "0.9.9"]],
  [">1.2.3 <2.0.0", ["1.2.4", "1.99.99"], ["1.2.3", "2.0.0"]],
  ["^1.2.3", ["1.2.3", "1.9.9"], ["1.2.2", "2.0.0"]],
  ["^0.2.3", ["0.2.3", "0.2.9"], ["0.3.0"]],
  ["~1.2.3", ["1.2.3", "1.2.9"], ["1.3.0"]],
  ["1.x", ["1.0.0", "1.9.9"], ["2.0.0", "0.9.0"]],
  ["1.2.*", ["1.2.0", "1.2.9"], ["1.3.0"]],
  ["1.2.3 - 2.3.4", ["1.2.3", "2.0.0", "2.3.4"], ["1.2.2", "2.3.5"]],
  ["1.x || >=3.0.0 <3.5.0", ["1.4.0", "3.0.0", "3.4.9"], ["2.0.0", "3.5.0"]],
  ["*", ["0.0.1", "99.0.0"], []],
  [">=1.2.3-alpha", ["1.2.3-beta.1", "1.2.3", "1.3.0"], ["1.2.2"]],
];

for (const [range, yes, no] of cases) {
  test(`semver: ${range}`, () => {
    for (const v of yes) assert.equal(m.semver(range, v), true, `${range} · ${v}`);
    for (const v of no) assert.equal(m.semver(range, v), false, `${range} · ${v}`);
  });
}

test("semver: valores y rangos inválidos nunca coinciden", () => {
  for (const v of ["", "1.2", "1", "a.b.c", "1.2.3.4", "no es versión", "01.2.3"]) {
    assert.equal(m.semver("*", v), false, JSON.stringify(v));
  }
  for (const r of ["", "no es rango", ">=", "1.2.3.4", "^"]) {
    assert.equal(m.semver(r, "1.2.3"), false, JSON.stringify(r));
  }
});

test("semver: un prerelease solo coincide con rangos que lo nombran", () => {
  assert.equal(m.semver("^1.0.0", "1.2.3-beta.1"), false);
  assert.equal(m.semver("*", "1.0.0-rc.1"), false);
  assert.equal(m.semver(">=1.2.3-beta.0 <1.2.3", "1.2.3-beta.1"), true);
});

test("override(): type semver en option y when", () => {
  const behavior: any = {
    kind: "override/behavior", id: "v",
    dimensions: [{ key: "version", behavior: "override", type: "semver", min: 1, max: 1, options: [{ value: ">=1.0.0" }] }],
  };
  const entity: any = {
    kind: "override/entity", id: "e", behavior: "v", defaults: { t: "base" },
    overrides: [
      { when: { version: "^1.0.0" }, values: { t: "v1" } },
      { when: { version: ">=2.0.0 <3.0.0 || 4.x" }, values: { t: "v2 o v4" } },
    ],
  };
  const run = (v: string) => override(entity, behavior, { version: [v] });
  assert.equal(run("1.5.0").values.t, "v1");
  assert.equal(run("v2.1.0").values.t, "v2 o v4");
  assert.equal(run("4.0.1").values.t, "v2 o v4");
  assert.equal(run("3.0.0").values.t, "base");
  assert.equal(run("0.9.0").complete, false, "fuera de las opciones");
  assert.equal(run("no es versión").complete, false);
});
