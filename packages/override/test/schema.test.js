import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  readJSON, listJSON, validateBehavior, validateEntity, behaviorRules, entityRules,
} from "./helpers.js";

const behaviors = listJSON("examples/behaviors").map(readJSON);
const entities = listJSON("examples/entities").map(readJSON);
const clone = (x) => structuredClone(x);
const ropa = () => clone(behaviors.find((b) => b.id === "ropa"));
const polera = () => clone(entities.find((e) => e.id === "polera-basica"));

const errorsOf = (validate, doc) => (validate(doc) ? [] : validate.errors);

describe("ejemplos válidos", () => {
  for (const path of listJSON("examples/behaviors")) {
    test(`comportamiento ${path}`, () => {
      const doc = readJSON(path);
      assert.deepEqual(errorsOf(validateBehavior, doc), []);
      assert.deepEqual(behaviorRules(doc), []);
    });
  }
  for (const path of listJSON("examples/entities")) {
    test(`entidad ${path}`, () => {
      const doc = readJSON(path);
      assert.deepEqual(errorsOf(validateEntity, doc), []);
      assert.deepEqual(entityRules(doc, behaviors), []);
    });
  }
  test("un comportamiento se reutiliza en varias entidades", () => {
    assert.ok(entities.filter((e) => e.behavior === "ropa").length >= 2);
  });
});

describe("schema de comportamiento rechaza documentos inválidos", () => {
  const cases = {
    "sin kind": (b) => { delete b.kind; },
    "kind de entidad": (b) => { b.kind = "override/entity"; },
    "behavior desconocido": (b) => { b.dimensions[0].behavior = "concat"; },
    "clave con espacios": (b) => { b.dimensions[0].key = "mi color"; },
    "clave con tildes": (b) => { b.dimensions[0].options[0].value = "camión"; },
    "max cero": (b) => { b.dimensions[0].max = 0; },
    "min negativo": (b) => { b.dimensions[0].min = -1; },
    "dimensión sin opciones": (b) => { b.dimensions[0].options = []; },
    "available true explícito": (b) => { b.dimensions[0].options[0].available = true; },
    "campo extra": (b) => { b.dimensions[0].precio = 100; },
    "operations en customize": (b) => { b.dimensions[2].operations = { precio: "sum" }; },
    "operación customize por clave": (b) => { b.dimensions[0].operations = { precio: "customize" }; },
  };
  for (const [name, mutate] of Object.entries(cases)) {
    test(name, () => {
      const b = ropa();
      mutate(b);
      assert.equal(validateBehavior(b), false);
    });
  }
});

describe("schema de entidad rechaza documentos inválidos", () => {
  const cases = {
    "sin defaults": (e) => { delete e.defaults; },
    "types ya no existe": (e) => { e.types = { precio: "money" }; },
    "override sin when": (e) => { delete e.overrides[0].when; },
    "when vacío": (e) => { e.overrides[0].when = {}; },
    "values vacío": (e) => { e.overrides[0].values = {}; },
    "when con lista": (e) => { e.overrides[0].when = { talla: ["S", "M"] }; },
    "override con campo extra": (e) => { e.overrides[0].priority = 1; },
    "matches en vez de overrides": (e) => { e.matches = e.overrides; delete e.overrides; },
  };
  for (const [name, mutate] of Object.entries(cases)) {
    test(name, () => {
      const e = polera();
      mutate(e);
      assert.equal(validateEntity(e), false);
    });
  }
});

test("entidad sin behavior es válida", () => {
  const e = polera(); delete e.behavior;
  assert.equal(validateEntity(e), true);
});

describe("reglas entre campos y documentos", () => {
  test("min mayor que max", () => {
    const b = ropa(); b.dimensions[0].min = 2;
    assert.match(behaviorRules(b).join(), /min mayor que max/);
  });
  test("default no disponible", () => {
    const b = ropa(); b.dimensions[1].default = ["XXL"];
    assert.match(behaviorRules(b).join(), /no existe o no está disponible/);
  });
  test("dimensión repetida", () => {
    const b = ropa(); b.dimensions[1].key = "color";
    assert.match(behaviorRules(b).join(), /dimensión repetida/);
  });
  test("comportamiento inexistente", () => {
    const e = polera(); e.behavior = "muebles";
    assert.match(entityRules(e, behaviors).join(), /comportamiento inexistente/);
  });
  test("when con dimensión inexistente", () => {
    const e = polera(); e.overrides[0].when = { manga: "larga" };
    assert.match(entityRules(e, behaviors).join(), /dimensión inexistente/);
  });
  test("when con opción inexistente", () => {
    const e = polera(); e.overrides[0].when = { talla: "XS" };
    assert.match(entityRules(e, behaviors).join(), /opción inexistente/);
  });
  test("when con dimensión customize", () => {
    const e = polera(); e.overrides[0].when = { empaque: "regalo" };
    assert.match(entityRules(e, behaviors).join(), /customize/);
  });
  test("values con clave que no está en defaults", () => {
    const e = polera(); e.overrides[0].values = { descuento: 10 };
    assert.match(entityRules(e, behaviors).join(), /no existe en defaults/);
  });
  test("valor aritmético no numérico", () => {
    const e = clone(entities.find((x) => x.id === "hamburguesa-clasica"));
    e.overrides[1].values.precio = "1290";
    assert.match(entityRules(e, behaviors).join(), /debe ser numérico/);
  });
});

describe("el formato no define los valores", () => {
  test("acepta cualquier valor JSON en defaults y values", () => {
    const e = polera();
    e.defaults.destacado = false;
    e.defaults.descuento = null;
    e.defaults.medidas = { pecho: { S: 48, M: 51 }, notas: ["aprox."] };
    e.overrides.push({ when: { color: "rojo" }, values: { destacado: true, medidas: { notas: [] } } });
    assert.deepEqual(errorsOf(validateEntity, e), []);
    assert.deepEqual(entityRules(e, behaviors), []);
  });
});
