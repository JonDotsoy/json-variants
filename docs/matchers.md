# Matchers

Un **matcher** decide si lo que eligió la persona (`value`) cumple lo que dice el documento (`pattern`: el valor de una opción o de un `when`). Es una función `(pattern: string, value: string) => boolean`.

> **Los matchers no son parte del estándar override.json.** Son una extensión exclusiva de override.js. El formato solo define la comparación exacta (`literal`).

Cada dimensión elige su matcher con `type`. Sin `type` se usa `literal`.

```json
{ "key": "idioma", "behavior": "override", "type": "locale", "min": 1, "max": 1,
  "options": [{ "value": "es" }, { "value": "en" }] }
```

```ts
override(entity, behavior, { idioma: ["es-CL"] }); // aplica el override de when: { idioma: "es" }
```

El matcher se usa en dos lugares: para validar lo elegido contra las `options` de la dimensión, y para ver si un `when` coincide con la selección.

> El JSON Schema del formato no declara `type` en las dimensiones (`additionalProperties: false`), así que un documento que lo use no valida contra `schemas/behavior.schema.json`. Es un campo que solo entiende override.js.

## Los tipos

| `type` | Qué compara | Valor | Pattern |
| --- | --- | --- | --- |
| *(sin type)* / [`literal`](#literal) | Texto exacto | cualquier texto | el mismo texto |
| [`locale`](#locale) | Idiomas (`Intl.Locale`) | `es-CL` | `es`, `es-MX`, `zh-Hant` |
| [`PlainDate`](#plaindate) | Días | `2026-12-18` | `2026`, `2026-12`, `a..b`, `>=x` |
| [`PlainDateTime`](#plaindatetime) | Fecha y hora de pared | `2026-12-18T10:30` | igual que `PlainDate`, con hora |
| [`ZonedDateTime`](#zoneddatetime) | Instante con zona | `2026-12-18T23:30:00-03:00[America/Santiago]` | día, instante, `a..b`, `>=x` |
| [`PlainYearMonth`](#plainyearmonth) | Meses de un año | `2026-12` | `2026`, `2026-12`, `a..b`, `>=x` |
| [`PlainMonthDay`](#plainmonthday) | Día y mes, sin año | `12-18` | `12`, `12-18`, `12-20..01-05` |
| [`PlainTime`](#plaintime) | Horas del día | `10:30` | `10`, `10:30`, `22:00..06:00` |
| [`PlainZoned`](#plainzoned) | Solo la zona horaria | `…-03:00[America/Santiago]` | `America/Santiago`, `-03:00`, `UTC` |
| [`semver`](#semver) | Versiones | `1.2.3` | `^1.2.0`, `>=1 <2`, `1.x` |
| [función propia](#matcher-propio) | Lo que tú definas | texto | texto |

Todos los matchers incluidos aceptan además [lógica en el pattern](#lógica-en-el-pattern): `||` es OR y un espacio es AND.

Los tipos de fecha y hora se apoyan en [Temporal](https://tc39.es/proposal-temporal/) a través de [`temporal-polyfill`](https://github.com/fullcalendar/temporal-polyfill), y `semver` en el paquete [`semver`](https://github.com/npm/node-semver). Ambos son dependencias de ejecución de override.js. Un texto que el matcher no entiende (valor o pattern) **nunca coincide**: no lanza error.

## `literal`

Es el del estándar: compara texto exacto, distinguiendo mayúsculas.

| Pattern · value | Resultado |
| --- | --- |
| `POL` · `POL` | coincide |
| `POL` · `POL-NEG` | no |
| `pol` · `POL` | no |

Admite [lógica](#lógica-en-el-pattern): `1 || 2`. Un pattern que coincide entero, tal cual, también vale, así que un valor con espacios (`Talla grande`) funciona.

## `locale`

Lee `pattern` y `value` como etiquetas BCP 47 con `Intl.Locale`. El pattern puede ser más general que el value.

| Pattern | Regla | Ejemplos (pattern · value) |
| --- | --- | --- |
| `es` | Solo idioma: cubre cualquier script y región. | `es` · `es-CL` ✓ · `es` · `en` ✗ |
| `es-MX` | Idioma y región: la región debe ser la misma. | `es-MX` · `es-MX` ✓ · `es-MX` · `es-CL` ✗ |
| `zh-Hant` | Idioma y script: el script debe ser el mismo. | `zh-Hant` · `zh-Hant-TW` ✓ · `zh-Hans` · `zh-Hant-TW` ✗ |

- El idioma siempre debe ser igual. Un value más general no cubre a un pattern más específico (`es-CL` como pattern no coincide con el value `es`).
- Una etiqueta inválida solo coincide si pattern y value son idénticos.

## `PlainDate`

Sigue a `Temporal.PlainDate`: una fecha de calendario, sin zona ni instante. Solo cuenta el día.

**Value**: `2026-12-18`, o una fecha con hora (`2026-12-18T10:30:00`, `2026-12-18 08:00`) de la que se ignoran la hora, el offset y la zona (`…-03:00[America/Santiago]`). `Z` es inválido, porque marca un instante.

| Pattern | Regla | Ejemplos (pattern · value) |
| --- | --- | --- |
| `2026` | El año. | `2026` · `2026-12-18` ✓ |
| `2026-12` | El mes. | `2026-12` · `2026-12-18T10:30:00` ✓ · `2026-11` · `2026-12-18` ✗ |
| `2026-12-18` | Un día. | `2026-12-18` · `2026-12-18 08:00` ✓ |
| `a..b` | Rango, extremos incluidos. La hora de los extremos no cuenta. | `2026-12-01..2026-12-31` · `2026-12-18` ✓ |
| `>x` `>=x` `<x` `<=x` | Comparación por día contra una fecha. | `>2026-12-18` · `2026-12-18T23:00` ✗ |

Año y mes solos (`2026`, `2026-12`) valen solo como pattern directo, no dentro de rangos ni operadores. Una fecha que no existe (`2026-02-30`, mes 13) nunca coincide.

## `PlainDateTime`

Sigue a `Temporal.PlainDateTime`: fecha y hora de pared, sin zona ni instante.

**Value**: `2026-12-18T10:30`, `2026-12-18T10:30:15.123456789`, `2026-12-18 10:30`. El offset y la zona se ignoran; `Z` es inválido. Una fecha sin hora cuenta como las 00:00.

Mismos patterns que `PlainDate`, pero la hora cuenta:

| Pattern | Regla | Ejemplos (pattern · value) |
| --- | --- | --- |
| `2026`, `2026-12`, `2026-12-18` | Año, mes o día, sin mirar la hora. | `2026-12-18` · `2026-12-18 08:00` ✓ |
| `2026-12-18T10:30` | Esa fecha y hora exactas. | `2026-12-18T10:30` · `2026-12-18T10:30:00-03:00[America/Santiago]` ✓ · `…T10:30` · `…T10:31` ✗ |
| `a..b` | Rango. Un extremo con hora compara día y hora; uno solo con fecha, el día. | `2026-12-18T09:00..2026-12-18T11:00` · `2026-12-18T10:00` ✓ |
| `>x` `>=x` `<x` `<=x` | Comparación contra una fecha, o una fecha con hora. | `>2026-12-18T10:00` · `2026-12-18T10:00:01` ✓ |

## `ZonedDateTime`

Sigue a `Temporal.ZonedDateTime`: un instante con su zona.

**Value**: debe traer hora y offset (o `Z`), como `2026-12-18T23:30:00-03:00[America/Santiago]`. La zona entre corchetes es opcional; si está, el offset debe corresponder a esa zona (`-04:00` en diciembre en Santiago es inválido). Sin hora o sin offset (`2026-12-18`) nunca coincide.

| Pattern | Regla | Ejemplos (pattern · value) |
| --- | --- | --- |
| `2026`, `2026-12`, `2026-12-18` | Año, mes o día escrito **en la zona del value**. | `2026-12-19` · `2026-12-19T01:00:00+09:00[Asia/Tokyo]` ✓ · `2026-12-18` · ese mismo ✗ |
| `2026-12-19T02:30:00Z` | Un instante exacto (con `Z` u offset), sin importar la zona del value. | `…T02:30:00Z` · `2026-12-18T23:30:00-03:00` ✓ |
| `2026-12-18T23:30` | Una hora de pared, sin offset: se compara con la hora escrita en la zona del value. | `2026-12-18T23:30` · `2026-12-18T23:30:00-03:00` ✓ |
| `a..b` | Rango, extremos incluidos. Cada extremo es fecha, hora de pared o instante. | `2026-12-18T00:00:00Z..2026-12-19T00:00:00Z` · `2026-12-18T10:00:00-03:00` ✓ |
| `>x` `>=x` `<x` `<=x` | Comparación. Un límite solo fecha compara por día; con offset o `Z`, por instante. | `>2026-12-19T02:00:00Z` · `2026-12-18T23:30:00-03:00` ✓ |

La precisión es de nanosegundos.

## `PlainYearMonth`

Sigue a `Temporal.PlainYearMonth`: un mes de un año.

**Value**: `2026-12`, o una fecha o fecha con hora de la que se ignora el día (`2026-12-18T10:00:00`). `Z` es inválido.

| Pattern | Regla | Ejemplos (pattern · value) |
| --- | --- | --- |
| `2026` | El año. | `2026` · `2026-12` ✓ · `2026` · `2027-01` ✗ |
| `2026-12` | Ese mes. | `2026-12` · `2026-12-18` ✓ |
| `a..b` | Rango de meses, extremos incluidos. | `2026-01..2026-06` · `2026-06` ✓ |
| `>x` `>=x` `<x` `<=x` | Comparación. | `>2026-11` · `2026-12` ✓ · `>2026-12` · `2026-12` ✗ |

## `PlainMonthDay`

Sigue a `Temporal.PlainMonthDay`: un día de un mes, sin año. Sirve para cumpleaños y feriados fijos.

**Value**: `12-18` o `--12-18`, o una fecha o fecha con hora de la que se ignora el año. `02-29` es válido; `02-30` y el mes 13 no.

| Pattern | Regla | Ejemplos (pattern · value) |
| --- | --- | --- |
| `12` | El mes completo. | `12` · `12-18` ✓ |
| `12-18` `--12-18` | Ese día. Las dos escrituras valen igual. | `12-18` · `2026-12-18T10:00:00` ✓ |
| `a..b` | Rango de días. Si el inicio es mayor que el fin, cruza el fin de año. | `12-20..01-05` · `12-25` ✓ · `12-20..01-05` · `06-15` ✗ |
| `>x` `>=x` `<x` `<=x` | Comparan dentro del año calendario, sin cruzar. | `>12-17` · `12-18` ✓ |

## `PlainTime`

Sigue a `Temporal.PlainTime`: una hora de pared, sin fecha ni zona.

**Value**: `10:30`, `10:30:15`, `10:30:15.5`, `T10:30`, o una fecha con hora de la que se ignoran la fecha, el offset y la zona. Una fecha sin hora, o con `Z`, es inválida.

| Pattern | Regla | Ejemplos (pattern · value) |
| --- | --- | --- |
| `10` | La hora completa. | `10` · `10:30` ✓ · `11` · `10:30` ✗ |
| `10:30` | Esa hora exacta; los segundos omitidos valen 00. | `10:30` · `10:30:00` ✓ · `10:30` · `10:31` ✗ |
| `a..b` | Rango, extremos incluidos. Si el inicio es mayor que el fin, cruza la medianoche. | `09:00..17:00` · `17:00` ✓ · `22:00..06:00` · `23:30` ✓ |
| `>x` `>=x` `<x` `<=x` | Comparan dentro del día, sin cruzar la medianoche. | `>10:00` · `10:00:01` ✓ · `>10:00` · `10:00` ✗ |

La precisión es de nanosegundos.

## `PlainZoned`

Compara **solo la zona horaria**, con igualdad. Extrae la zona del value y la compara con el pattern; no mira la fecha ni la hora.

**Value**: un ZonedDateTime (`2026-12-18T23:30:00-03:00[America/Santiago]`), una fecha con offset (`2026-12-18T10:00:00-03:00`, `…Z`) o una zona suelta (`America/Santiago`, `-03:00`, `UTC`). Sin zona ni offset nunca coincide.

| Pattern | Regla | Ejemplos (pattern · value) |
| --- | --- | --- |
| `America/Santiago` | Una zona IANA. El value debe traer esa zona; el offset solo no basta. No distingue mayúsculas. | `America/Santiago` · `…-03:00[America/Santiago]` ✓ · `America/Santiago` · `…-03:00` ✗ |
| `-03:00` `-0300` `-03` | Un offset. Basta el offset del value. | `-03:00` · `2026-12-18T10:00:00-03:00` ✓ |
| `UTC` `Z` `+00:00` | UTC: las tres escrituras valen igual. | `UTC` · `2026-12-18T10:00:00Z` ✓ |

Es aparte de `ZonedDateTime`: ese compara el instante, este solo la zona. La zona y el offset se validan entre sí (`-04:00[America/Santiago]` en diciembre es inválido).

## `semver`

Compara versiones con el paquete `semver`. El value es una versión y el pattern es un rango.

**Value**: `1.2.3`, `v1.2.3`, `1.2.3-beta.1`, `1.2.3+build.5`. `1.2`, `01.2.3` o texto libre nunca coinciden.

| Pattern | Regla | Ejemplos (pattern · value) |
| --- | --- | --- |
| `1.2.3` | Versión exacta. | `1.2.3` · `v1.2.3` ✓ |
| `>=1.2.3` `<2.0.0` … | Comparadores. | `>=1.2.3` · `1.10.0` ✓ |
| `^1.2.3` | Compatible: no cambia la primera cifra distinta de cero. | `^1.2.3` · `1.9.9` ✓ · `^0.2.3` · `0.3.0` ✗ |
| `~1.2.3` | Solo cambia el parche. | `~1.2.3` · `1.2.9` ✓ · `~1.2.3` · `1.3.0` ✗ |
| `1.x` `1.2.*` `*` | Rangos x. | `1.x` · `1.9.9` ✓ |
| `1.2.3 - 2.3.4` | Rango de guion, extremos incluidos. | `1.2.3 - 2.3.4` · `2.0.0` ✓ |

Combinaciones: un espacio es AND y `||` es OR, igual que en la lógica de los otros matchers (`>=1.0.0 <2.0.0 || 3.x`). Un prerelease (`1.2.3-beta.1`) solo coincide con un rango que nombre un prerelease de esa misma versión (`>=1.2.3-alpha`); `^1.0.0` o `*` no lo cubren. Un pattern vacío o inválido nunca coincide.

## Lógica en el pattern

En todos los matchers incluidos (salvo `semver`, que ya trae la suya), un pattern puede combinar condiciones. `||` es OR y un espacio es AND; AND se evalúa antes que OR.

| Pattern | Significa |
| --- | --- |
| `1 \|\| 2` | 1 o 2. |
| `es \|\| en-US` | español de cualquier región, o inglés de EE. UU. |
| `>=2026-01-01 <=2026-12-31` | desde el 1 de enero y hasta el 31 de diciembre. |
| `>=06:00 <09:00 \|\| >=18:00 <22:00` | de 06 a 09, o de 18 a 22. |

- Cada término usa toda la sintaxis del type: rangos, operadores y parciales. Un término inválido no rompe a los demás; los vacíos se descartan (`1 ||` equivale a `1`).
- Se tolera un espacio entre un operador y su valor (`> 2026-12-18`) y entre fecha y hora (`2026-12-18 10:30`).
- Un solo `|` no tiene significado especial.
- AND sirve sobre todo para rangos y operadores: dos textos distintos en `literal` (`a b`) nunca pueden coincidir a la vez.

## Matcher propio

Si `type` es una **función**, es el matcher de la dimensión. Solo se puede desde código: un documento JSON no puede contener funciones.

```ts
const prefijo = (pattern: string, value: string) => value.startsWith(pattern);

override(entity, { ...behavior, dimensions: [{ ...sku, type: prefijo }] }, { sku: ["POL-NEG"] });
```

- La función recibe el pattern **tal cual**, sin la lógica `||` ni espacio. Para dársela, envuélvela con `withLogic(matcher)`; con `{ whole: true }` el pattern entero también vale antes de partirlo.
- Un `type` con un nombre que no existe lanza un `Error`.

## API

Se exportan desde `override.js`: `literal`, `locale`, `PlainDate`, `PlainDateTime`, `ZonedDateTime`, `PlainYearMonth`, `PlainMonthDay`, `PlainTime`, `PlainZoned`, `semver`, `defaultMatchers` (los incluidos, por nombre), `matcherFor(type)`, `withLogic(matcher, { whole? })` y el tipo `Matcher`.

## Operaciones custom (override.js)

En código, `dimensions[].behavior` (y `operations[clave]`) puede ser una función `(current, operand, { key, type, when }) => nuevo` que se usa como reducer de esa dimensión. Se ejecuta después de las operaciones estándar, en el orden de la lista de overrides, y no depende de `types`. Si una dimensión que coincide tiene reducer, manda sobre las operaciones estándar de las otras. No es JSON: el schema sigue exigiendo los nombres de operación.

Las operaciones estándar están disponibles como reducers en `override.behaviors` (`override`, `replace`, `sum`, `subtract`, `multiply`, `divide`). Usadas como `behavior`, el motor las trata igual que su nombre; también se pueden componer dentro de un reducer propio:

```ts
{ key: "talla", behavior: override.behaviors.sum, /* … */ }
{ key: "talla", behavior: (a, b) => ({ ...a, value: override.behaviors.sum(a.value, b.value) }), /* … */ }
```

Los matchers incluidos también cuelgan de la función: `override.matchers.<name>` (`literal`, `locale`, `PlainDate`, …, `semver`; es el mismo objeto que `defaultMatchers`). Sirven como `type` de una dimensión (`type: override.matchers.locale` equivale a `type: "locale"`) y para llamarlos directo: `override.matchers.literal("a", "a")`.
