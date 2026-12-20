<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/logo-dark.svg">
    <img src="./assets/logo-light.svg" alt="override.json" width="460">
  </picture>
</p>

# override.json

**override.json es un formato.** No es una herramienta, ni una librería, ni un servicio. Es un estándar que define cómo describir, sobre objetos JSON, una entidad y todas sus variaciones: el **formato override.json**.

Este repositorio contiene la introducción al formato (este documento), su [JSON Schema](./schemas) y [ejemplos](./examples) que se validan con tests. Cualquier sistema, en cualquier lenguaje, puede leer y escribir documentos override siguiendo estas reglas.

> **La especificación normativa es el [estándar v1](https://jondotsoy.github.io/override/v1/).** Si este README y el estándar difieren, manda el estándar. Este documento lo presenta con ejemplos y consejos, y la [página de documentación](https://jondotsoy.github.io/override/) suma demos interactivas.

## Inicio rápido

Dos documentos JSON y una llamada. El **comportamiento** dice qué dimensiones existen y cómo afectan los valores; la **entidad** guarda los valores por defecto y lo que cambia con cada opción.

```json
{
  "kind": "override/behavior",
  "id": "ropa",
  "dimensions": [
    { "key": "color", "behavior": "override", "min": 1, "max": 1, "default": ["blanco"], "options": [{ "value": "blanco" }, { "value": "negro" }] },
    { "key": "talla", "behavior": "override", "min": 1, "max": 1, "default": ["M"], "options": [{ "value": "M" }, { "value": "XL" }] }
  ]
}
```

```json
{
  "kind": "override/entity",
  "id": "polera-basica",
  "behavior": "ropa",
  "defaults": { "titulo": "Polera básica blanca", "precio": 9990, "stock": 12 },
  "overrides": [
    { "when": { "color": "negro" }, "values": { "titulo": "Polera básica negra" } },
    { "when": { "talla": "XL" }, "values": { "precio": 10990, "stock": 4 } }
  ]
}
```

Con [override.js](#overridejs) (`npm install override.js`):

```js
import { override } from "override.js";

override(entity, behavior).values;
// { titulo: "Polera básica blanca", precio: 9990, stock: 12 }

override(entity, behavior, { color: ["negro"], talla: ["XL"] }).values;
// { titulo: "Polera básica negra", precio: 10990, stock: 4 }
```

Una sola entidad entrega todas las variaciones: no hace falta una fila por color y talla. El resto de este documento explica el formato en detalle.

## Índice

- [Inicio rápido](#inicio-rápido)
- [Por qué existe](#por-qué-existe)
- [Concepto clave: variaciones](#concepto-clave-variaciones)
- [Dos responsabilidades, dos documentos](#dos-responsabilidades-dos-documentos)
- [Documento de comportamiento](#documento-de-comportamiento)
- [Documento de entidad](#documento-de-entidad)
- [Cómo se resuelve una variación](#cómo-se-resuelve-una-variación)
- [Casos de uso](#casos-de-uso)
- [¿Por qué varias dimensiones y no una sola?](#por-qué-varias-dimensiones-y-no-una-sola)
- [¿override.json o schema.org `ProductGroup`?](#overridejson-o-schemaorg-productgroup)
- [Ejemplos](#ejemplos)
- [Validación con JSON Schema](#validación-con-json-schema)
- [Límites](#límites)
- [Consejos](#consejos): cuándo dividir entidades en vez de agregar dimensiones, no usar propiedades como interruptores, personalizar en el extremo, cálculos de negocio aparte (IVA), e i18n en dos procesos
- [Guías](#guías)
- [override.js](#overridejs)

## Por qué existe

El formato se define por dos motivos, inspirados en [cómo guardan sus datos los sistemas de gran volumen](#inspiración-objetos-json-en-buckets).

**1. Crear variantes de datos tiene que ser fácil.** Una playera, una hamburguesa, un libro o cualquier artefacto real tiene variaciones: talla, color, tamaño, edición, extras. Cada variación puede cambiar el precio, el stock, el título, la descripción, la ficha técnica, la imagen principal o las imágenes de la galería. override.json permite describir todo eso en **un solo objeto** que representa la entidad completa.

**2. La base de datos no debería cargar con responsabilidades técnicas.** En la industria es común guardar cada variante como una fila: la polera S, la polera M, la polera L, cada una por color. Eso multiplica los registros (millones de filas en un catálogo grande), duplica información y obliga a la base de datos a resolver algo que no es funcional sino meramente técnico: cómo se combinan las variaciones. Con override, la base de datos guarda **una fila por polera**, y la resolución de las variaciones vive en un objeto aparte.

### Inspiración: objetos JSON en buckets

override.json nace de cómo trabajan los sistemas de grandes volúmenes: la entidad completa se guarda como un **objeto JSON en un bucket** (almacenamiento de objetos, como S3, Google Cloud Storage o R2), y la base de datos guarda solo lo necesario para buscar y relacionar.

```
 Base de datos (índice)                     Bucket (objetos JSON)
 ┌────────────────────────────────┐         ┌──────────────────────────────────────┐
 │ id             polera-basica   │         │ entities/polera-basica.json          │
 │ categoria      poleras         │ ──────► │   defaults, overrides                │
 │ precio_desde   9990            │         │ behaviors/ropa.json                  │
 │ objeto         entities/...    │         │   dimensiones, operaciones           │
 └────────────────────────────────┘         └──────────────────────────────────────┘
   una fila por entidad                       todo el detalle y las variaciones
```

Este reparto tiene tres efectos:

- **Bases de datos optimizadas para buscar.** Las tablas solo tienen las columnas por las que se filtra u ordena (categoría, precio desde, disponibilidad), con índices pequeños y rápidos. Los textos, imágenes, fichas técnicas y variaciones no ocupan espacio en la base de datos.
- **Menos tamaño.** Una entidad es una fila y un objeto, no una fila por cada combinación. Los valores comunes se escriben una vez en `defaults` y los comportamientos se comparten entre miles de entidades.
- **Respuestas más rápidas.** Para mostrar una entidad basta con leer un objeto por su clave: no hay joins ni consultas por variante. El objeto se puede cachear o servir desde una CDN, y las variaciones se resuelven en el servidor o en el cliente.

El formato está pensado para:

- Sistemas de inventario.
- Galerías de productos, ítems o artefactos.
- Tiendas, menús y catálogos.
- Plataformas CMS que producen contenido según una variación, como el locale o la región: un mismo artículo, página o ficha entrega su título, textos, imágenes o precios en el idioma y para el mercado que corresponde.
- Cualquier plataforma que almacena ítems con variaciones.

Cada plataforma le da un uso distinto, pero override normaliza un formato común para todas ellas.

En un CMS, `locale` y `region` pueden ser dimensiones: una dimensión `locale` con opciones `es-CL`, `en-US` y `pt-BR`, y un override `{ "when": { "locale": "en-US" }, "values": { "titulo": "Basic tee" } }`. El contenido se guarda una vez y cada variante solo declara lo que cambia. Si además hay variaciones de producto, conviene resolver el idioma en un proceso aparte (ver [consejos](#si-tu-app-usa-i18n-resuelve-en-dos-procesos)).

### Ejemplo: una tienda de poleras

| Modelo tradicional (una fila por variante) | Modelo override |
| --- | --- |
| `polera-basica-blanco-S`, `polera-basica-blanco-M`, `polera-basica-negro-S`, … 3 colores × 5 tallas = 15 filas, con precio, título e imagen repetidos. | 1 fila: `polera-basica`. Sus valores por defecto y sus overrides (qué cambia con cada talla o color) están en un documento de entidad. |

Las ventajas:

- Construir estas plataformas es más sencillo.
- La base de datos es considerablemente más pequeña: no hay que manejar millones de registros con sus variaciones.
- Cada variación puede personalizar cualquier dato: títulos, descripciones, información técnica, imagen, galería.
- Los formularios se generan a partir de la definición, de forma dinámica.
- La lógica de negocio se reutiliza entre muchos productos.
- Las reglas son claras y se comparten entre front y back (ver abajo).

### Reglas claras: el mismo cálculo en el front y en el back

Resolver una variación es una función pura: recibe la entidad, el comportamiento y la selección, y devuelve los valores. No consulta la base de datos ni depende de un servicio. Como las reglas viven en dos documentos JSON y no en código escondido en cada sistema, **el mismo cálculo se ejecuta igual en el front y en el back**.

En un carrito de compra eso permite validar un ítem al instante en el cliente (precio, disponibilidad, título de la variación elegida) sin una llamada al servidor, y que el back repita exactamente el mismo cálculo al confirmar la compra, en vez de ser el único lugar donde se puede recalcular.

```js
// Front: muestra el precio al elegir y valida el ítem del carrito
const { values } = override(hamburguesa, comportamiento, { tamano: "doble", extras: ["queso"] });

// Back: al confirmar, el mismo código con los mismos documentos
const { values: confirmado } = override(hamburguesa, comportamiento, item.seleccion);
```

La lógica es simple y transparente: cualquiera puede leer los `when` y las operaciones de un documento y saber por qué un ítem cuesta lo que cuesta. El back sigue siendo la fuente de verdad (nunca confíes en un precio enviado por el cliente), pero ya no es el único que sabe calcularlo. Los impuestos y descuentos siguen [en otro componente](#los-cálculos-de-negocio-van-en-otro-componente).

## Concepto clave: variaciones

> **Una entidad, muchas variaciones.** Un solo objeto describe la entidad completa, y sus **variaciones** lo personalizan.

El vocabulario del formato:

| Término | Qué es |
| --- | --- |
| **Entidad** | El objeto real: una playera, una hamburguesa, un libro. Un solo documento. |
| **Dimensión** | Un eje de variación: talla, color, tamaño, extras. |
| **Opción** | Un valor posible de una dimensión: `S`, `M`, `L`; `tocino`, `queso`. |
| **Variación** | Una combinación de opciones elegidas, por ejemplo color `negro` y talla `S`. |
| **Override** | Una regla de la entidad: *cuando* se eligen ciertas opciones (`when`), estos valores cambian (`values`). Es la variación por dimensión. |
| **Comportamiento** | Cómo afecta cada dimensión a los valores: sobrescribir, reemplazar, sumar, restar, multiplicar, dividir o solo personalizar. |

Según el *match* entre las opciones elegidas y las dimensiones de cada override, la entidad entrega un valor distinto. Un solo objeto entrega muchas variaciones.

## Dos responsabilidades, dos documentos

El formato separa dos responsabilidades:

```
 ┌───────────────────────────────┐        ┌───────────────────────────────┐
 │  Documento de comportamiento  │        │      Documento de entidad     │
 │  kind: override/behavior      │◄───────│  kind: override/entity        │
 │                               │ usa    │                               │
 │  · dimensiones y opciones     │        │  · valores por defecto        │
 │  · operación de cada dimensión│        │  · overrides (when → values)  │
 │  · mínimo, máximo, defaults   │        │                               │
 │  = lógica de negocio          │        │  = datos, sin lógica          │
 │  = define el formulario       │        │                               │
 └───────────────────────────────┘        └───────────────────────────────┘
        reutilizable por                          una por cada
        muchas entidades                          entidad real
```

- **La entidad (los datos).** El documento de la camisa solo necesita los valores que esa camisa puede tener en cada una de sus variaciones. Respeta su formato y **no contiene lógica de negocio**.
- **El comportamiento (la lógica y el formulario).** Otro documento define las dimensiones y cómo se comporta cada una. Como está aislado, **se reutiliza**: el mismo comportamiento `ropa` sirve para una polera y para un polerón, y un comportamiento `hamburguesa` sirve para todo un menú.

Esta separación permite definir la lógica de negocio aislada de la lógica del producto, y construir formularios dinámicos: un formulario se dibuja leyendo el documento de comportamiento (una dimensión con `max: 1` es un selector único, con `max > 1` es una selección múltiple, `min >= 1` la hace obligatoria).

## Documento de comportamiento

Schema: [`schemas/behavior.schema.json`](./schemas/behavior.schema.json)

```json
{
  "$schema": "https://jondotsoy.github.io/override/v1/schemas/behavior.schema.json",
  "kind": "override/behavior",
  "id": "ropa",
  "label": "Prendas con color y talla",
  "dimensions": [
    {
      "key": "talla",
      "label": "Talla",
      "behavior": "override",
      "min": 1,
      "max": 1,
      "default": ["M"],
      "options": [
        { "value": "S", "label": "S" },
        { "value": "M", "label": "M" },
        { "value": "XXL", "label": "XXL", "available": false }
      ]
    }
  ]
}
```

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `kind` | `"override/behavior"` | Identifica el tipo de documento. |
| `id` | clave | Identificador del comportamiento. Las entidades lo referencian en `behavior`. |
| `label`, `description` | texto | Opcionales, para personas. |
| `dimensions[]` | lista | Las dimensiones, en el orden en que se presentan. |
| `dimensions[].key` | clave | Única dentro del comportamiento. La usan los overrides en `when`. |
| `dimensions[].label` | texto | Nombre visible. |
| `dimensions[].behavior` | operación | Cómo afecta la dimensión a los valores. Ver [operaciones](#operaciones). |
| `dimensions[].operations` | objeto | Opcional. Operación por clave de valor que reemplaza a `behavior` para esa clave. No se permite en dimensiones `customize`. |
| `dimensions[].min` | entero ≥ 0 | Mínimo de opciones a elegir. `0` = opcional. |
| `dimensions[].max` | entero ≥ 1 | Máximo de opciones. `1` = una sola. |
| `dimensions[].default` | lista de claves | Opciones preelegidas (sus `value`). |
| `dimensions[].options[]` | lista | Cada opción: `value` (clave), `label` y, solo para apagarla sin borrarla, `available: false`. |

### Operaciones

La propiedad `behavior` (comportamiento) de una dimensión dice qué hace un override con los valores cuando esa dimensión está en su `when`:

| Operación | Efecto sobre cada valor del override |
| --- | --- |
| `override` | **Sobrescribe.** Si el valor actual y el nuevo son objetos, se combinan clave a clave (las claves que no vienen se conservan). En cualquier otro caso, reemplaza. |
| `replace` | **Reemplaza** el valor completo, también si es un objeto. |
| `sum` | **Suma** el valor al actual. Para extras con costo. |
| `subtract` | **Resta** el valor al actual. Para descuentos. |
| `multiply` | **Multiplica** el valor actual. Para recargos o tamaños proporcionales. |
| `divide` | **Divide** el valor actual. |
| `customize` | **No cambia valores.** Lo elegido viaja como personalización (por ejemplo «Sin: tomate»). Una dimensión `customize` no puede aparecer en `when`. |

Las operaciones aritméticas (`sum`, `subtract`, `multiply`, `divide`) solo operan números: aplican cuando el valor por defecto de la clave y el del override son números. Con cualquier otro valor (texto, imagen, objetos como `{ "$type": "currency", "value": 50000 }`…) la clave se reemplaza o combina, salvo que `operations` diga otra cosa. Para operar valores propios, override.js permite que `behavior` sea una función reducer (ver [reducers](./docs/reducers.md)).

## Documento de entidad

Schema: [`schemas/entity.schema.json`](./schemas/entity.schema.json)

```json
{
  "$schema": "https://jondotsoy.github.io/override/v1/schemas/entity.schema.json",
  "kind": "override/entity",
  "id": "polera-basica",
  "behavior": "ropa",
  "defaults": { "titulo": "Polera básica blanca", "precio": 9990, "stock": 12, "imagen": "blanco.jpg" },
  "overrides": [
    { "when": { "talla": "XL" }, "values": { "precio": 10990, "stock": 4 } },
    { "when": { "color": "negro" }, "values": { "titulo": "Polera básica negra", "imagen": "negro.jpg" } },
    { "when": { "color": "negro", "talla": "S" }, "values": { "stock": 0 } }
  ]
}
```

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `kind` | `"override/entity"` | Identifica el tipo de documento. |
| `id` | clave | Clave de la entidad. Es lo único que la base de datos necesita indexar. |
| `behavior` | clave | `id` del documento de comportamiento que define sus dimensiones. |
| `defaults` | objeto | Valor de partida de cada clave. Define qué claves existen. El formato no define los valores: ver [valores](#valores). |
| `overrides[]` | lista | Reglas de variación. |
| `overrides[].when` | objeto | Clave de dimensión → `value` de opción. Se cumple si todas las opciones indicadas están elegidas. Varias claves significan «y». No puede estar vacío. |
| `overrides[].values` | objeto | Solo las claves que cambian. Las que no aparecen conservan su valor. |

### Valores

**El formato no define el valor de cada propiedad.** override.json define las claves, cuándo cambian y cómo se combinan, pero no qué contiene cada valor. Un valor puede ser cualquier valor JSON:

```json
{
  "defaults": {
    "precio": 9990,
    "titulo": "Polera básica",
    "destacado": false,
    "descuento": null,
    "tallas-cercanas": ["S", "L"],
    "imagen": { "src": "polera/blanco.jpg", "alt": "Polera blanca", "ancho": 1200, "alto": 1600 },
    "ficha": {
      "material": { "nombre": "Algodón", "porcentaje": 100 },
      "cuidados": ["Lavar en frío", "No usar secadora"]
    }
  }
}
```

El significado de cada valor lo decide la plataforma que consume el documento: un número puede ser un precio o un stock, un texto puede ser un título o una clave de traducción, un objeto puede ser una imagen con sus medidas o una ficha técnica completa. Las únicas restricciones son las de las operaciones:

- `sum`, `subtract`, `multiply` y `divide` solo operan números (el valor por defecto y el del override deben serlo); para valores propios (objetos), `behavior` puede ser una función reducer (override.js).
- `override` combina objetos clave a clave; con cualquier otro valor, reemplaza.
- `replace` reemplaza el valor, sea cual sea.

### Reglas de claves

Toda clave (`id`, `behavior`, `key` de dimensión, `value` de opción, claves de `defaults`) es un identificador sin espacios ni tildes: letras ASCII, dígitos y guiones (`tres-cuartos`, `polera-basica`, `XL`).

## Cómo se resuelve una variación

Resolver una variación es calcular los valores finales de una entidad para unas opciones elegidas. Las entradas son tres: el documento de entidad, su documento de comportamiento y la selección (por ejemplo `{ "color": ["negro"], "talla": ["S"] }`).

### Paso 1: completar la selección

Para cada dimensión del comportamiento:

- Si no se eligió nada, se usa su `default`.
- Se descartan las opciones que no existen o tienen `available: false`.
- Si hay más opciones que `max`, la selección es inválida.
- Si hay menos que `min`, la variación queda **incompleta**: se puede mostrar, pero no se puede pedir.

### Paso 2: partir de los valores por defecto

`vals` es una copia de `defaults`. Toda clave que ningún override toque conserva este valor.

### Paso 3: encontrar los overrides que coinciden

Un override coincide si **todas** las parejas de su `when` están en la selección. En dimensiones de varias opciones basta con que la opción esté entre las elegidas. Un override que nombra una dimensión no elegida no coincide.

### Paso 4: decidir la operación de cada valor

Cada clave de `values` se aplica con una operación, que sale de las dimensiones de su `when`: `operations[clave]` si existe, si no, el `behavior` de la dimensión.

- Si alguna dimensión pide una operación aritmética (`sum`, `subtract`, `multiply`, `divide`) y la clave es numérica, se usa esa.
- Si no, se usa `replace` si alguna dimensión lo pide, y `override` en cualquier otro caso.
- Un mismo override no puede pedir dos operaciones aritméticas distintas para la misma clave (el documento sería inválido).

### Paso 5: aplicar por fases

Los valores se aplican en tres fases, siempre en este orden:

| Fase | Operaciones | Orden dentro de la fase |
| --- | --- | --- |
| 1 | `override`, `replace` | Por especificidad (ver abajo). |
| 2 | `multiply`, `divide` | Orden de la lista `overrides`. |
| 3 | `sum`, `subtract` | Orden de la lista `overrides`. |

Primero se fija el valor base, luego se escala y al final se suman los agregados. Así, un tamaño doble multiplica el precio base, pero no los extras que se suman después.

### Paso 6: personalización y disponibilidad

- Las opciones elegidas en dimensiones `customize` se entregan aparte, como personalización (por ejemplo «Sin: Tomate»).
- Si existe la clave `stock` y su valor final es 0 o menos, la variación está agotada.

### Prioridad cuando coinciden muchos `when`

Es común que varios overrides coincidan a la vez y toquen la misma clave. La regla es: **gana el más específico**.

1. **Más condiciones gana.** En la fase 1 los overrides se aplican de menos a más condiciones en `when`. Cada uno escribe encima del anterior, así que el último en aplicarse, el que tiene más condiciones, es el que queda.
2. **Con empate, gana el que está más abajo en la lista.** Si dos overrides tienen la misma cantidad de condiciones, se aplican en el orden de `overrides`, y el posterior escribe encima.
3. **Solo compiten por las claves que comparten.** Cada clave se decide por separado. Un override general puede aportar el título y uno específico el stock: los dos se aplican.
4. **Las sumas y multiplicaciones no compiten: se acumulan.** En las fases 2 y 3 se aplican todos los overrides que coinciden, uno tras otro. Dos extras elegidos suman los dos.
5. **`override` combina objetos.** Si dos overrides escriben la misma clave de tipo objeto con `override`, se combinan clave a clave y, para cada clave interna, vale la misma prioridad. Con `replace`, el ganador reemplaza el objeto completo.

Ejemplo con la polera, color negro y talla S:

| Orden | Override | Condiciones | Qué escribe |
| --- | --- | --- | --- |
| 1 | `{ "talla": "XL" }` | 1 | No coincide: talla no es XL. |
| 2 | `{ "color": "negro" }` | 1 | Título, tono, sku, imagen y galería negros. |
| 3 | `{ "color": "rojo" }` | 1 | No coincide. |
| 4 | `{ "color": "negro", "talla": "S" }` | 2 | `stock: 0`. Gana sobre cualquier stock de overrides de 1 condición. |

Resultado: polera negra con el precio por defecto (9.990) y stock 0, agotada. Si además existiera `{ "talla": "S" }` con `"stock": 20`, igual quedaría stock 0, porque el override de dos condiciones es más específico.

Si quieres que un override general gane sobre uno específico, el diseño está al revés: mueve ese valor a `defaults` o agrega un override con más condiciones.

### Pseudocódigo

```
seleccion = completar(seleccion, comportamiento)
vals = copia(entidad.defaults)
M = entidad.overrides
  .map((o, indice) => { o, indice })
  .filter(({ o }) => every(o.when, (dim, opcion) => seleccion[dim].includes(opcion)))

fase1 = M.sortBy(({ o, indice }) => [cantidad(o.when), indice])
para cada { o } en fase1:
  para cada (clave, valor) en o.values con operación override o replace:
    vals[clave] = operación == override ? combinar(vals[clave], valor) : valor

para cada { o } en M (en orden):
  para cada (clave, valor) en o.values con operación multiply o divide:
    vals[clave] = operación == multiply ? vals[clave] * valor : vals[clave] / valor

para cada { o } en M (en orden):
  para cada (clave, valor) en o.values con operación sum o subtract:
    vals[clave] = operación == sum ? vals[clave] + valor : vals[clave] - valor

personalizacion = opciones elegidas en dimensiones customize
```

Claves con significado convencional (opcionales): `stock` (si su valor final es 0 o menos, la variación está agotada); la clave `precio` (o `price`) es el precio que se muestra.

## Casos de uso

Tres casos que el formato cubre bien. Cada uno tiene una demo interactiva en la [página de documentación](https://jondotsoy.github.io/override/#casos-de-uso) y el detalle con documentos de ejemplo en [docs/casos-de-uso.md](./docs/casos-de-uso.md).

- **Sitio web con contenido por región, idioma y tema claro/oscuro.** Una portada se guarda una vez y tres dimensiones (`idioma`, `region`, `tema`) cambian textos, moneda y precio, y colores. Un override con varias condiciones cubre un cruce concreto, como español desde EE. UU.
- **Galería de productos.** Una camisa, un zapato o una cama con distintos tamaños y colores son una entidad cada uno: el color cambia el tono y la galería de imágenes, y la talla o el tamaño cambian precio y stock.
- **Restaurante con una hamburguesa personalizable.** Los ingredientes que entran (`extras`, `sum`) suman precio y calorías, y los que salen (`sin`, `customize`) viajan en el pedido sin alterar los valores. El tamaño multiplica antes de sumar.

Antes de modelar tu caso, revisa [cuándo conviene dividir entidades en vez de agregar dimensiones](#no-todo-es-una-dimensión-divide-las-entidades-según-el-negocio).

## ¿Por qué varias dimensiones y no una sola?

Muchos formatos parecidos resuelven variaciones con **una sola dimensión**. Por ejemplo, la localización de un CMS o un archivo i18n tienen un objeto por locale, y un parche JSON o un overlay de configuración se aplica sobre una sola base. Funciona mientras haya un único eje. override.json admite varias dimensiones combinadas porque los ítems reales casi nunca varían en un solo eje:

- **Las variaciones reales se cruzan.** Una polera varía por color *y* por talla. Una ficha de un CMS varía por locale *y* por región: `es` en Chile y `es` en España comparten el texto pero no el precio ni la moneda.
- **Una sola dimensión obliga a enumerar combinaciones.** Para usarla habría que inventar una dimensión `variante` con opciones `negro-S`, `negro-M`, `blanco-S`… Es exactamente la explosión de filas que el formato quiere evitar, ahora movida al JSON: 3 colores × 5 tallas son 15 opciones, y con una dimensión más se multiplican otra vez.
- **Cada dato depende de una parte de la variación.** El tono y la imagen dependen solo del color, el precio solo de la talla y el stock de ambos. Con varias dimensiones se escribe cada override una vez, en el nivel en que ocurre: `{ "color": "negro" }` cambia la imagen en todas las tallas, y `{ "color": "negro", "talla": "S" }` cambia solo el stock de esa combinación. Con una sola dimensión habría que repetir la imagen negra en cada talla.
- **Cada dimensión tiene su propio comportamiento.** La talla reemplaza, los extras suman, el tamaño multiplica y «sin tomate» solo personaliza. Si todo fuera un único eje, esas reglas no se podrían separar ni reutilizar.
- **Se reutiliza por partes.** Una dimensión `talla` o `locale` se define una vez en un comportamiento y sirve para muchas entidades. Los formularios también se construyen así: un selector por dimensión, no una lista con todas las combinaciones.

Una sola dimensión sigue siendo un caso válido del formato: un comportamiento con solo `locale` es la localización clásica de un CMS. override.json no la reemplaza, la generaliza.

## ¿override.json o schema.org `ProductGroup`?

No compiten: **se complementan**. [`ProductGroup`](https://schema.org/ProductGroup) es un formato de **publicación**: describe cada variante ya resuelta para que un buscador la entienda. override.json es un formato de **definición**: describe cómo se obtienen esas variantes. Lo habitual es guardar y editar override, y generar `ProductGroup` a partir de él (ver la [guía](./docs/json-ld-product-group.md)).

override.json aporta dos cosas que `ProductGroup` no tiene:

- **No repite valores.** En un `ProductGroup` cada variante lleva todos sus datos, aunque sean iguales a los de las demás. En override, un valor se escribe una vez en `defaults` y vale para todas las variantes, o una vez en un override y vale para un grupo de ellas. En el ejemplo de la polera, el JSON-LD repite el precio, la moneda, el material y la descripción en las 12 variantes; en override el precio aparece en `defaults` y en un solo override (talla XL), y el material, solo en `defaults`.
- **Ofrece operaciones.** `ProductGroup` solo enumera valores finales. override.json puede sumar, restar, multiplicar, dividir, sobrescribir o reemplazar según lo que se elija. Eso permite personalizaciones que no se pueden enumerar razonablemente: extras que se acumulan, recargos por tamaño, descuentos, o elecciones que solo personalizan el pedido.

| | override.json | schema.org `ProductGroup` |
| --- | --- | --- |
| Propósito | Definir y editar las variaciones | Publicar las variantes para buscadores |
| Valores compartidos | Una vez, en `defaults` o en un override | Repetidos en cada variante |
| Combinaciones | Se calculan a partir de las dimensiones | Se enumeran una por una |
| Operaciones | `override`, `replace`, `sum`, `subtract`, `multiply`, `divide`, `customize` | No tiene |
| Lógica reutilizable | Sí, en el documento de comportamiento | No |
| Dimensiones | Cualquiera | Las que acepta `variesBy` |

## Ejemplos

Los ejemplos completos están en [`examples/`](./examples) y se validan en cada ejecución de los tests.

| Archivo | Qué muestra |
| --- | --- |
| [`behaviors/ropa.json`](./examples/behaviors/ropa.json) | Color y talla que sobrescriben, empaque que solo personaliza. |
| [`behaviors/hamburguesa.json`](./examples/behaviors/hamburguesa.json) | Tamaño que multiplica, extras que suman, ingredientes que se quitan. |
| [`entities/polera-basica.json`](./examples/entities/polera-basica.json) | Título, descripción, imagen, galería y ficha técnica que cambian por variación. |
| [`entities/poleron.json`](./examples/entities/poleron.json) | Otra entidad que reutiliza el comportamiento `ropa`. |
| [`entities/hamburguesa-clasica.json`](./examples/entities/hamburguesa-clasica.json) | Precio y calorías calculados con multiplicaciones y sumas. |

Resultados de `polera-basica`:

| Variación | Resultado |
| --- | --- |
| blanco, M | Valores por defecto: «Polera básica blanca», 9.990, stock 12. |
| blanco, XL | Precio 10.990, stock 4. La ficha conserva material y gramaje, y cambia el largo a 76 cm (`override` combina objetos). |
| negro, M | «Polera básica negra», sku `POL-BAS-NEG`, imagen y galería del color negro. |
| negro, S | Como negro, M, y además stock 0: agotada. El override con dos condiciones es más específico y gana. |

Resultados de `hamburguesa-clasica`:

| Variación | Precio | Calorías |
| --- | --- | --- |
| simple | 6.990 | 650 |
| simple + tocino + queso | 6.990 + 1.290 + 790 = 9.070 | 940 |
| doble + tocino + queso | 6.990 × 1,5 + 1.290 + 790 = 12.565 | 1.395 |
| simple, sin tomate | 6.990, con la personalización «Sin: Tomate» | 650 |

## Validación con JSON Schema

Los dos documentos tienen su JSON Schema (draft 2020-12):

- [`schemas/behavior.schema.json`](./schemas/behavior.schema.json): documentos `override/behavior`.
- [`schemas/entity.schema.json`](./schemas/entity.schema.json): documentos `override/entity`.

Su `$id` incluye la versión del estándar: `https://jondotsoy.github.io/override/v1/schemas/<nombre>.schema.json`. Un documento puede declararlo con `$schema` para tener autocompletado y validación en el editor (ver [Cómo crear un documento override](./docs/crear-un-documento.md#paso-1-opcional-declarar-schema)).

JSON Schema valida la forma de cada documento por separado. Hay reglas que relacionan campos o documentos entre sí y que un validador debe comprobar aparte:

- `min` ≤ `max`, y `max` no supera la cantidad de opciones.
- `default` solo contiene opciones existentes y disponibles, y no supera `max`.
- Las claves de dimensión y los `value` de opción no se repiten.
- `behavior` de la entidad apunta a un comportamiento existente.
- Cada `when` usa dimensiones y opciones existentes en ese comportamiento, y ninguna dimensión `customize`.
- Cada clave de `values` existe en `defaults`.
- Los valores de operaciones aritméticas son numéricos, y no se divide por cero.

El [estándar v1](https://jondotsoy.github.io/override/v1/) distingue su fuerza: son **DEBE** las claves únicas (dimensiones y opciones), que `when` use dimensiones existentes y ninguna `customize`, y que `behavior` apunte a un comportamiento existente; son **DEBERÍA** `min` ≤ `max` y que cada clave de `values` exista en `defaults`. Los tests de este repositorio comprueban todas.

Los tests de este repositorio ([`packages/override/test/`](./packages/override/test)) comprueban el schema y estas reglas contra los ejemplos y contra documentos inválidos:

```sh
cd packages/override
bun install
bun test
```

## Límites

override.json resuelve bien un problema concreto: un ítem con variaciones. Fuera de eso tiene límites que conviene conocer antes de adoptarlo.

**Del formato**

- **Las condiciones son solo «y».** Un `when` se cumple si todas sus parejas están elegidas. No hay «o», negación («cualquier color menos negro») ni comparaciones; para eso hay que escribir un override por caso. override.js agrega patterns por dimensión con los [matchers](./docs/matchers.md), pero son una extensión de la librería, no del estándar.
- **Los valores no dependen de otros valores.** Un override no puede decir «el precio es el costo más 30 %» ni leer otra clave. Las operaciones aritméticas solo actúan sobre el mismo valor y solo con números; para algo más, override.js acepta un reducer, que tampoco es parte del estándar.
- **Las listas se reemplazan completas.** Un override no puede agregar ni quitar un elemento de una lista (por ejemplo, una foto de la galería): escribe la lista entera.
- **Las combinaciones específicas siguen costando.** Las dimensiones evitan una fila por combinación, pero cada excepción para un cruce concreto (`color` + `talla`) es un override más. Con muchas dimensiones y muchas excepciones, la entidad crece y se vuelve difícil de revisar.
- **No valida el significado de los valores.** El formato no sabe que `precio` es un precio ni que `imagen` es una URL. La validación de tipos y reglas de negocio queda en la plataforma que lo consume.

**Del uso**

- **No es un sistema de inventario.** `stock` es un dato más del documento: no reserva unidades, no maneja concurrencia ni descuenta ventas. Si el stock cambia a cada minuto, debe vivir en un sistema transaccional y unirse al resultado.
- **Buscar entre variaciones requiere resolverlas.** La base de datos guarda una fila por entidad, así que una consulta como «todas las poleras negras talla S con stock» no se puede hacer con un índice directo. Hay que resolver las variaciones y precalcular un índice de búsqueda aparte.
- **Un documento, un solo dueño.** Toda la entidad es un documento: no hay permisos por clave ni por override, y dos personas que editan la misma entidad compiten por el mismo archivo. Tampoco define historial ni versiones; eso depende de dónde se guarde.
- **No decide qué contenido mostrar.** Personaliza cómo se ve un contenido, no qué contenido va en una página, ni a quién o cuándo mostrar una campaña. Ver [Personaliza en el extremo, no en el origen](#personaliza-en-el-extremo-no-en-el-origen) y [No uses propiedades como interruptores de personalización](#no-uses-propiedades-como-interruptores-de-personalización).
- **No reemplaza al i18n.** Puede guardar traducciones simples, pero no maneja plurales, formatos de mensajes ni interpolación. Ver [Si tu app usa i18n, resuelve en dos procesos](#si-tu-app-usa-i18n-resuelve-en-dos-procesos).

## Consejos

### No todo es una dimensión: divide las entidades según el negocio

Que el formato admita muchas dimensiones no significa que convenga modelar todo como una sola entidad con variaciones. Antes de agregar una dimensión, pregúntate si las variantes son **el mismo producto** o **productos distintos que se parecen**. La respuesta la da el negocio, no el formato.

**Cuándo dividir.** Una tienda que vende en dos países puede guardar sus productos en una entidad con una dimensión `region`, pero casi nunca vale la pena. En cada país cambian los ingredientes, la calidad, los proveedores, la normativa e incluso la vigencia de los productos. Lo mejor es dividir: **una tienda por región, y en cada tienda una entidad distinta por producto**. Cada entidad queda simple, cada equipo administra solo lo suyo y un cambio en Chile no arriesga el catálogo de Perú.

```
Una entidad con dimensión region (evitar)      Una tienda por región (recomendado)
hamburguesa-clasica                            tienda-cl/hamburguesa-clasica
  when region: cl → ingredientes, precio…      tienda-pe/hamburguesa-clasica
  when region: pe → ingredientes, precio…
```

**Cuándo una dimensión sí conviene.** Cuando el producto es realmente el mismo en todas partes y solo cambia cómo se presenta. Es el caso del contenido digital: tarjetas de regalo, suscripciones, visores, descargas o las páginas de un sitio web. Ahí publicar el contenido multirregión con una dimensión `region` es viable y ahorra duplicar todo.

| Señal | Mejor dividir en entidades | Una dimensión basta |
| --- | --- | --- |
| Composición | Cambian ingredientes, materiales o proveedores | El producto es idéntico |
| Ciclo de vida | Cada variante tiene su propia vigencia o calidad | Se publica y retira al mismo tiempo |
| Responsables | Equipos distintos administran cada variante | Un solo equipo lo mantiene |
| Qué cambia | Casi todos los valores | Pocos valores: precio, moneda, textos |

**Acota las dimensiones.** Cada dimensión nueva multiplica las combinaciones que alguien tiene que revisar. Mantén solo las que el cliente realmente elige o que el negocio realmente necesita, y con pocas opciones.

**Piensa en quien edita.** Para quienes crean y editan contenido (content authors y content editors), una entidad con muchas dimensiones y overrides cruzados es difícil de leer y fácil de romper. Muchas veces es mejor **dividir que sobrepersonalizar**: dos entidades claras se editan con más confianza que una con veinte overrides.

### No uses propiedades como interruptores de personalización

Evita agregar propiedades a la entidad cuyo único fin es activar una personalización desde fuera, por ejemplo un booleano `mostrarBannerPromo` que la app lee para decidir si muestra un banner de promoción. Cada campaña, prueba A/B o experimento suma otra propiedad, y una misma entrada puede terminar con cientos de ellas. El diseño de la entrada se vuelve difícil de entender y de editar, y los datos del producto quedan mezclados con decisiones de presentación que cambian cada semana.

La entidad debe describir **qué es** el ítem. **Cuándo y a quién** mostrarle algo es un contexto que conviene resolver con herramientas hechas para eso: un servicio de feature flags, un motor de campañas o un componente de la app que decida según el usuario, la fecha o el experimento.

```jsonc
// Evitar: la entidad acumula interruptores de campañas
{ "defaults": { "titulo": "Hamburguesa clásica", "mostrarBannerPromo": true, "mostrarBadgeNuevo": false, "promoCyberDay": true } }

// Mejor: la entidad solo guarda el producto; el feature flag decide el banner
{ "defaults": { "titulo": "Hamburguesa clásica", "precio": 6990 } }
```

### Personaliza en el extremo, no en el origen

La personalización con override.json vive **en el extremo de tu solución**: en el contenido de cada pieza. No uses una entrada para decidir **qué contenido se muestra**.

En una página web, una entidad puede personalizar sus textos, imágenes, fotos y galerías según la región, el idioma o el tema. Lo que no conviene es usar esa entrada para definir qué bloques, productos o banners aparecen en el home. Esa composición, qué se muestra, en qué orden y a quién, es tarea de otra herramienta: el CMS que arma la página, un motor de recomendaciones o un servicio de feature flags.

- **override.json responde:** «¿cómo se ve este contenido para esta variación?».
- **Otra herramienta responde:** «¿qué contenido va en esta página?».

Mantener separadas las dos preguntas evita que una entidad termine haciendo de página, de menú y de configuración a la vez.

### Los cálculos de negocio van en otro componente

override.json entrega el valor de la variación, no el precio final de una boleta. Impuestos, descuentos por cupón o recargos de despacho dependen del país, del cliente o del momento, y conviene aplicarlos en **otro componente** que recibe el resultado.

Con la hamburguesa: la entidad resuelve que la variación elegida cuesta 100. Un componente de impuestos recibe ese 100 y aplica el IVA, por ejemplo el 19 % de Chile, y el total a pagar queda en 119.

```
override/entity ──▶ override() ──▶ precio: 100 ──▶ componente de impuestos (+ IVA 19 %) ──▶ 119
```

```js
const { values } = override(hamburguesa, comportamiento, seleccion); // values.precio = 100

// Otro componente, fuera de override.json:
const conIva = (precio, tasa = 0.19) => precio * (1 + tasa);
conIva(values.precio); // 119
```

No guardes el IVA como un override con `multiply` ni como una dimensión `pais`: mezclaría una regla fiscal con los datos del producto, y un cambio de tasa obligaría a editar cada entidad. La [demo del restaurante](https://jondotsoy.github.io/override/#caso-restaurante) muestra el subtotal que entrega override.json y, aparte, el componente que aplica el IVA.

### Si tu app usa i18n, resuelve en dos procesos

Cuando una entidad tiene variaciones (color, talla) y además se traduce, no mezcles el locale con las dimensiones de la variación. Sepáralo en **dos procesos que se ejecutan en orden**:

1. **Primero, las variaciones.** Se resuelve el documento de la entidad con las opciones elegidas. Los textos no salen traducidos: salen como claves de traducción.
2. **Después, el i18n.** Sobre el resultado del primer proceso, se traducen esas claves al locale pedido. Puede hacerlo el sistema de i18n que ya usa la app o un segundo documento override con una sola dimensión `locale`.

Proceso 1, la entidad (extracto):

```json
{
  "kind": "override/entity",
  "id": "polera-basica",
  "behavior": "ropa",
  "defaults": { "precio": 9990, "titulo": "polera-basica-titulo-blanco" },
  "overrides": [
    { "when": { "color": "negro" }, "values": { "titulo": "polera-basica-titulo-negro" } }
  ]
}
```

Con color negro, el resultado es `{ "precio": 9990, "titulo": "polera-basica-titulo-negro" }`.

Proceso 2, las traducciones como documento override:

```json
{
  "kind": "override/entity",
  "id": "polera-basica-i18n",
  "behavior": "locale",
  "defaults": {
    "polera-basica-titulo-blanco": "Polera básica blanca",
    "polera-basica-titulo-negro": "Polera básica negra"
  },
  "overrides": [
    {
      "when": { "locale": "en-US" },
      "values": {
        "polera-basica-titulo-blanco": "Basic white tee",
        "polera-basica-titulo-negro": "Basic black tee"
      }
    }
  ]
}
```

Con `en-US`, la clave `polera-basica-titulo-negro` se traduce como «Basic black tee», y el resultado final es `{ "precio": 9990, "titulo": "Basic black tee" }`.

Por qué conviene separarlos:

- **No se multiplican los overrides.** Si el locale fuera otra dimensión, cada texto que cambia por color tendría que repetirse por idioma. En dos procesos, agregar un idioma no toca la entidad y agregar un color no obliga a tocar las traducciones de los demás.
- **Cada proceso tiene un responsable.** Quien administra el catálogo trabaja en las variaciones; quien traduce solo ve textos, sin precios ni stock.
- **Se reutiliza lo que ya existe.** El segundo proceso puede ser la librería de i18n de la app, con su formato de mensajes, sus plurales y su caché.

## Guías

- [Cómo crear un documento override](./docs/crear-un-documento.md): paso a paso para escribir un comportamiento y una entidad, empezando (opcionalmente) por declarar `$schema` con el `$id` del schema para tener autocompletado y validación.
- [De override a JSON-LD `ProductGroup`](./docs/json-ld-product-group.md): cómo publicar una entidad y sus variaciones como datos estructurados de schema.org para buscadores ([ejemplo de salida](./examples/json-ld/polera-basica.productgroup.json)).
- [Casos de uso](./docs/casos-de-uso.md): sitio web por región, idioma y tema; galería de productos; restaurante con una hamburguesa personalizable.
- [Matchers](./docs/matchers.md): el `type` de una dimensión de override.js, con la sintaxis y los formatos de valor de cada tipo (idiomas, fechas y horas, zonas, versiones y matchers propios).
- [Reducers](./docs/reducers.md): `behavior` como función propia de override.js para operar valores que no son números, con `override.behaviors`.

## Relación con el editor de variaciones

El editor de variaciones (prototipo interactivo) usa el mismo modelo con otros nombres:

| Editor | Formato override |
| --- | --- |
| JSON de dimensiones | Documento de comportamiento (`override/behavior`), ahora reutilizable con su propio `id`. |
| JSON de variantes | Documento de entidad (`override/entity`). |
| `item` | `id` de la entidad, y `behavior` para apuntar al comportamiento. |
| `matches[]` | `overrides[]`. |
| `behavior`: `override`, `sum`, `customize` | Los mismos, más `replace`, `subtract`, `multiply` y `divide`. |

## override.js

**Instalar desde npm:** [`override.js` en npmjs.com](https://www.npmjs.com/package/override.js)

```sh
npm install override.js
```

Implementación de referencia del algoritmo en `packages/override/src/override.ts`. Sus dependencias en tiempo de ejecución son [`temporal-polyfill`](https://github.com/fullcalendar/temporal-polyfill), que usan los matchers de fecha y hora, y [`semver`](https://github.com/npm/node-semver), para el matcher de versiones.

```ts
import { override } from "override.js";

const result = override(entity, behavior, {
  color: ["negro"],
  talla: ["S"],
});

result.values.titulo; // "Polera básica negra"
result.soldOut; // true (stock 0)
```

### `override(entity, behavior, picked?)`

```ts
function override(entity: Entity, behavior: Behavior, picked?: Selection): OverrideResult;
```

Resuelve una variación: aplica los pasos 1 a 6 del [algoritmo de resolución](#cómo-se-resuelve-una-variación). No muta `entity` ni `behavior`.

**Parámetros**

| Nombre | Tipo | Descripción |
| --- | --- | --- |
| `entity` | `Entity` | Documento `override/entity`. |
| `behavior` | `Behavior` | Documento `override/behavior`. Su `id` debe ser el `behavior` de la entidad. |
| `picked` | `Record<string, string[]>` | Opciones elegidas por clave de dimensión. Opcional. Las dimensiones que no aparecen usan su `default`. |

Las opciones que no existen o tienen `available: false` se descartan, y las repetidas se cuentan una vez.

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

### Valores y operaciones propias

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

### Matchers: el `type` de una dimensión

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

**Documentación completa de cada type, con valores aceptados, sintaxis y ejemplos: [docs/matchers.md](./docs/matchers.md).**

```ts
// una dimensión con un matcher propio
const prefijo = (pattern: string, value: string) => value.startsWith(pattern);
override(entity, { ...behavior, dimensions: [{ ...sku, type: prefijo }] }, { sku: ["POL-NEG"] });
```

Los matchers viven en `src/matchers.ts`. Los de fecha y hora usan [Temporal](https://tc39.es/proposal-temporal/) a través de `temporal-polyfill`, y `semver` el paquete del mismo nombre. El JSON Schema del formato no declara `type` en las dimensiones, así que un documento que lo use no valida contra `schemas/behavior.schema.json`.

### Tipos exportados

Tipos: `Entity`, `Behavior`, `Dimension`, `Option`, `OverrideRule`, `Operation`, `ArithmeticOperation`, `Selection`, `OverrideResult`, `TraceStep`, `Reducer`, `ReducerContext` y `Matcher`. Además, los matchers: `literal`, `locale`, `PlainDate`, `PlainDateTime`, `ZonedDateTime`, `PlainYearMonth`, `PlainMonthDay`, `PlainTime`, `PlainZoned`, `semver`, `defaultMatchers`, `matcherFor` y `withLogic`. También `behaviors` (las operaciones estándar como reducers, también disponibles como `override.behaviors`). `override` también se exporta por defecto.

### Con bun

El paquete vive en `packages/override/`. Desde esa carpeta, `bun test` ejecuta los tests, `bun run typecheck` revisa los tipos y `bun run build` genera `dist/` (JS con `bun build` y declaraciones `.d.ts` con `tsc`).

## Licencia

[MIT](./LICENSE) © Jonathan Delgado ([jon.soy](https://jon.soy)).
