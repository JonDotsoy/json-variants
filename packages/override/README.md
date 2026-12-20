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

## `override(entity, behavior, picked?)`

| Parámetro | Descripción |
| --- | --- |
| `entity` | Documento `override/entity`. |
| `behavior` | Documento `override/behavior`; su `id` debe ser el `behavior` de la entidad. |
| `picked` | Opciones elegidas por dimensión (`Record<string, string[]>`). Las que faltan usan su `default`. |

Devuelve un `OverrideResult`:

| Campo | Descripción |
| --- | --- |
| `values` | La variación resuelta. |
| `selection` | Selección final por dimensión, completada con defaults y depurada. |
| `customization` | Opciones elegidas en dimensiones `customize`; no afectan a `values`. |
| `complete` / `incomplete` | `false` y las dimensiones que quedaron bajo su `min`. |
| `soldOut` | `true` si `values.stock` es un número ≤ 0. |
| `diagnostics` | Advertencias no fatales (ver [Errores y advertencias](#errores-y-advertencias)). `[]` si no hay. Siempre activo. |
| `trace` | Pasos de la resolución, para depurar. Se apaga con `OVERRIDE_TRACE=0`. |

XX más opciones que el `max` de una dimensión, y `Error` si la entidad apunta a otro comportamiento.

## Errores y advertencias

Todo problema es una instancia de la clase `Diagnostic` (que extiende `Error`), con `level`, `code`, `message` (siempre en inglés) y, según el caso, `dimension`, `value`, `index` y `key`. Las advertencias no se lanzan; los errores son subclases que `override()` lanza.

Las opciones no son estrictas: un valor que no calza con una opción da una **advertencia**, no un error. El valor se descarta (la API y el resultado no cambian).

### Advertencias (`result.diagnostics`, `level: "warning"`)

| `code` | Cuándo |
| --- | --- |
| `unknown-option` | Un valor de `picked` (o del `default`) no es una opción de la dimensión. |
| `unavailable-option` | El valor es una opción, pero con `available: false`. |
| `unknown-dimension` | `picked` trae una dimensión que el comportamiento no define. |
| `incomplete-selection` | La dimensión quedó bajo su `min` (`complete` es `false`). |
| `when-unknown-option` | El `when` de un override usa un valor que no es opción de la dimensión; ese override nunca se cumple. |
| `when-unknown-dimension` | El `when` de un override usa una dimensión inexistente; nunca se cumple. |

```js
const r = override(entity, behavior, { talla: ["xxl"] });
r.diagnostics[0].code; // "unknown-option"
r.diagnostics[0].message; // '"xxl" is not an option of "talla"; discarded'
```

### Errores (lanzados, `level: "error"`)

`override()` lanza estos tres errores; todos extienden `Diagnostic`:

1. **`BehaviorMismatchError`** (`behavior-mismatch`): la entidad apunta a otro comportamiento (`entity.behavior` ≠ `behavior.id`).
2. **`MaxExceededError`** (`max-exceeded`): se eligen más opciones que el `max` de una dimensión (`dimension` indica cuál).
3. **`NonNumericOperationError`** (`non-numeric-operation`): `sum`, `subtract`, `multiply` o `divide` reciben algo que no es número y no hay reducer propio (`key` indica la clave).

```js
try { override(entity, behavior, picked); }
catch (e) { if (e instanceof Diagnostic) console.error(e.code, e.dimension); }
```

> Antes se lanzaban `RangeError`, `TypeError` y `Error`; ahora son estas clases (todas extienden `Error`).

## Extensiones de override.js

Estas funciones no son parte del estándar:

- **Matchers** (`type` de una dimensión): `locale`, `PlainDate`, `ZonedDateTime`, `semver` y otros. Ver [matchers](https://github.com/JonDotsoy/override/blob/develop/docs/matchers.md).
- **Reducers**: `behavior` puede ser una función `(current, operand, { key, when }) => nuevo` para operar valores propios. Las operaciones estándar están en `override.behaviors`. Ver [reducers](https://github.com/JonDotsoy/override/blob/develop/docs/reducers.md).

## Licencia

[MIT](./LICENSE) © Jonathan Delgado ([jon.soy](https://jon.soy)).
