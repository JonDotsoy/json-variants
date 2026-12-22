# Cómo crear un documento JSON Variants

Esta guía arma, paso a paso, los dos documentos de JSON Variants: primero las **dimensiones** (`json-variants/dimensions`), que definen qué se puede elegir, y después la **entidad** (`json-variants/entity`), que guarda los datos y sus variaciones.

Si ya tienes las variaciones en una tabla de Excel o CSV, no hace falta escribir la entidad a mano: [`compile`](../packages/override/README.md#compilerows-dimensions-options) la genera a partir de las filas.

El ejemplo es una taza que se vende en dos colores y dos tamaños.

## Paso 1 (opcional): declarar `$schema`

Empieza el documento con la propiedad `$schema` y, como valor, el `$id` del schema que corresponde a su tipo:

| Documento | `$schema` |
| --- | --- |
| Dimensiones | `https://jondotsoy.github.io/json-variants/v1/schemas/dimensions.schema.json` |
| Entidad | `https://jondotsoy.github.io/json-variants/v1/schemas/entity.schema.json` |

```json
{
  "$schema": "https://jondotsoy.github.io/json-variants/v1/schemas/dimensions.schema.json"
}
```

Con eso, editores como VS Code descargan el schema y te dan autocompletado, la descripción de cada campo y errores mientras escribes. El `v1` del `$id` es la versión del estándar: el documento queda atado a esa versión.

El paso es opcional. `$schema` no cambia cómo se resuelve una variación, y un documento sin él es igual de válido. Si trabajas dentro de este repositorio, también puedes apuntar al archivo local con una ruta relativa, como hacen los [ejemplos](../examples/): `"$schema": "../../schemas/dimensions.schema.json"`.

## Paso 2: crear las dimensiones

### 2.1 Identifica el documento

Agrega `kind` con el valor `json-variants/dimensions` y un `id`. El `id` es una clave: letras, dígitos, guiones y guiones bajos, sin espacios ni tildes. `label` y `description` son opcionales y sirven para personas.

```json
{
  "$schema": "https://jondotsoy.github.io/json-variants/v1/schemas/dimensions.schema.json",
  "kind": "json-variants/dimensions",
  "id": "tazas",
  "label": "Tazas con color y tamaño"
}
```

### 2.2 Agrega las dimensiones

Cada dimensión es una forma en que el producto puede variar. Para cada una define:

- `key`: la clave que usarán los overrides en `when`.
- `label`: el nombre visible en el formulario.
- `min` y `max` (opcionales): cuántas opciones se pueden elegir. Si se omiten, valen `1` y `1`: un selector único y obligatorio. Escríbelos solo para apartarte de eso.
- `default` (opcional): las opciones preelegidas.
- `options`: la lista de opciones, cada una con `value` y `label`.

```json
{
  "$schema": "https://jondotsoy.github.io/json-variants/v1/schemas/dimensions.schema.json",
  "kind": "json-variants/dimensions",
  "id": "tazas",
  "label": "Tazas con color y tamaño",
  "dimensions": [
    {
      "key": "color",
      "label": "Color",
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

Este documento se reutiliza: todas las tazas de la tienda pueden apuntar a las mismas dimensiones `tazas`.

### 2.3 Si algo se acumula, declara `push`

Una propiedad se sobrescribe siempre. Si varias opciones elegidas a la vez deben aportar cada una su valor, declara la propiedad con `operation: "push"`. Por ejemplo, para vender la taza con accesorios se agregan dos elementos a `dimensions`: lo que se elige y la propiedad que se acumula.

```json
[
  {
    "key": "accesorios", "label": "Accesorios", "min": 0, "max": 2,
    "options": [{ "value": "tapa", "label": "Tapa" }, { "value": "cuchara", "label": "Cuchara" }]
  },
  { "key": "precio_accesorios", "operation": "push" }
]
```

La segunda no lleva `min`, `max` ni `options`: no se elige y no aparece en los formularios. En la entidad los valores van sueltos (`"precio_accesorios": 0` en `defaults`, `990` y `590` en cada override) y el resultado es una lista, `[0, 990, 590]`, que tu aplicación suma. La taza de esta guía no lo necesita.

## Paso 3: crear la entidad

### 3.1 Identifica la entidad y sus dimensiones

Igual que en el paso 1, puedes declarar `$schema`, ahora con el schema de entidad. Después agrega `kind: "json-variants/entity"`, el `id` de la entidad y, en `dimensions`, el `id` del documento del paso 2.

```json
{
  "$schema": "https://jondotsoy.github.io/json-variants/v1/schemas/entity.schema.json",
  "kind": "json-variants/entity",
  "id": "taza-logo",
  "dimensions": "tazas"
}
```

### 3.2 Escribe los valores por defecto

`defaults` es la variación de partida, la que corresponde a las opciones por defecto de las dimensiones (blanca y chica). También define qué claves existen: un override DEBERÍA usar solo claves que estén aquí (el [estándar v1](https://jondotsoy.github.io/json-variants/v1/) lo recomienda y los tests de este repositorio lo comprueban). Los valores pueden ser cualquier valor JSON (ver [valores](../README.md#valores)).

```json
"defaults": {
  "titulo": "Taza con logo blanca",
  "precio": 5990,
  "stock": 30,
  "imagen": "taza-logo/blanca.jpg"
}
```

### 3.3 Agrega los overrides

Cada override dice **cuándo** (`when`: dimensión → opción) y **qué cambia** (`values`: solo las claves que cambian). Varias claves en `when` significan «y». Los overrides que coinciden se aplican en el orden de la lista y gana el último, así que las excepciones van al final. Un override no cambia el tipo de una propiedad: si `precio` es un número en `defaults`, sigue siendo un número.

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
  "$schema": "https://jondotsoy.github.io/json-variants/v1/schemas/entity.schema.json",
  "kind": "json-variants/entity",
  "id": "taza-logo",
  "dimensions": "tazas",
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

Resuelve cada variación a mano o con [json-variants](../README.md#json-variants) y confirma que entrega lo que esperas:

| Variación | Resultado |
| --- | --- |
| blanco, chica | Los valores por defecto: «Taza con logo blanca», 5.990, stock 30. |
| negro, chica | «Taza con logo negra», imagen negra, 5.990, stock 30. |
| blanco, grande | «Taza con logo blanca», 7.490, stock 12. |
| negro, grande | «Taza con logo negra», imagen negra, 7.490 y stock 0: agotada. |

```ts
import { override } from "json-variants";

override(entity, dimensions, { color: ["negro"], tamano: ["grande"] });
```

También puedes abrir los dos documentos en el [editor](https://jondotsoy.github.io/json-variants/es/editor/) del sitio de documentación para ver las variaciones en vivo: acepta el JSON o una URL en los query params `dimensions` y `entry`.

Por último, revisa las reglas que relacionan los dos documentos y que JSON Schema no comprueba por sí solo (ver [validación con JSON Schema](../README.md#validación-con-json-schema)): `dimensions` apunta a un documento que existe, cada `when` usa dimensiones y opciones de ese documento, y cada clave de `values` existe en `defaults`.
