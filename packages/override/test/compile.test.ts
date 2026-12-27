// compile(): una tabla con una fila por variación se convierte en una sola entidad.
import { test } from "node:test";
import assert from "node:assert/strict";
import { compile, override, ConflictingRowsError, Diagnostic, InvalidKeyError, UnknownColumnError, type Entity, type Row } from "../src/json-variants.ts";
import { readJSON, validateEntity } from "./helpers.js";

const isEmpty = (cell: unknown) => cell === undefined || cell === null || cell === "";
const size = (value: unknown) => JSON.stringify(value).length;

/** La entidad es válida y resolver cada fila entrega exactamente los valores de esa fila. */
function assertCompiles(rows: Row[], dimensions: string[], entity: Entity = compile(rows, dimensions)) {
  assert.ok(validateEntity(entity), JSON.stringify(validateEntity.errors));
  const properties = [...new Set(rows.flatMap((r) => Object.keys(r)))].filter((c) => !dimensions.includes(c));
  for (const row of rows) {
    const picked = Object.fromEntries(dimensions.filter((d) => !isEmpty(row[d])).map((d) => [d, [String(row[d])]]));
    const expected = Object.fromEntries(properties.map((p) => [p, row[p] ?? null]));
    assert.deepEqual(override(entity, null, picked).values, expected, JSON.stringify(picked));
  }
  return entity;
}

/** Todas las combinaciones de las opciones de cada dimensión. */
function table(options: Record<string, string[]>, values: (pick: any) => Row): Row[] {
  const picks = Object.entries(options).reduce<Row[]>(
    (rows, [key, list]) => rows.flatMap((r) => list.map((value) => ({ ...r, [key]: value }))),
    [{}],
  );
  return picks.map((pick) => ({ ...pick, ...values(pick) }));
}

test("polera: el color cambia la imagen, la talla el precio y una combinación el stock", () => {
  const rows = [
    { color: "blanco", talla: "S", titulo: "Polera básica", precio: 9990, stock: 12, imagen: "blanca.jpg" },
    { color: "blanco", talla: "M", titulo: "Polera básica", precio: 9990, stock: 12, imagen: "blanca.jpg" },
    { color: "blanco", talla: "XL", titulo: "Polera básica", precio: 10990, stock: 12, imagen: "blanca.jpg" },
    { color: "negro", talla: "S", titulo: "Polera básica", precio: 9990, stock: 0, imagen: "negra.jpg" },
    { color: "negro", talla: "M", titulo: "Polera básica", precio: 9990, stock: 12, imagen: "negra.jpg" },
    { color: "negro", talla: "XL", titulo: "Polera básica", precio: 10990, stock: 12, imagen: "negra.jpg" },
  ];
  assert.deepEqual(assertCompiles(rows, ["color", "talla"], compile(rows, ["color", "talla"], { id: "polera-basica" })), {
    kind: "json-variants/entity",
    id: "polera-basica",
    defaults: { titulo: "Polera básica", precio: 9990, stock: 12, imagen: "blanca.jpg" },
    overrides: [
      { when: { talla: "XL" }, values: { precio: 10990 } },
      { when: { color: "negro" }, values: { imagen: "negra.jpg" } },
      { when: { color: "negro", talla: "S" }, values: { stock: 0 } },
    ],
  });
});

test("hamburguesa: 12 filas de tamaño, pan y país quedan en 5 overrides", () => {
  const dimensions = ["tamano", "pan", "pais"];
  const rows = table({ tamano: ["simple", "doble", "triple"], pan: ["brioche", "sin-gluten"], pais: ["cl", "ar"] }, (p) => ({
    titulo: "Hamburguesa clásica",
    precio_base: 6990,
    factor_precio: { simple: 1, doble: 1.5, triple: 2 }[p.tamano as string],
    recargo_pan: p.pan === "sin-gluten" ? 900 : 0,
    iva: p.pais === "cl" ? 0.19 : 0.21,
    disponible: !(p.tamano === "triple" && p.pan === "sin-gluten"),
  }));
  const entity = assertCompiles(rows, dimensions);
  assert.equal(rows.length, 12);
  assert.equal(entity.overrides!.length, 5);
  assert.deepEqual(entity.overrides!.at(-1), { when: { tamano: "triple", pan: "sin-gluten" }, values: { disponible: false } });
});

test("página web: idioma, región y tema se cruzan solo donde hace falta", () => {
  const rows = table({ idioma: ["es", "en", "pt"], region: ["cl", "us", "br"], tema: ["claro", "oscuro"] }, (p) => ({
    titulo: { es: "Bienvenido", en: "Welcome", pt: "Bem-vindo" }[p.idioma as string],
    moneda: { cl: "CLP", us: "USD", br: "BRL" }[p.region as string],
    fondo: p.tema === "claro" ? "#ffffff" : "#111111",
    banner: p.idioma === "es" && p.region === "us" ? "envios-latinos.jpg" : "general.jpg",
    enlaces: p.region === "us" ? ["home", "shipping"] : ["home"],
  }));
  const entity = assertCompiles(rows, ["idioma", "region", "tema"]);
  assert.equal(rows.length, 18);
  // 2 idiomas, 2 regiones y 1 tema distintos de los defaults, más el cruce español en EE. UU.
  assert.equal(entity.overrides!.length, 6);
  assert.ok(size(entity) < size(rows) / 3, `${size(entity)} de ${size(rows)}`);
});

test("plan de telefonía: cuatro dimensiones y una excepción que depende de todas", () => {
  const dimensions = ["plan", "pago", "segmento", "canal"];
  const rows = table(
    { plan: ["s", "m", "l"], pago: ["mensual", "anual"], segmento: ["persona", "empresa"], canal: ["web", "tienda"] },
    (p) => ({
      gigas: { s: 50, m: 150, l: 500 }[p.plan as string],
      descuento: p.pago === "anual" ? 0.2 : 0,
      soporte: p.segmento === "empresa" ? "24-7" : "horario",
      costo_activacion: p.canal === "web" ? 0 : 5000,
      regalo: p.plan === "l" && p.pago === "anual" && p.segmento === "empresa" && p.canal === "web" ? "router" : null,
    }),
  );
  const entity = assertCompiles(rows, dimensions);
  assert.equal(rows.length, 24);
  assert.deepEqual(entity.overrides!.filter((o) => "regalo" in o.values), [
    { when: { plan: "l", pago: "anual", segmento: "empresa", canal: "web" }, values: { regalo: "router" } },
  ]);
  assert.equal(entity.overrides!.length, 6);
});

// Producto real de los datos de prueba de Shopify, tal como guarda sus variantes (option1, option2):
// https://github.com/Shopify/liquid/blob/main/performance/shopify/vision.database.yml (licencia MIT).
test("Shopify: Burton Boots, 3 colores × 2 tallas, en una entidad con todas sus variantes", () => {
  const product = readJSON("packages/override/test/fixtures/shopify-burton-boots.json");
  const dimensions = ["option1", "option2"];
  const entity = assertCompiles(product.variants, dimensions, compile(product.variants, dimensions, { id: product.handle }));

  const { defaults, overrides } = entity;
  assert.equal(product.variants.length, 6);
  assert.equal(defaults.price, 11900);
  assert.equal(defaults.weight, 500);
  assert.equal(defaults.option3, null);
  // El precio depende solo del color: un override cubre las dos tallas.
  assert.deepEqual(overrides!.filter((o) => "price" in o.values), [
    { when: { option1: "white" }, values: { price: 13900, compare_at_price: 24900 } },
  ]);

  // El ejemplo publicado es este mismo resultado, con su documento de dimensiones.
  const { $schema, dimensions: id, ...example } = readJSON("examples/entities/burton-boots.json");
  assert.deepEqual(example, entity);
  const document = readJSON(`examples/dimensions/${id}.json`);
  for (const { option1, option2, ...values } of product.variants) {
    const picked = { option1: [option1], option2: [String(option2)] };
    assert.deepEqual(override({ ...example, dimensions: id }, document, picked).values, values);
  }

  // `id` y `title` son distintos en cada variante. Sin ellos queda lo que de verdad varía.
  const rows = product.variants.map(({ id, title, ...row }: Row) => row);
  const compact = assertCompiles(rows, dimensions);
  assert.ok(size(compact) < size(rows) * 0.75, `${size(compact)} de ${size(rows)}`);
});

test("tabla sin patrón: cada fila conserva sus valores", () => {
  let seed = 7;
  const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  for (let round = 0; round < 60; round++) {
    const options = Object.fromEntries(["a", "b", "c", "d", "e"].slice(0, 1 + random(5)).map((k) => [k, ["1", "2", "3"].slice(0, 1 + random(3))]));
    const dimensions = Object.keys(options);
    const seen = new Set<string>();
    // Filas al azar, algunas con celdas vacías en sus dimensiones y objetos de distinta forma.
    const rows = table(options, () => ({ x: random(3), y: random(40), z: [null, { p: random(2) }, { q: 1 }, { p: 1, q: 2 }][random(4)] }))
      .map((row) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, dimensions.includes(k) && random(5) === 0 ? "" : v])))
      .filter((row) => {
        const id = JSON.stringify(dimensions.map((d) => row[d]));
        return random(4) > 0 && !seen.has(id) && seen.add(id);
      });
    if (rows.length) assertCompiles(rows, dimensions);
  }
});

test("las propiedades comparten el override de un mismo when", () => {
  // Cada propiedad cambia en filas distintas: aun así, nunca hay más overrides que filas.
  const rows = table({ a: ["1", "2", "3", "4", "5"], b: ["1", "2", "3", "4", "5"] }, ({ a, b }) => ({
    x: (Number(a) * 7 + Number(b) * Number(b)) % 11,
    y: (Number(a) * Number(a) * 3 + Number(b) * 5) % 13,
    z: (Number(a) * Number(b) * 5) % 7,
  }));
  const exact = assertCompiles(rows, ["a", "b"]).overrides!.filter((o) => Object.keys(o.when).length === 2);
  assert.equal(new Set(exact.map((o) => JSON.stringify(o.when))).size, exact.length);
});

test("una celda vacía en una dimensión declara la variación sin esa dimensión", () => {
  const rows = [
    { color: "", talla: "", precio: 100 },
    { color: "negro", talla: null, precio: 120 },
    { color: "negro", talla: 42, precio: 150 },
    { color: "rojo", precio: 120 },
  ];
  const entity = assertCompiles(rows, ["color", "talla"]);
  assert.deepEqual(entity.defaults, { precio: 100 });
  assert.deepEqual(entity.overrides!.at(-1), { when: { talla: "42" }, values: { precio: 150 } });
});

test("una propiedad que falta en una fila vale null", () => {
  const entity = assertCompiles([{ talla: "S", precio: 10 }, { talla: "M", precio: 10, oferta: 8 }], ["talla"]);
  assert.deepEqual(entity.defaults, { precio: 10, oferta: null });
});

test("un objeto con otras claves no arrastra las del valor anterior", () => {
  assertCompiles([{ t: "S", medidas: { alto: 1, ancho: 2 } }, { t: "M", medidas: { alto: 3 } }], ["t"]);
});

test("las filas repetidas cuentan una vez y las contradictorias son un error", () => {
  const row = { talla: "S", precio: 10 };
  assert.deepEqual(compile([row, { ...row }], ["talla"]), compile([row], ["talla"]));
  assert.throws(() => compile([row, { talla: "M", precio: 1 }, { talla: "S", precio: 11 }], ["talla"]), (e: any) =>
    e instanceof ConflictingRowsError && e.message === 'rows 1 and 3 are the same variation but differ in "precio"');
});

test("los errores nombran la columna o la fila", () => {
  const fila = { talla: "S", precio: 10 };
  const casos: [() => unknown, Function, object][] = [
    [() => compile([fila], ["color"]), UnknownColumnError, { code: "unknown-column", dimension: "color" }],
    [() => compile([{ talla: "S", "Precio base": 1 }], ["talla"]), InvalidKeyError, { code: "invalid-key", column: "Precio base", value: "Precio base" }],
    [() => compile([fila, { talla: "Extra grande" }], ["talla"]), InvalidKeyError, { code: "invalid-key", column: "talla", rows: [2], value: "Extra grande" }],
    [() => compile([fila], ["talla"], { id: "mi polera" }), InvalidKeyError, { code: "invalid-key", value: "mi polera" }],
    [() => compile([fila, { talla: "S", precio: 11 }], ["talla"]), ConflictingRowsError, { code: "conflicting-rows", column: "precio", rows: [1, 2] }],
  ];
  for (const [run, type, fields] of casos) {
    assert.throws(run, (e: any) => {
      assert.ok(e instanceof type && e instanceof Diagnostic);
      assert.equal(e.name, type.name);
      assert.equal(e.level, "error");
      const { code, dimension, column, rows, value } = e;
      assert.deepEqual(JSON.parse(JSON.stringify({ code, dimension, column, rows, value })), fields);
      return true;
    });
  }
});

test("no muta las filas, no comparte valores con ellas y respeta las opciones", () => {
  const rows = [{ talla: "S", fotos: ["a.jpg"] }];
  const entity = compile(rows, ["talla"], { id: "polera", dimensions: "ropa" });
  entity.defaults.fotos.push("b.jpg");
  assert.deepEqual(rows, [{ talla: "S", fotos: ["a.jpg"] }]);
  assert.deepEqual([entity.id, entity.dimensions], ["polera", "ropa"]);
  assert.deepEqual(compile([], ["talla"]).defaults, {});
});
