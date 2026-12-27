# json-variants

Implementación de referencia del formato [JSON Variants](https://jondotsoy.github.io/json-variants/): resuelve una entidad con variaciones (talla, color, extras, idioma…) a partir de dos documentos JSON: las dimensiones que se eligen y la entidad.

- Sitio y demo en vivo: <https://jondotsoy.github.io/json-variants/>
- Estándar normativo (v1): <https://jondotsoy.github.io/json-variants/v1/>
- Repositorio y especificación completa: <https://github.com/JonDotsoy/json-variants>

## Instalación

```sh
npm install json-variants
```

## Uso

Un documento de **dimensiones** define qué se puede elegir. Una **entidad** guarda los valores por defecto y los overrides (`when` → `values`).

```js
import { override } from "json-variants";

const dimensions = {
  kind: "json-variants/dimensions",
  id: "ropa",
  dimensions: [
    {
      key: "talla",
      label: "Talla",
      min: 1,
      max: 1,
      default: ["M"],
      options: [{ value: "M", label: "M" }, { value: "XL", label: "XL" }],
    },
  ],
};

const entity = {
  kind: "json-variants/entity",
  id: "polera-basica",
  dimensions: "ropa",
  defaults: { precio: 9990, stock: 12 },
  overrides: [{ when: { talla: "XL" }, values: { precio: 10990, stock: 0 } }],
};

const result = override(entity, dimensions, { talla: ["XL"] });

result.values; // { precio: 10990, stock: 0 }
result.soldOut; // true
```

### Acumular valores con `push`

Un override **sobrescribe**. Para que varias opciones elegidas aporten cada una su valor, declara la propiedad con `operation: "push"`: los valores se agregan a una lista, y tu aplicación hace el cálculo.

```js
const dimensions = {
  kind: "json-variants/dimensions",
  id: "hamburguesa",
  dimensions: [
    {
      key: "extras",
      label: "Extras",
      min: 0,
      max: 2,
      options: [{ value: "tocino", label: "Tocino" }, { value: "queso", label: "Queso" }],
    },
    { key: "precio_extras", operation: "push" },
  ],
};

const entity = {
  kind: "json-variants/entity",
  id: "clasica",
  dimensions: "hamburguesa",
  defaults: { precio_base: 6990, precio_extras: 0 },
  overrides: [
    { when: { extras: "tocino" }, values: { precio_extras: 1290 } },
    { when: { extras: "queso" }, values: { precio_extras: 790 } },
  ],
};

const { values } = override(entity, dimensions, { extras: ["tocino", "queso"] });
values; // { precio_base: 6990, precio_extras: [0, 1290, 790] }

values.precio_base + values.precio_extras.reduce((a, b) => a + b, 0); // 9070
```

Una propiedad con `push` siempre es una lista en el resultado, también si no se elige nada (`[0]`). Si un valor ya es una lista, se agregan sus elementos.

### Parchar objetos con `merge`

Con `operation: "merge"`, cada valor se aplica como [JSON Merge Patch](https://www.rfc-editor.org/rfc/rfc7396) sobre el anterior: los objetos se combinan en todos sus niveles, un campo en `null` se elimina y todo lo demás (listas incluidas) reemplaza.

```js
const dimensions = {
  kind: "json-variants/dimensions",
  id: "ficha",
  dimensions: [
    { key: "color", label: "Color", min: 0, max: 1, options: [{ value: "negro", label: "Negro" }] },
    { key: "detalle", operation: "merge" },
  ],
};
const entity = {
  kind: "json-variants/entity",
  id: "polera",
  dimensions: "ficha",
  defaults: { detalle: { material: "algodón", cuidado: { lavado: "30°", secadora: true } } },
  overrides: [{ when: { color: "negro" }, values: { detalle: { cuidado: { secadora: null } } } }],
};

override(entity, dimensions, { color: ["negro"] }).values.detalle;
// { material: "algodón", cuidado: { lavado: "30°" } }
```

## `override(entity, dimensions?, picked?)`

```ts
function override(entity: Entity, dimensions?: Dimensions | null, picked?: Selection): OverrideResult;
```

Resuelve una variación: aplica el [algoritmo de resolución](https://jondotsoy.github.io/json-variants/v1/#resolucion) del estándar. No muta `entity` ni `dimensions`.

**Parámetros**

| Nombre | Tipo | Descripción |
| --- | --- | --- |
| `entity` | `Entity` | Documento `json-variants/entity`. |
| `dimensions` | `Dimensions` | Documento `json-variants/dimensions`. Obligatorio si la entidad declara `dimensions`, y su `id` debe ser ese. Si la entidad no lo declara, pasa `undefined` o `null`: la selección se usa tal cual y todo se sobrescribe. |
| `picked` | `Record<string, string[]>` | Opciones elegidas por clave de dimensión. Opcional. Las dimensiones que no aparecen usan su `default`. |

Las opciones que no existen o tienen `available: false` se descartan, y las repetidas se cuentan una vez.

**Retorno (`OverrideResult`)**

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `values` | `Record<string, any>` | La variación resuelta: `defaults` más los overrides que coinciden. |
| `selection` | `Record<string, string[]>` | Selección final por dimensión, ya completada con defaults y depurada. Incluye lo elegido que ningún override usa, como «sin tomate». |
| `complete` | `boolean` | `false` si alguna dimensión quedó con menos opciones que su `min` (1 si se omite). |
| `incomplete` | `string[]` | Claves de las dimensiones incompletas. Una variación incompleta se puede mostrar, pero no pedir. |
| `soldOut` | `boolean` | `true` si existe `values.stock` numérico y es 0 o menos. |
| `diagnostics` | `Diagnostic[]` | [Advertencias](#errores-y-advertencias) de la resolución. `[]` si no hay. No depende del trace. |
| `trace` | `TraceStep[]` | Pasos de la resolución, en orden: `selection` (de dónde salió cada elección y qué se descartó), `defaults`, `list` (las propiedades con `push` que pasan a lista) y un paso por cada valor aplicado (`override` o `push`, con su `when`, su `index` y el valor `from` → `to`). |

El trace está activo por defecto. Para apagarlo (`trace` queda como `[]`) define `OVERRIDE_TRACE=0` (también `false`, `off` o `no`) como variable de ambiente, o en el navegador `globalThis.OVERRIDE_TRACE = false` antes de llamar a `override()`.

### Errores y advertencias

Todo problema de `override()` es una instancia de `Diagnostic`, que extiende `Error`. Tiene `level`, `code`, `message` (siempre en inglés) y, según el caso, `dimension`, `value` e `index` (la posición en `entity.overrides`).

**Errores** (`level: "error"`): se lanzan y no hay resultado.

1. `MissingDimensionsError` (`missing-dimensions`): la entidad declara `dimensions` y falta el documento.
2. `DimensionsMismatchError` (`dimensions-mismatch`): el documento de dimensiones tiene otro `id`.
3. `LegacyDocumentError` (`legacy-document`): un documento usa la definición anterior (`behavior` o un `kind` `override/*`).
4. `UnknownMatcherError` (`unknown-matcher`): el `type` de una dimensión no es un matcher incluido.

**Advertencias** (`level: "warning"`): quedan en `result.diagnostics` y la resolución continúa.

1. `unknown-option`: un valor elegido, o del `default`, no es una opción de la dimensión. Se descarta.
2. `unavailable-option`: la opción existe con `available: false`. Se descarta.
3. `unknown-dimension`: `picked` nombra algo que no es una dimensión con `options`. Se ignora.
4. `incomplete-selection`: la dimensión quedó con menos opciones que su `min` (1 si se omite).
5. `max-exceeded`: se eligieron más opciones que el `max` (1 si se omite). Se conservan todas.
6. `when-unknown-option`: un `when` usa un valor que no es una opción, así que nunca se cumple. Solo se revisa en dimensiones literales y `locale`.
7. `when-unknown-dimension`: un `when` usa algo que no es una dimensión con `options`, así que nunca se cumple.

```js
const { diagnostics } = override(polera, ropa, { talla: ["xxxl"] });
diagnostics[0].code; // "unknown-option"
diagnostics[0].message; // '"xxxl" is not an option of "talla"; discarded'

try {
  override(polera);
} catch (e) {
  if (e instanceof Diagnostic) e.code; // "missing-dimensions"
}
```

> Ante una selección con más opciones que `max`, el [estándar v1](https://jondotsoy.github.io/json-variants/v1/#validez) permite rechazarla o avisar. json-variants avisa con `max-exceeded`: si la app necesita rechazarla, debe revisar `diagnostics`.

json-variants no valida los documentos: para eso están los [JSON Schema](https://github.com/JonDotsoy/json-variants/tree/develop/schemas).

**Ejemplos**

```ts
// Sin elección: se usan los default de las dimensiones (blanco, M).
override(polera, ropa).values.precio; // 9990

// Los overrides que coinciden se aplican en orden: en cada clave queda el último.
override(polera, ropa, { color: ["negro"], talla: ["S"] }).values.stock; // 0

// Variación incompleta: XXL no está disponible, así que talla queda sin opción.
const r = override(polera, ropa, { talla: ["XXL"] });
r.complete; // false
r.incomplete; // ["talla"]

// Una elección que ningún override usa viaja en la selección y no cambia los valores.
override(polera, ropa, { empaque: ["regalo"] }).selection.empaque; // ["regalo"]

// Con push, los valores de todos los overrides que coinciden se agregan en orden.
override(clasica, hamburguesa, { extras: ["tocino", "queso"] }).values.precio_extras; // [0, 1290, 790]
```

## `compile(rows, dimensions, options?)`

```ts
function compile(rows: Row[], dimensions: string[], options?: { id?: string; dimensions?: string }): Entity;
```

Compila una tabla de tipo Excel o CSV, con una fila por variación, en una sola entidad más pequeña. Resolver la entidad con las opciones de una fila entrega exactamente los valores de esa fila.

```js
import { compile, override } from "json-variants";

const filas = [
  { color: "blanco", talla: "M",  precio: 9990,  stock: 12, imagen: "blanca.jpg" },
  { color: "blanco", talla: "XL", precio: 10990, stock: 12, imagen: "blanca.jpg" },
  { color: "negro",  talla: "M",  precio: 9990,  stock: 12, imagen: "negra.jpg" },
  { color: "negro",  talla: "XL", precio: 10990, stock: 0,  imagen: "negra.jpg" },
];

const entity = compile(filas, ["color", "talla"], { id: "polera-basica" });
// {
//   kind: "json-variants/entity",
//   id: "polera-basica",
//   defaults: { precio: 9990, stock: 12, imagen: "blanca.jpg" },
//   overrides: [
//     { when: { talla: "XL" }, values: { precio: 10990 } },
//     { when: { color: "negro" }, values: { imagen: "negra.jpg" } },
//     { when: { color: "negro", talla: "XL" }, values: { stock: 0 } },
//   ],
// }

override(entity, null, { color: ["negro"], talla: ["XL"] }).values;
// { precio: 10990, stock: 0, imagen: "negra.jpg" }
```

**Parámetros**

| Nombre | Tipo | Descripción |
| --- | --- | --- |
| `rows` | `Record<string, unknown>[]` | Las filas ya convertidas a JSON: un objeto por fila, con las columnas como propiedades. compile no lee archivos `.xlsx` ni `.csv`. |
| `dimensions` | `string[]` | Nombres de las columnas que distinguen una variación de otra. Las demás columnas son propiedades. |
| `options.id` | `string` | `id` de la entidad. Por defecto, `"entity"`. |
| `options.dimensions` | `string` | `id` del documento de dimensiones de la entidad. Sin él, la entidad se resuelve sola. Ese documento no debe declarar `push` para las columnas de la tabla. |

**Qué hace con la tabla**

- `defaults` recibe el valor más repetido de cada propiedad (en un empate, el de la primera fila) y `overrides` solo las diferencias. Un valor que depende de una sola dimensión queda en un override de esa dimensión.
- Una celda vacía (`""`, `null` o ausente) en una dimensión significa que la fila no usa esa dimensión. Una fila sin ninguna pasa a ser `defaults`.
- Una propiedad que falta en una fila vale `null`. Los demás valores se conservan tal cual: compile no convierte el texto `"9990"` en número.
- Las opciones quedan como texto: la talla `42` se elige con `"42"`.
- Las filas repetidas cuentan una vez.
- Una combinación que **no está en la tabla** también se resuelve, con los valores que comparten las demás filas. Si no se vende, agrega su fila (por ejemplo, con `stock: 0`).

**Errores**

Lanza el primer problema que encuentra, también como [`Diagnostic`](#errores-y-advertencias) con `level: "error"`. Según el caso trae `dimension`, `column`, `value` y `rows` (las filas, contando desde 1 y sin el encabezado).

1. `ConflictingRowsError` (`conflicting-rows`): dos filas son la misma variación y tienen valores distintos.
2. `UnknownColumnError` (`unknown-column`): una dimensión no es una columna de la tabla.
3. `InvalidKeyError` (`invalid-key`): una columna, una opción o el `id` no es una [clave válida](https://github.com/JonDotsoy/json-variants#reglas-de-claves) (letras, dígitos, `-` y `_`). `Extra grande`, por ejemplo, se debe escribir `extra-grande`.

```js
try {
  compile([{ talla: "S", precio: 9990 }, { talla: "S", precio: 8990 }], ["talla"]);
} catch (e) {
  e.code; // "conflicting-rows"
  e.rows; // [1, 2]
  e.message; // 'rows 1 and 2 are the same variation but differ in "precio"'
}
```

## Migrar desde 0.1.x

La definición de v1 cambió: un override solo sobrescribe, y los cálculos pasan a la aplicación.

| Antes | Ahora |
| --- | --- |
| `kind: "override/behavior"` | `kind: "json-variants/dimensions"` |
| `behavior: "ropa"` en la entidad | `dimensions: "ropa"` |
| `behavior: "override"` o `"replace"` en una dimensión | Se quita: es lo que ocurre siempre. Dos objetos se combinan clave a clave, también donde antes usabas `"replace"`. |
| `behavior: "sum"` | Una propiedad aparte, por ejemplo `precio_extras`, con `{ "key": "precio_extras", "operation": "push" }` en las dimensiones. La aplicación suma la lista. |
| `behavior: "multiply"` | Una propiedad aparte, por ejemplo `factor_precio`, que se sobrescribe. La aplicación multiplica. |
| `behavior: "customize"` y `result.customization` | La dimensión sin nada más. Lo elegido está en `result.selection`. |
| Reducers y `override.behaviors` | Una función de la aplicación sobre `result.values`. |

## Matchers: el `type` de una dimensión

> Esto **no es parte del estándar**: es una extensión exclusiva de json-variants. El formato solo define la comparación exacta.

Cada dimensión elige cómo se comparan sus valores con `type`. Una opción elegida como `es-CL` hace match con las opciones y los `when` de `es`, y una fecha elegida `2026-12-18T10:30` con un `when` `2026-12`. Sin `type`, la comparación es exacta.

| `type` | Compara | Ejemplo de pattern |
| --- | --- | --- |
| *(sin type)* | Texto exacto | `POL` |
| `"locale"` | Idiomas, con `Intl.Locale` | `es` cubre a `es-CL` |
| `"PlainDate"` | Días | `2026-12`, `2026-01-01..2026-01-31`, `>=2026-12-01` |
| `"PlainDateTime"` | Fecha y hora de pared | `>=2026-12-18T09:00 <2026-12-18T17:00` |
| `"ZonedDateTime"` | Un instante con su zona | `2026-12-19T02:30:00Z`, `>2026-12-18` |
| `"PlainYearMonth"` | Meses de un año | `2026-01..2026-06` |
| `"PlainMonthDay"` | Día y mes, sin año | `12-20..01-05` |
| `"PlainTime"` | Horas del día | `22:00..06:00` |
| `"PlainZoned"` | Solo la zona horaria | `America/Santiago`, `-03:00`, `UTC` |
| `"semver"` | Versiones | `^1.2.0`, `>=1.0.0 <2.0.0 \|\| 3.x` |
| una función | Lo que definas, solo desde código | `(pattern, value) => boolean` |

Todos los matchers incluidos aceptan lógica en el pattern: `||` es OR y un espacio es AND (`es || en-US`, `>=06:00 <09:00`). Un texto que el matcher no entiende nunca coincide.

**Documentación completa de cada type, con valores aceptados, sintaxis y ejemplos: [docs/matchers.md](https://github.com/JonDotsoy/json-variants/blob/develop/docs/matchers.md).**

```ts
// una dimensión con un matcher propio
const prefijo = (pattern: string, value: string) => value.startsWith(pattern);
override(entity, { ...doc, dimensions: [{ ...sku, type: prefijo }] }, { sku: ["POL-NEG"] });
```

Los matchers viven en `src/matchers.ts`. Los de fecha y hora usan [Temporal](https://tc39.es/proposal-temporal/) a través de `temporal-polyfill`, y `semver` el paquete del mismo nombre. El JSON Schema del formato no declara `type` en las dimensiones, así que un documento que lo use no valida contra `schemas/dimensions.schema.json`. También se pueden usar directo, como `override.matchers.locale("es", "es-CL")`, o como `type` de una dimensión.

## Tipos exportados

Tipos: `Row`, `CompileOptions`, `Entity`, `Dimensions`, `Dimension`, `SelectionDimension`, `PropertyDimension`, `Option`, `OverrideRule`, `Operation`, `Selection`, `OverrideResult`, `TraceStep` y `Matcher`. Además, los matchers: `literal`, `locale`, `PlainDate`, `PlainDateTime`, `ZonedDateTime`, `PlainYearMonth`, `PlainMonthDay`, `PlainTime`, `PlainZoned`, `semver`, `defaultMatchers`, `matcherFor` y `withLogic`. `override` también se exporta por defecto.

## Con bun

El paquete vive en `packages/override/`. Desde esa carpeta, `bun test` ejecuta los tests, `bun run typecheck` revisa los tipos y `bun run build` genera `dist/` (JS con `bun build` y declaraciones `.d.ts` con `tsc`).

## Licencia

[MIT](./LICENSE) © Jonathan Delgado ([jon.soy](https://jon.soy)).
