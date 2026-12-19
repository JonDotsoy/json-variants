// Entidad usada sin behavior: override.js infiere las dimensiones de los `when`
// y todas actúan como `override`. Casos de uso en docs/casos-de-uso.md.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readJSON } from "./helpers.js";
import override, { inferBehavior } from "../src/override.ts";

const polera: any = {
  kind: "override/entity", id: "polera", defaults: { imagen: "base.jpg", precio: 10 },
  overrides: [
    { when: { talla: "XL" }, values: { imagen: "xl-1.jpg" } },
    { when: { talla: "XL" }, values: { imagen: "xl-2.jpg" } },
    { when: { color: "rojo" }, values: { imagen: "rojo.jpg" } },
    { when: { talla: "XL", color: "rojo" }, values: { imagen: "xl-rojo.jpg" } },
  ],
};
const imagen = (picked?: any) => override(polera, undefined, picked).values.imagen;

describe("sin behavior: valores por defecto", () => {
  test("sin picked devuelve los defaults tal cual", () => {
    assert.deepEqual(override(polera).values, polera.defaults);
  });
  test("null en lugar del behavior se trata igual que omitirlo", () => {
    assert.deepEqual(override(polera, null).values, polera.defaults);
  });
  test("una entidad sin overrides devuelve los defaults aunque se pase picked", () => {
    const e: any = { kind: "override/entity", id: "y", defaults: { a: 1 } };
    assert.deepEqual(override(e, undefined, { talla: ["XL"] }).values, { a: 1 });
  });
  test("no modifica los defaults de la entidad", () => {
    const copia = structuredClone(polera);
    override(polera, undefined, { talla: ["XL"] });
    assert.deepEqual(polera, copia);
  });
});

describe("sin behavior: un match sobrescribe la clave", () => {
  test("talla XL sobrescribe la imagen", () => {
    assert.equal(override({ ...polera, overrides: [polera.overrides[0]] }, undefined, { talla: ["XL"] }).values.imagen, "xl-1.jpg");
  });
  test("una talla sin override (S) deja el valor por defecto", () => {
    assert.equal(imagen({ talla: ["S"] }), "base.jpg");
  });
  test("una dimensión que ningún when usa se ignora", () => {
    assert.equal(imagen({ marca: ["x"] }), "base.jpg");
  });
  test("solo se sobrescriben las claves del override; las demás conservan el default", () => {
    assert.equal(override(polera, undefined, { talla: ["XL"] }).values.precio, 10);
  });
});

describe("sin behavior: varios matches", () => {
  test("entre overrides con las mismas condiciones gana el último de la lista", () => {
    assert.equal(imagen({ talla: ["XL"] }), "xl-2.jpg");
  });
  test("un override con más condiciones gana sobre uno de una sola, esté donde esté", () => {
    const e: any = { ...polera, overrides: [polera.overrides[3], polera.overrides[2]] };
    assert.equal(override(e, undefined, { talla: ["XL"], color: ["rojo"] }).values.imagen, "xl-rojo.jpg");
  });
  test("con dos dimensiones elegidas, aplica el que coincide con ambas", () => {
    assert.equal(imagen({ talla: ["XL"], color: ["rojo"] }), "xl-rojo.jpg");
  });
});

describe("sin behavior: inferencia desde picked", () => {
  test("cada clave de picked es una dimensión override con min 0 y sus valores como opciones", () => {
    const b = inferBehavior({ talla: ["XL", "XL"], color: ["rojo"] });
    assert.deepEqual(b.dimensions.map((d) => d.key), ["talla", "color"]);
    assert.deepEqual(b.dimensions[0].options.map((o) => o.value), ["XL"]);
    assert.ok(b.dimensions.every((d) => d.behavior === "override" && d.min === 0));
  });
  test("no mira los when de la entidad: lo elegido se acepta aunque ningún when lo use", () => {
    const r = override(polera, undefined, { talla: ["XXL"] });
    assert.deepEqual(r.selection, { talla: ["XXL"] });
    assert.deepEqual(r.trace.find((t: any) => t.step === "selection" && t.dimension === "talla"), {
      step: "selection", dimension: "talla", source: "picked", requested: ["XXL"], chosen: ["XXL"], discarded: [],
    });
    assert.equal(r.values.imagen, "base.jpg");
  });
  test("se pueden elegir varias opciones de una dimensión", () => {
    const e: any = { kind: "override/entity", id: "z", defaults: { t: 0 }, overrides: [{ when: { c: "a" }, values: { t: 1 } }, { when: { c: "b" }, values: { t: 2 } }] };
    assert.equal(override(e, undefined, { c: ["a", "b"] }).values.t, 2);
  });
  test("una entidad que declara behavior, usada sin pasarlo, infiere igual", () => {
    assert.equal(override({ ...polera, behavior: "ropa" }, undefined, { talla: ["XL"] }).values.imagen, "xl-2.jpg");
  });
  test("si se pasa un behavior de otro id, sigue fallando", () => {
    const b: any = { kind: "override/behavior", id: "otro", dimensions: [] };
    assert.throws(() => override({ ...polera, behavior: "ropa" }, b), /usa el comportamiento ropa/);
  });
});

describe("caso de uso: aviso-bienvenida (examples/entities)", () => {
  const aviso = readJSON("examples/entities/aviso-bienvenida.json");
  test("sin picked, defaults en español", () => {
    assert.equal(override(aviso).values.titulo, "Bienvenido");
  });
  test("idioma en: textos en inglés", () => {
    const v = override(aviso, undefined, { idioma: ["en"] }).values;
    assert.deepEqual([v.titulo, v.cuerpo], ["Welcome", "Thanks for visiting."]);
  });
  test("region us + idioma en: gana el override de dos condiciones", () => {
    assert.deepEqual(override(aviso, undefined, { idioma: ["en"], region: ["us"] }).values, {
      titulo: "Welcome", cuerpo: "Free shipping over US$ 50.", "umbral-envio": 50,
    });
  });
});
