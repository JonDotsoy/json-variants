# Cómo crear un documento override

Esta guía arma, paso a paso, los dos documentos de override.json: primero el **comportamiento** (`override/behavior`), que define las dimensiones, y después la **entidad** (`override/entity`), que guarda los datos y sus variaciones.

El ejemplo es una taza que se vende en dos colores y dos tamaños.

## Paso 1 (opcional): declarar `$schema`

Empieza el documento con la propiedad `$schema` y, como valor, el `$id` del schema que corresponde a su tipo:

| Documento | `$schema` |
| --- | --- |
| Comportamiento | `https://jondotsoy.github.io/override/v1/schemas/behavior.schema.json` |
| Entidad | `https://jondotsoy.github.io/override/v1/schemas/entity.schema.json` |

```json
{
  "$schema": "https://jondotsoy.github.io/override/v1/schemas/behavior.schema.json"
}
```

Con eso, editores como VS Code descargan el schema y te dan autocompletado, la descripción de cada campo y errores mientras escribes. El `v1` del `$id` es la versión del estándar: el documento queda atado a esa versión.

El paso es opcional. `$schema` no cambia cómo se resuelve una variación, y un documento sin él es igual de válido. Si trabajas dentro de este repositorio, también puedes apuntar al archivo local con una ruta relativa, como hacen los [ejemplos](../examples/): `"$schema": "../../schemas/behavior.schema.json"`.

## Paso 2: crear el comportamiento

### 2.1 Identifica el documento

Agrega `kind` con el valor `override/behavior` y un `id`. El `id` es una clave: letras ASCII, dígitos y guiones, sin espacios ni tildes. `label` y `description` son opcionales y sirven para personas.

```json
{
  "$schema": "https://jondotsoy.github.io/override/v1/schemas/behavior.schema.json",
  "kind": "override/behavior",
  "id": "tazas",
  "label": "Tazas con color y tamaño"
}
```

### 2.2 Agrega las dimensiones

Cada dimensión es una forma en que el producto puede variar. Para cada una define:

- `key`: la clave que usarán los overrides en `when`.
- `label`: el nombre visible en el formulario.
- `behavior`: la [operación](../README.md#operaciones) que aplica sobre los valores (`override`, `replace`, `sum`, `subtract`, `multiply`, `divide` o `customize`).
- `min` y `max`: cuántas opciones se pueden elegir. `min: 1, max: 1` es un selector único y obligatorio.
- `default`: las opciones preelegidas.
- `options`: la lista de opciones, cada una con `value` y `label`.

```json
{
  "$schema": "https://jondotsoy.github.io/override/v1/schemas/behavior.schema.json",
  "kind": "override/behavior",
  "id": "tazas",
  "label": "Tazas con color y tamaño",
  "dimensions": [
    {
      "key": "color",
      "label": "Color",
      "behavior": "override",
      "min": 1,
      "max": 1,
      "default": ["blanco"],
      "options": [
        { "value": "blanco", "label": "Blanco" },
        { "value": "negro", "label": "Negro" }
      ]
    },
    {
      "key": "tamano",
      "label": "Tamaño",
      "behavior": "override",
      "min": 1,
      "max": 1,
      "default": ["chica"],
      "options": [
        { "value": "chica", "label": "Chica (250 ml)" },
        { "value": "grande", "label": "Grande (400 ml)" }
      ]
    }
  ]
}
```

Antes de seguir, revisa las reglas que el schema no alcanza a comprobar: `min` ≤ `max`, `max` no supera la cantidad de opciones, `default` solo usa opciones que existen y ni las `key` ni los `value` se repiten.

Este documento se reutiliza: todas las tazas de la tienda pueden apuntar al mismo comportamiento `tazas`.

## Paso 3: crear la entidad

### 3.1 Identifica la entidad y su comportamiento

Igual que en el paso 1, puedes declarar `$schema`, ahora con el schema de entidad. Después agrega `kind: "override/entity"`, el `id` de la entidad y, en `behavior`, el `id` del comportamiento del paso 2.

```json
{
  "$schema": "https://jondotsoy.github.io/override/v1/schemas/entity.schema.json",
  "kind": "override/entity",
  "id": "taza-logo",
  "behavior": "tazas"
}
```

### 3.2 Escribe los valores por defecto

`defaults` es la variación de partida, la que corresponde a las opciones por defecto del comportamiento (blanca y chica). También define qué claves existen: un override DEBERÍA usar solo claves que estén aquí (el [estándar v1](https://jondotsoy.github.io/override/v1/) lo recomienda y los tests de este repositorio lo comprueban). Los valores pueden ser cualquier valor JSON (ver [valores](../README.md#valores)).

```json
"defaults": {
  "titulo": "Taza con logo blanca",
  "precio": 5990,
  "stock": 30,
  "imagen": "taza-logo/blanca.jpg"
}
```

### 3.3 Agrega los overrides

Cada override dice **cuándo** (`when`: dimensión → opción) y **qué cambia** (`values`: solo las claves que cambian). Varias claves en `when` significan «y», y el override con más condiciones gana sobre los demás.

```json
"overrides": [
  { "when": { "color": "negro" }, "values": { "titulo": "Taza con logo negra", "imagen": "taza-logo/negra.jpg" } },
  { "when": { "tamano": "grande" }, "values": { "precio": 7490, "stock": 12 } },
  { "when": { "color": "negro", "tamano": "grande" }, "values": { "stock": 0 } }
]
```

El documento completo:

```json
{
  "$schema": "https://jondotsoy.github.io/override/v1/schemas/entity.schema.json",
  "kind": "override/entity",
  "id": "taza-logo",
  "behavior": "tazas",
  "defaults": {
    "titulo": "Taza con logo blanca",
    "precio": 5990,
    "stock": 30,
    "imagen": "taza-logo/blanca.jpg"
  },
  "overrides": [
    { "when": { "color": "negro" }, "values": { "titulo": "Taza con logo negra", "imagen": "taza-logo/negra.jpg" } },
    { "when": { "tamano": "grande" }, "values": { "precio": 7490, "stock": 12 } },
    { "when": { "color": "negro", "tamano": "grande" }, "values": { "stock": 0 } }
  ]
}
```

## Paso 4: comprobar el resultado

Resuelve cada variación a mano o con [override.js](../README.md#overridejs) y confirma que entrega lo que esperas:

| Variación | Resultado |
| --- | --- |
| blanco, chica | Los valores por defecto: «Taza con logo blanca», 5.990, stock 30. |
| negro, chica | «Taza con logo negra», imagen negra, 5.990, stock 30. |
| blanco, grande | «Taza con logo blanca», 7.490, stock 12. |
| negro, grande | «Taza con logo negra», imagen negra, 7.490 y stock 0: agotada. |

```ts
import { override } from "override.js";

override(entity, behavior, { color: ["negro"], tamano: ["grande"] });
```

También puedes abrir los dos documentos en el [editor](https://jondotsoy.github.io/override/es/editor/) del sitio de documentación para ver las variaciones en vivo: acepta el JSON o una URL en los query params `behavior` y `entry`.

Por último, revisa las reglas que relacionan los dos documentos y que JSON Schema no comprueba por sí solo (ver [validación con JSON Schema](../README.md#validación-con-json-schema)): `behavior` apunta a un comportamiento que existe, cada `when` usa dimensiones y opciones de ese comportamiento (y ninguna dimensión `customize`), y cada clave de `values` existe en `defaults`.
