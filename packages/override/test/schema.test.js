// Valida la definición del estándar v1: schemas, reglas entre documentos y ejemplos.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  readJSON, listJSON, validateDimensions, validateEntity, dimensionsRules, entityRules,
} from "./helpers.js";
import { override } from "../src/json-variants.ts";

const documents = listJSON("examples/dimensions").map(readJSON);
const entities = listJSON("examples/entities").map(readJSON);
const clone = (x) => structuredClone(x);
const byId = (list, id) => clone(list.find((x) => x.id === id));
const ropa = () => byId(documents, "ropa");
const hamburguesa = () => byId(documents, "hamburguesa");
const polera = () => byId(entities, "polera-basica");
const clasica = () => byId(entities, "hamburguesa-clasica");
const propiedad = (doc, key) => doc.dimensions.find((d) => d.key === key);

const errorsOf = (validate, doc) => (validate(doc) ? [] : validate.errors);

describe("ejemplos válidos", () => {
  for (const path of listJSON("examples/dimensions")) {
    test(`dimensiones ${path}`, () => {
      const doc = readJSON(path);
      assert.deepEqual(errorsOf(validateDimensions, doc), []);
      assert.deepEqual(dimensionsRules(doc), []);
    });
  }
  for (const path of listJSON("examples/entities")) {
    test(`entidad ${path}`, () => {
      const doc = readJSON(path);
      assert.deepEqual(errorsOf(validateEntity, doc), []);
      assert.deepEqual(entityRules(doc, documents), []);
    });
  }
  test("un documento de dimensiones se reutiliza en varias entidades", () => {
    assert.ok(entities.filter((e) => e.dimensions === "ropa").length >= 2);
  });
});

describe("schema de dimensiones rechaza documentos inválidos", () => {
  const cases = {
    "sin kind": (b) => { delete b.kind; },
    "kind anterior": (b) => { b.kind = "override/dimensions"; },
    "behavior ya no existe": (b) => { b.dimensions[0].behavior = "override"; },
    "operations ya no existe": (b) => { b.dimensions[0].operations = { titulo: "replace" }; },
    "clave con espacios": (b) => { b.dimensions[0].key = "mi color"; },
    "clave con tildes": (b) => { b.dimensions[0].options[0].value = "camión"; },
    "clave con punto": (b) => { b.dimensions[0].key = "precio.base"; },
    "clave vacía": (b) => { b.dimensions[0].key = ""; },
    "max cero": (b) => { b.dimensions[0].max = 0; },
    "min negativo": (b) => { b.dimensions[0].min = -1; },
    "dimensión sin opciones": (b) => { b.dimensions[0].options = []; },
    "available true explícito": (b) => { b.dimensions[0].options[0].available = true; },
    "campo extra": (b) => { b.dimensions[0].precio = 100; },
    "options y operation juntos": (b) => { b.dimensions[0].operation = "push"; },
    "operación aritmética": (b) => { propiedad(b, "precio_extras").operation = "sum"; },
    "min en una dimensión de propiedad": (b) => { propiedad(b, "precio_extras").min = 0; },
    "ni options ni operation": (b) => { delete propiedad(b, "precio_extras").operation; },
  };
  for (const [name, mutate] of Object.entries(cases)) {
    test(name, () => {
      const b = hamburguesa();
      mutate(b);
      assert.equal(validateDimensions(b), false);
    });
  }
});

test("las claves aceptan letras, dígitos, guion y guion bajo en cualquier posición", () => {
  for (const key of ["precio_extras", "precioBase", "polera-basica", "XL", "_interno", "precio--base", "2x1"]) {
    const b = hamburguesa();
    b.dimensions[0].key = key;
    assert.deepEqual(errorsOf(validateDimensions, b), [], key);
    const e = clasica();
    e.defaults[key] = 1;
    assert.deepEqual(errorsOf(validateEntity, e), [], key);
  }
});

describe("schema de entidad rechaza documentos inválidos", () => {
  const cases = {
    "behavior ya no existe": (e) => { e.behavior = "ropa"; },
    "sin defaults": (e) => { delete e.defaults; },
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
  test("dimensions es opcional", () => {
    const e = polera();
    delete e.dimensions;
    assert.deepEqual(errorsOf(validateEntity, e), []);
  });
});

describe("reglas entre campos y documentos", () => {
  test("min mayor que max", () => {
    const b = ropa(); b.dimensions[0].min = 2;
    assert.match(dimensionsRules(b).join(), /min mayor que max/);
  });
  test("default no disponible", () => {
    const b = ropa(); b.dimensions[1].default = ["XXL"];
    assert.match(dimensionsRules(b).join(), /no existe o no está disponible/);
  });
  test("dimensión repetida, aunque sea de otro tipo", () => {
    const b = hamburguesa(); propiedad(b, "precio_extras").key = "extras";
    assert.match(dimensionsRules(b).join(), /dimensión repetida/);
  });
  test("documento de dimensiones inexistente", () => {
    const e = polera(); e.dimensions = "muebles";
    assert.match(entityRules(e, documents).join(), /inexistente: muebles/);
  });
  test("when con dimensión inexistente", () => {
    const e = polera(); e.overrides[0].when = { manga: "larga" };
    assert.match(entityRules(e, documents).join(), /dimensión inexistente/);
  });
  test("when con opción inexistente", () => {
    const e = polera(); e.overrides[0].when = { talla: "XS" };
    assert.match(entityRules(e, documents).join(), /opción inexistente/);
  });
  test("when con dimensión de propiedad", () => {
    const e = clasica(); e.overrides[0].when = { precio_extras: "tocino" };
    assert.match(entityRules(e, documents).join(), /dimensión de propiedad/);
  });
  test("values con clave que no está en defaults", () => {
    const e = polera(); e.overrides[0].values = { descuento: 10 };
    assert.match(entityRules(e, documents).join(), /no existe en defaults/);
  });
  test("una sobrescritura no cambia el tipo", () => {
    const e = clasica(); e.overrides[0].values.factor_precio = "1.5";
    assert.match(entityRules(e, documents).join(), /factor_precio cambia de tipo number a string/);
  });
  test("con push el tipo es libre", () => {
    const e = clasica(); e.overrides[2].values.precio_extras = { nombre: "Tocino", monto: 1290 };
    assert.deepEqual(entityRules(e, documents), []);
  });
});

describe("el formato no define los valores", () => {
  test("acepta cualquier valor JSON en defaults y values", () => {
    const e = polera();
    e.defaults.destacado = false;
    e.defaults.descuento = null;
    e.defaults.medidas = { pecho: { S: 48, M: 51 }, notas: ["aprox."] };
    e.overrides.push({ when: { color: "rojo" }, values: { destacado: true, descuento: 10, medidas: { notas: [] } } });
    assert.deepEqual(errorsOf(validateEntity, e), []);
    assert.deepEqual(entityRules(e, documents), []);
  });
});

describe("algoritmo de la sección 8", () => {
  const total = (v) => {
    const extras = v.precio_extras.reduce((a, b) => a + b, 0);
    return (v.precio_base * v.factor_precio + extras) * (1 + v.iva);
  };
  const pedir = (picked) => override(clasica(), hamburguesa(), picked).values;

  test("sin elegir nada, una propiedad con push igual es una lista", () => {
    const v = pedir({});
    assert.deepEqual(v.precio_extras, [0]);
    assert.equal(v.precio_base, 6990);
    assert.equal(v.iva, 0.19);
  });
  test("push agrega y lo demás sobrescribe", () => {
    const v = pedir({ tamano: ["doble"], country: ["ar"], extras: ["queso", "tocino"] });
    assert.deepEqual(v.precio_extras, [0, 1290, 790]);
    assert.deepEqual(v.calorias_extras, [0, 180, 110]);
    assert.equal(v.factor_precio, 1.5);
    assert.equal(v.iva, 0.21);
    assert.equal(total(v).toFixed(2), "15203.65");
  });
  test("el impuesto depende del país", () => {
    assert.equal(total(pedir({ tamano: ["doble"], extras: ["tocino", "queso"] })).toFixed(2), "14952.35");
  });
  test("una opción no disponible no coincide", () => {
    assert.deepEqual(pedir({ extras: ["palta"] }).precio_extras, [0]);
  });
  test("una lista agrega sus elementos", () => {
    const e = clasica();
    e.defaults.precio_extras = [];
    e.overrides[2].values.precio_extras = [1000, 290];
    assert.deepEqual(override(e, hamburguesa(), { extras: ["tocino", "queso"] }).values.precio_extras, [1000, 290, 790]);
  });
  test("quitar ingredientes viaja en la selección y las dimensiones de propiedad no", () => {
    const { selection } = override(clasica(), hamburguesa(), { sin: ["tomate"], precio_extras: ["x"] });
    assert.deepEqual(selection, { tamano: ["simple"], country: ["cl"], sin: ["tomate"], extras: [] });
  });
  test("al sobrescribir gana el más específico y los objetos se combinan", () => {
    const v = override(polera(), ropa(), { color: ["negro"], talla: ["S"] }).values;
    assert.equal(v.titulo, "Polera básica negra");
    assert.equal(v.stock, 0);
    assert.deepEqual(override(polera(), ropa(), { talla: ["XL"] }).values.ficha, {
      material: "100% algodón", gramaje: "180 g/m²", largo: "76 cm",
    });
  });
  test("si la entidad declara dimensions, sin el documento se rechaza", () => {
    assert.throws(() => override(clasica(), undefined, {}), /documento de dimensiones hamburguesa/);
    assert.throws(() => override(clasica(), ropa(), {}), /documento de dimensiones hamburguesa/);
  });
  test("sin dimensions, todo se sobrescribe", () => {
    const e = clasica();
    delete e.dimensions;
    assert.equal(override(e, undefined, { extras: ["tocino", "queso"] }).values.precio_extras, 790);
  });
});

describe("el anexo A del estándar", () => {
  for (const lang of ["es", "en"]) {
    test(`${lang}: los documentos son válidos y dan el resultado publicado`, () => {
      const html = readFileSync(new URL(`../../../.github/pages/${lang}/v1/index.html`, import.meta.url), "utf8");
      const annex = html.slice(html.indexOf('<section id="ejemplo">'));
      const [doc, entity, expected] = [...annex.matchAll(/<pre><code>(\{[^]*?)<\/code>/g)].map((m) => JSON.parse(m[1]));
      const picked = JSON.parse(annex.match(/<code>(\{ "[^<]*\]\s*\})<\/code> /)[1]);
      assert.deepEqual(errorsOf(validateDimensions, doc), []);
      assert.deepEqual(errorsOf(validateEntity, entity), []);
      assert.deepEqual([...dimensionsRules(doc), ...entityRules(entity, [doc])], []);
      assert.deepEqual(override(entity, doc, picked).values, expected);
    });
  }
});
