# override.js

Implementación de referencia del formato [override.json](https://jondotsoy.github.io/override/): resuelve una entidad con variaciones (talla, color, extras, idioma…) a partir de dos documentos JSON, un comportamiento y una entidad.

- Sitio y demo en vivo: <https://jondotsoy.github.io/override/>
- Estándar normativo (v1): <https://jondotsoy.github.io/override/v1/>
- Repositorio y especificación completa: <https://github.com/JonDotsoy/override>

## Instalación

```sh
npm install override.js
```

## Uso

Un **comportamiento** define las dimensiones y cómo afecta cada una a los valores. Una **entidad** guarda los valores por defecto y los overrides (`when` → `values`).

```js
import { override } from "override.js";

const behavior = {
  kind: "override/behavior",
  id: "ropa",
  dimensions: [
    {
      key: "talla",
      behavior: "override",
      min: 1,
      max: 1,
      default: ["M"],
      options: [{ value: "M" }, { value: "XL" }],
    },
  ],
};

const entity = {
  kind: "override/entity",
  id: "polera-basica",
  behavior: "ropa",
  defaults: { precio: 9990, stock: 12 },
  overrides: [{ when: { talla: "XL" }, values: { precio: 10990, stock: 0 } }],
};

const result = override(entity, behavior, { talla: ["XL"] });

result.values; // { precio: 10990, stock: 0 }
result.soldOut; // true
```

## `override(entity, behavior?, picked?)`

```ts
function override(entity: Entity, behavior?: Behavior | null, picked?: Selection): OverrideResult;
```

Resuelve una variación: aplica los pasos 1 a 6 del [algoritmo de resolución](https://jondotsoy.github.io/override/v1/). No muta `entity` ni `behavior`.

**Parámetros**

| Nombre | Tipo | Descripción |
| --- | --- | --- |
| `entity` | `Entity` | Documento `override/entity`. |
| `behavior` | `Behavior` (opcional) | Documento `override/behavior`. Si se pasa, su `id` debe ser el `behavior` de la entidad. Sin él, ver [sin behavior](#sin-behavior). |
| `picked` | `Record<string, string[]>` | Opciones elegidas por clave de dimensión. Opcional. Las dimensiones que no aparecen usan su `default`. |

Las opciones que no existen o tienen `available: false` se descartan, y las repetidas se cuentan una vez.

### Sin behavior

Si no pasas `behavior` (o pasas `undefined`/`null`), override.js infiere uno a partir de `picked` (`inferBehavior(picked)`, también exportada): cada clave de `picked` es una dimensión que actúa como `override` (comparación literal, sin mínimo ni máximo) y sus valores son las opciones.

- Sin `picked`, devuelve los `defaults`.
- Un override se aplica cuando todas las condiciones de su `when` calzan con lo elegido; si varios calzan sobre la misma clave, gana el último, y uno con más condiciones gana sobre uno de menos.
- Lo elegido que ningún `when` usa no tiene efecto ni da error.
- No hay sumas, multiplicaciones, `customize`, tipos de dimensión (`locale`, fechas, `semver`…) ni validación de opciones: para eso define un behavior.
- En la entidad, `behavior` es opcional.

```ts
override(aviso).values; // los defaults
override(aviso, undefined, { idioma: ["en"] }).values; // aplica los when con idioma: en
```

Caso completo: [entidad sin comportamiento](../../docs/casos-de-uso.md#entidad-sin-comportamiento-un-aviso-por-idioma-y-región).

**Retorno (`OverrideResult`)**

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `values` | `Record<string, any>` | La variación resuelta: `defaults` más los overrides que coinciden. |
| `selection` | `Record<string, string[]>` | Selección final por dimensión, ya completada con defaults y depurada. |
| `customization` | `Record<string, string[]>` | Opciones elegidas en dimensiones `customize`, por dimensión. Nunca afectan a `values`. |
| `complete` | `boolean` | `false` si alguna dimensión quedó con menos opciones que su `min`. |
| `incomplete` | `string[]` | Claves de las dimensiones incompletas. Una variación incompleta se puede mostrar, pero no pedir. |
| `soldOut` | `boolean` | `true` si existe `values.stock` numérico y es 0 o menos. |
| `trace` | `TraceStep[]` | Pasos de la resolución, en orden: `selection` (de dónde salió cada elección y qué se descartó), `defaults`, un paso por cada override aplicado (`override`, `replace`, `sum`, `subtract`, `multiply`, `divide` o `reducer`, con su `when`, su `index` y el valor `from` → `to`) y `customization`. |

El trace está activo por defecto. Para apagarlo (`trace` queda como `[]`) define `OVERRIDE_TRACE=0` (también `false`, `off` o `no`) como variable de ambiente, o en el navegador `globalThis.OVERRIDE_TRACE = false` antes de llamar a `override()`.

**Errores**

| Error | Cuándo |
| --- | --- |
| `RangeError` | Se eligen más opciones que el `max` de una dimensión. |
| `Error` | `entity.behavior` no coincide con `behavior.id`. |

**Ejemplos**

```ts
// Sin elección: se usan los defaults del comportamiento (blanco, M).
override(polera, ropa).values.precio; // 9990

// Varias claves se deciden por separado: gana el override con más condiciones.
override(polera, ropa, { color: ["negro"], talla: ["S"] }).values.stock; // 0

// Variación incompleta: XXL no está disponible, así que talla queda sin opción.
const r = override(polera, ropa, { talla: ["XXL"] });
r.complete; // false
r.incomplete; // ["talla"]

// Personalización: se entrega aparte y no cambia los valores.
override(polera, ropa, { empaque: ["regalo"] }).customization; // { empaque: ["regalo"] }

// Aritmética: multiplicar antes de sumar, y las sumas se acumulan.
override(clasica, hamburguesa, { tamano: ["doble"], extras: ["tocino", "queso"] }).values.precio; // 12565
```

## Valores y operaciones propias

> Esto **no es parte del estándar**: es una extensión exclusiva de override.js.

Las operaciones por nombre (`sum`, `subtract`, `multiply`, `divide`) solo operan números. Para operar valores propios de la app, por ejemplo un objeto `{ "$type": "currency", "currency": "CLP", "value": 50000 }`, `dimensions[].behavior` (y `operations[clave]`) puede ser un **reducer**: una función `(current, operand, { key, when }) => nuevo`. Como las funciones no existen en JSON, solo se usa desde código.

```ts
const dinero = (value: number) => ({ $type: "currency", currency: "CLP", value });

const behavior = {
  kind: "override/behavior",
  id: "ropa",
  dimensions: [{
    key: "talla", min: 1, max: 1, options: [{ value: "L" }],
    behavior: (a, b) => ({ ...a, value: a.value + b.value }),
  }],
};
// defaults.precio = dinero(50000); override talla L: precio = dinero(5000)
override(entity, behavior, { talla: ["L"] }).values.precio; // { $type: "currency", currency: "CLP", value: 55000 }
```

- Los reducers corren después de las operaciones estándar, en el orden de la lista de overrides. Si coinciden varias dimensiones y una tiene reducer, manda sobre las operaciones estándar de las otras.
- El trace los registra como un paso `reducer`.
- `override.behaviors.<nombre>` expone las operaciones estándar como reducers (`override`, `replace`, `sum`, `subtract`, `multiply`, `divide`). Usadas como `behavior` se tratan igual que su nombre, y se pueden componer dentro de un reducer propio: `(a, b) => ({ ...a, value: override.behaviors.sum(a.value, b.value) })`.
- `override.matchers.<nombre>` expone los matchers incluidos (`literal`, `locale`, …); también sirven como `type` de una dimensión.

## Matchers: el `type` de una dimensión

> Esto **no es parte del estándar**: es una extensión exclusiva de override.js. El formato solo define la comparación exacta.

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

**Documentación completa de cada type, con valores aceptados, sintaxis y ejemplos: [docs/matchers.md](https://github.com/JonDotsoy/override/blob/develop/docs/matchers.md).**

```ts
// una dimensión con un matcher propio
const prefijo = (pattern: string, value: string) => value.startsWith(pattern);
override(entity, { ...behavior, dimensions: [{ ...sku, type: prefijo }] }, { sku: ["POL-NEG"] });
```

Los matchers viven en `src/matchers.ts`. Los de fecha y hora usan [Temporal](https://tc39.es/proposal-temporal/) a través de `temporal-polyfill`, y `semver` el paquete del mismo nombre. El JSON Schema del formato no declara `type` en las dimensiones, así que un documento que lo use no valida contra `schemas/behavior.schema.json`.

## Tipos exportados

Tipos: `Entity`, `Behavior`, `Dimension`, `Option`, `OverrideRule`, `Operation`, `ArithmeticOperation`, `Selection`, `OverrideResult`, `TraceStep`, `Reducer`, `ReducerContext` y `Matcher`. Además, los matchers: `literal`, `locale`, `PlainDate`, `PlainDateTime`, `ZonedDateTime`, `PlainYearMonth`, `PlainMonthDay`, `PlainTime`, `PlainZoned`, `semver`, `defaultMatchers`, `matcherFor` y `withLogic`. También `behaviors` (las operaciones estándar como reducers, también disponibles como `override.behaviors`). `override` también se exporta por defecto.

## Con bun

El paquete vive en `packages/override/`. Desde esa carpeta, `bun test` ejecuta los tests, `bun run typecheck` revisa los tipos y `bun run build` genera `dist/` (JS con `bun build` y declaraciones `.d.ts` con `tsc`).

## Licencia

[MIT](./LICENSE) © Jonathan Delgado ([jon.soy](https://jon.soy)).
