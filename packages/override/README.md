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
| `complete` | `boolean` | `false` si alguna dimensión quedó con menos opciones que su `min`. |
| `incomplete` | `string[]` | Claves de las dimensiones incompletas. Una variación incompleta se puede mostrar, pero no pedir. |
| `soldOut` | `boolean` | `true` si existe `values.stock` numérico y es 0 o menos. |
| `trace` | `TraceStep[]` | Pasos de la resolución, en orden: `selection` (de dónde salió cada elección y qué se descartó), `defaults`, `list` (las propiedades con `push` que pasan a lista) y un paso por cada valor aplicado (`override` o `push`, con su `when`, su `index` y el valor `from` → `to`). |

El trace está activo por defecto. Para apagarlo (`trace` queda como `[]`) define `OVERRIDE_TRACE=0` (también `false`, `off` o `no`) como variable de ambiente, o en el navegador `globalThis.OVERRIDE_TRACE = false` antes de llamar a `override()`.

**Errores**

| Error | Cuándo |
| --- | --- |
| `RangeError` | Se eligen más opciones que el `max` de una dimensión. |
| `Error` | La entidad declara `dimensions` y falta el documento o su `id` es otro. |
| `Error` | La entidad usa `behavior`, de la definición anterior. |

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

Tipos: `Entity`, `Dimensions`, `Dimension`, `SelectionDimension`, `PropertyDimension`, `Option`, `OverrideRule`, `Operation`, `Selection`, `OverrideResult`, `TraceStep` y `Matcher`. Además, los matchers: `literal`, `locale`, `PlainDate`, `PlainDateTime`, `ZonedDateTime`, `PlainYearMonth`, `PlainMonthDay`, `PlainTime`, `PlainZoned`, `semver`, `defaultMatchers`, `matcherFor` y `withLogic`. `override` también se exporta por defecto.

## Con bun

El paquete vive en `packages/override/`. Desde esa carpeta, `bun test` ejecuta los tests, `bun run typecheck` revisa los tipos y `bun run build` genera `dist/` (JS con `bun build` y declaraciones `.d.ts` con `tsc`).

## Licencia

[MIT](./LICENSE) © Jonathan Delgado ([jon.soy](https://jon.soy)).
