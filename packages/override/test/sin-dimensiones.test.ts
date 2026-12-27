// Entidad sin documento de dimensiones: la selección se usa tal como llega y todo se
// sobrescribe. Caso de uso en docs/casos-de-uso.md.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readJSON } from "./helpers.js";
import { override, type Entity, type Selection } from "../src/json-variants.ts";

const polera: Entity = {
  kind: "json-variants/entity",
  id: "polera",
  defaults: { imagen: "base.jpg", precio: 10 },
  overrides: [
    { when: { talla: "XL" }, values: { imagen: "xl-1.jpg" } },
    { when: { talla: "XL" }, values: { imagen: "xl-2.jpg" } },
    { when: { talla: "XL", color: "rojo" }, values: { imagen: "xl-rojo.jpg" } },
    { when: { color: "rojo" }, values: { imagen: "rojo.jpg" } },
  ],
};
const imagen = (picked?: Selection) => override(polera, undefined, picked).values.imagen;

describe("sin dimensiones: valores por defecto", () => {
  test("sin selección devuelve los defaults tal cual", () => {
    assert.deepEqual(override(polera).values, polera.defaults);
  });
  test("null en lugar del documento equivale a omitirlo", () => {
    assert.deepEqual(override(polera, null).values, polera.defaults);
  });
  test("una entidad sin overrides devuelve los defaults aunque se elija algo", () => {
    const e: Entity = { kind: "json-variants/entity", id: "y", defaults: { a: 1 } };
    assert.deepEqual(override(e, undefined, { talla: ["XL"] }).values, { a: 1 });
  });
});

describe("sin dimensiones: un override que coincide", () => {
  test("talla XL sobrescribe la imagen y conserva las demás claves", () => {
    const e = { ...polera, overrides: [polera.overrides![0]] };
    assert.deepEqual(override(e, undefined, { talla: ["XL"] }).values, { imagen: "xl-1.jpg", precio: 10 });
  });
  test("una talla que ningún when usa (S) deja el valor por defecto", () => {
    assert.equal(imagen({ talla: ["S"] }), "base.jpg");
  });
  test("un override con dos condiciones no aplica si solo se cumple una", () => {
    const e = { ...polera, overrides: [polera.overrides![2]] };
    assert.equal(override(e, undefined, { talla: ["XL"] }).values.imagen, "base.jpg");
  });
});

describe("sin dimensiones: varios overrides que coinciden", () => {
  test("con las mismas condiciones gana el último de la lista", () => {
    assert.equal(imagen({ talla: ["XL"] }), "xl-2.jpg");
  });
  test("gana el último aunque otro anterior tenga más condiciones", () => {
    assert.equal(imagen({ talla: ["XL"], color: ["rojo"] }), "rojo.jpg");
  });
});

describe("caso de uso: aviso-bienvenida", () => {
  const aviso = readJSON("examples/entities/aviso-bienvenida.json");
  test("sin selección, los textos en español", () => {
    assert.deepEqual(override(aviso).values, aviso.defaults);
  });
  test("idioma en: cambia los textos y conserva el umbral", () => {
    assert.deepEqual(override(aviso, null, { idioma: ["en"] }).values, {
      titulo: "Welcome", cuerpo: "Thanks for visiting.", "umbral-envio": 30000,
    });
  });
  test("idioma en y region us: el override de ambas condiciones cambia el cuerpo", () => {
    assert.deepEqual(override(aviso, null, { idioma: ["en"], region: ["us"] }).values, {
      titulo: "Welcome", cuerpo: "Free shipping over US$ 50.", "umbral-envio": 50,
    });
  });
});
