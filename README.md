<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/logo-dark.svg">
    <img src="./assets/logo-light.svg" alt="JSON Variants" width="460">
  </picture>
</p>

# JSON Variants

> Antes se llamaba **override.json**, y su librería **override.js** (hoy [`json-variants`](https://www.npmjs.com/package/json-variants)). Los `kind` también cambiaron: `override/dimensions` y `override/entity` pasan a ser `json-variants/dimensions` y `json-variants/entity`, y los anteriores ya no son válidos.

**JSON Variants es un formato.** No es una herramienta, ni una librería, ni un servicio. Es un estándar que define cómo describir, sobre objetos JSON, una entidad y todas sus variaciones: el **formato JSON Variants**.

Este repositorio contiene la introducción al formato (este documento), su [JSON Schema](./schemas) y [ejemplos](./examples) que se validan con tests. Cualquier sistema, en cualquier lenguaje, puede leer y escribir documentos override siguiendo estas reglas.

> **La especificación normativa es el [estándar v1](https://jondotsoy.github.io/json-variants/v1/).** Si este README y el estándar difieren, manda el estándar. Este documento lo presenta con ejemplos y consejos, y la [página de documentación](https://jondotsoy.github.io/json-variants/) suma demos interactivas.

## Inicio rápido

Dos documentos JSON y una llamada. Las **dimensiones** dicen qué se puede elegir; la **entidad** guarda los valores por defecto y lo que cambia con cada opción.

```json
{
  "kind": "json-variants/dimensions",
  "id": "ropa",
  "dimensions": [
    { "key": "color", "label": "Color", "min": 1, "max": 1, "default": ["blanco"],
      "options": [{ "value": "blanco", "label": "Blanco" }, { "value": "negro", "label": "Negro" }] },
    { "key": "talla", "label": "Talla", "min": 1, "max": 1, "default": ["M"],
      "options": [{ "value": "M", "label": "M" }, { "value": "XL", "label": "XL" }] }
  ]
}
```

```json
{
  "kind": "json-variants/entity",
  "id": "polera-basica",
  "dimensions": "ropa",
  "defaults": { "titulo": "Polera básica blanca", "precio": 9990, "stock": 12 },
  "overrides": [
    { "when": { "color": "negro" }, "values": { "titulo": "Polera básica negra" } },
    { "when": { "talla": "XL" }, "values": { "precio": 10990, "stock": 4 } }
  ]
}
```

Con [json-variants](#json-variants) (`npm install json-variants`):

```js
import { override } from "json-variants";

override(entity, dimensions).values;
// { titulo: "Polera básica blanca", precio: 9990, stock: 12 }

override(entity, dimensions, { color: ["negro"], talla: ["XL"] }).values;
// { titulo: "Polera básica negra", precio: 10990, stock: 4 }
```

Una sola entidad entrega todas las variaciones: no hace falta una fila por color y talla. El resto de este documento explica el formato en detalle.

## Índice

- [Inicio rápido](#inicio-rápido)
- [La historia: cómo una tienda termina con una tabla imposible](#la-historia-cómo-una-tienda-termina-con-una-tabla-imposible)
- [Por qué existe](#por-qué-existe)
- [Concepto clave: variaciones](#concepto-clave-variaciones)
- [Dos responsabilidades, dos documentos](#dos-responsabilidades-dos-documentos)
- [Documento de dimensiones](#documento-de-dimensiones)
- [Documento de entidad](#documento-de-entidad)
- [Cómo se resuelve una variación](#cómo-se-resuelve-una-variación)
- [Casos de uso](#casos-de-uso)
- [¿Por qué varias dimensiones y no una sola?](#por-qué-varias-dimensiones-y-no-una-sola)
- [¿JSON Variants o schema.org `ProductGroup`?](#json-variants-o-schemaorg-productgroup)
- [Ejemplos](#ejemplos)
- [Validación con JSON Schema](#validación-con-json-schema)
- [Límites y consejos](#límites-y-consejos): los límites del formato y del uso, y cuándo dividir entidades en vez de agregar dimensiones
- [Guías](#guías)
- [json-variants](#json-variants)

## La historia: cómo una tienda termina con una tabla imposible

Este es un camino que mucha gente ha recorrido. Partes desarrollando una tienda de ropa y empiezas a construir tu galería.

**1. Los productos.** Tienes varios productos y cada uno tiene un nombre: «Camisa básica», «Camisa plus». Primera columna: `nombre`.

**2. Los colores.** La camisa básica y la camisa plus vienen en distintos colores. Segunda columna: `color`.

**3. Las tallas.** Cada camisa también tiene tallas. Tercera columna: `talla`.

**4. El SKU.** No se nos puede olvidar el SKU. Al principio la tienda usa el mismo SKU para todos los colores, aunque en el futuro eso va a cambiar. No importa: una columna `sku` con el mismo valor para todos.

**5. Las imágenes.** Al principio hay una sola imagen. Después marketing quiere una galería, y pasamos a una columna para la imagen referencial, una columna por cada foto de la galería, una columna especial por si hay video y otra por si hay una imagen 3D.

**6. La descripción.** Otra columna más.

Y así construimos una tabla que parece perfecta para soportar nuestras camisetas.

Pero la tienda quiere vender también juguetes. O mejor aún, una aspiradora. La aspiradora puede tener color, pero no tiene tallas ni SKU distintos por variante: es un solo elemento. Las celdas que no aplican quedan vacías, `null`, y decidimos que la aplicación se las arregle al renderizar.

Luego llega una batería, un cargador portátil. Es un producto mucho más técnico, y nos piden una columna para el voltaje.

Así se complejiza la base de datos de una tienda. Cada categoría nueva agrega columnas que casi todo el resto de los productos deja vacías, y cada variante agrega filas.

### Lo que realmente necesita la base de datos

Al mirar esa tabla con calma, aparece algo: lo realmente útil para el sistema no son las personalizaciones. Es el `id`, porque lo usamos para todo; el `sku`, el `titulo` y la `categoria`. Todo lo demás (colores, tallas, galería, video, 3D, voltaje) es personalización de un producto concreto.

Aquí es donde JSON Variants agarra fuerza: **esa personalización se va a un lugar distinto.** La base de datos guarda solo lo que sirve para buscar y relacionar, y el detalle de cada producto vive en un documento override. Ahí cada producto declara sus propios campos y cómo cambian con cada variación, sin que la tabla tenga que conocerlos.

## Por qué existe

El formato se define por dos motivos, inspirados en [cómo guardan sus datos los sistemas de gran volumen](#inspiración-objetos-json-en-buckets).

**1. Crear variantes de datos tiene que ser fácil.** Una playera, una hamburguesa, un libro o cualquier artefacto real tiene variaciones: talla, color, tamaño, edición, extras. Cada variación puede cambiar el precio, el stock, el título, la descripción, la ficha técnica, la imagen principal o las imágenes de la galería. JSON Variants permite describir todo eso en **un solo objeto** que representa la entidad completa.

**2. La base de datos no debería cargar con responsabilidades técnicas.** En la industria es común guardar cada variante como una fila: la polera S, la polera M, la polera L, cada una por color. Eso multiplica los registros (millones de filas en un catálogo grande), duplica información y obliga a la base de datos a resolver algo que no es funcional sino meramente técnico: cómo se combinan las variaciones. Con override, la base de datos guarda **una fila por polera**, y la resolución de las variaciones vive en un objeto aparte.

### Inspiración: objetos JSON en buckets

JSON Variants nace de cómo trabajan los sistemas de grandes volúmenes: la entidad completa se guarda como un **objeto JSON en un bucket** (almacenamiento de objetos, como S3, Google Cloud Storage o R2), y la base de datos guarda solo lo necesario para buscar y relacionar.

```
 Base de datos (índice)                     Bucket (objetos JSON)
 ┌────────────────────────────────┐         ┌──────────────────────────────────────┐
 │ id             polera-basica   │         │ entities/polera-basica.json          │
 │ categoria      poleras         │ ──────► │   defaults, overrides                │
 │ precio_desde   9990            │         │ dimensions/ropa.json                 │
 │ objeto         entities/...    │         │   opciones que se pueden elegir      │
 └────────────────────────────────┘         └──────────────────────────────────────┘
   una fila por entidad                       todo el detalle y las variaciones
```

Este reparto tiene tres efectos:

- **Bases de datos optimizadas para buscar.** Las tablas solo tienen las columnas por las que se filtra u ordena (categoría, precio desde, disponibilidad), con índices pequeños y rápidos. Los textos, imágenes, fichas técnicas y variaciones no ocupan espacio en la base de datos.
- **Menos tamaño.** Una entidad es una fila y un objeto, no una fila por cada combinación. Los valores comunes se escriben una vez en `defaults` y las dimensiones se comparten entre miles de entidades.
- **Respuestas más rápidas.** Para mostrar una entidad basta con leer un objeto por su clave: no hay joins ni consultas por variante. El objeto se puede cachear o servir desde una CDN, y las variaciones se resuelven en el servidor o en el cliente.

El formato está pensado para:

- Sistemas de inventario.
- Galerías de productos, ítems o artefactos.
- Tiendas, menús y catálogos.
- Plataformas CMS que producen contenido según una variación, como el locale o la región: un mismo artículo, página o ficha entrega su título, textos, imágenes o precios en el idioma y para el mercado que corresponde.
- Cualquier plataforma que almacena ítems con variaciones.

Cada plataforma le da un uso distinto, pero JSON Variants normaliza un formato común para todas ellas.

En un CMS, `locale` y `region` pueden ser dimensiones: una dimensión `locale` con opciones `es-CL`, `en-US` y `pt-BR`, y un override `{ "when": { "locale": "en-US" }, "values": { "titulo": "Basic tee" } }`. El contenido se guarda una vez y cada variante solo declara lo que cambia. Si además hay variaciones de producto, conviene resolver el idioma en un proceso aparte (ver [consejos](./docs/consejos.md#si-tu-app-usa-i18n-resuelve-en-dos-procesos)).

### Ejemplo: una tienda de poleras

| Modelo tradicional (una fila por variante) | Modelo JSON Variants |
| --- | --- |
| `polera-basica-blanco-S`, `polera-basica-blanco-M`, `polera-basica-negro-S`, … 3 colores × 5 tallas = 15 filas, con precio, título e imagen repetidos. | 1 fila: `polera-basica`. Sus valores por defecto y sus overrides (qué cambia con cada talla o color) están en un documento de entidad. |

Las ventajas:

- Construir estas plataformas es más sencillo.
- La base de datos es considerablemente más pequeña: no hay que manejar millones de registros con sus variaciones.
- Cada variación puede personalizar cualquier dato: títulos, descripciones, información técnica, imagen, galería.
- Los formularios se generan a partir de la definición, de forma dinámica.
- Las mismas dimensiones se reutilizan entre muchos productos.
- Las reglas son claras y se comparten entre front y back (ver abajo).

### Reglas claras: el mismo cálculo en el front y en el back

Resolver una variación es una función pura: recibe la entidad, sus dimensiones y la selección, y devuelve los valores. No consulta la base de datos ni depende de un servicio. Como las reglas viven en dos documentos JSON y no en código escondido en cada sistema, **el mismo cálculo se ejecuta igual en el front y en el back**.

En un carrito de compra eso permite validar un ítem al instante en el cliente (precio, disponibilidad, título de la variación elegida) sin una llamada al servidor, y que el back repita exactamente el mismo cálculo al confirmar la compra, en vez de ser el único lugar donde se puede recalcular.

```js
// Front: calcula el precio al elegir y valida el ítem del carrito
const { values } = override(hamburguesa, dimensiones, { tamano: ["doble"], extras: ["queso"] });

// Back: al confirmar, el mismo código con los mismos documentos
const { values: confirmado } = override(hamburguesa, dimensiones, item.seleccion);

// La fórmula es de tu aplicación, compartida por los dos lados:
const precio = (v) => v.precio_base * v.factor_precio + v.precio_extras.reduce((a, b) => a + b, 0);
```

La lógica es simple y transparente: cualquiera puede leer los `when` de un documento y saber de dónde sale cada valor. El back sigue siendo la fuente de verdad (nunca confíes en un precio enviado por el cliente), pero ya no es el único que sabe calcularlo. Ver [Los cálculos los hace la aplicación](./docs/consejos.md#los-cálculos-los-hace-la-aplicación).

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
| **Operación** | Cómo se combina una propiedad: `override` sobrescribe (por defecto), `push` agrega a una lista y `merge` aplica un JSON Merge Patch. |

Según el *match* entre las opciones elegidas y las dimensiones de cada override, la entidad entrega un valor distinto. Un solo objeto entrega muchas variaciones.

## Dos responsabilidades, dos documentos

El formato separa dos responsabilidades:

```
 ┌───────────────────────────────┐        ┌───────────────────────────────┐
 │    Documento de dimensiones   │        │      Documento de entidad     │
 │    kind: json-variants/dimensions  │◄───────│  kind: json-variants/entity        │
 │                               │ usa    │                               │
 │  · qué se elige: opciones,    │        │  · valores por defecto        │
 │    mínimo, máximo, defaults   │        │  · overrides (when → values)  │
 │  · qué propiedades se agregan │        │                               │
 │    a una lista (push)         │        │  = datos, sin lógica          │
 │  = define el formulario       │        │                               │
 └───────────────────────────────┘        └───────────────────────────────┘
        reutilizable por                          una por cada
        muchas entidades                          entidad real
```

- **La entidad (los datos).** El documento de la camisa solo necesita los valores que esa camisa puede tener en cada una de sus variaciones. Un override significa siempre lo mismo: estos valores reemplazan a los anteriores.
- **Las dimensiones (lo que se elige).** Otro documento define qué se puede elegir. Como está aislado, **se reutiliza**: el mismo documento `ropa` sirve para una polera y para un polerón, y un documento `hamburguesa` sirve para todo un menú.

Los cálculos no son parte del formato. JSON Variants entrega los valores de la variación, y **la aplicación suma, multiplica o aplica impuestos** con ellos.

Esta separación permite construir formularios dinámicos: se dibujan leyendo las dimensiones que tienen `options` (con `max: 1` es un selector único, con `max > 1` es una selección múltiple, `min >= 1` la hace obligatoria).

## Documento de dimensiones

Schema: [`schemas/dimensions.schema.json`](./schemas/dimensions.schema.json)

```json
{
  "$schema": "https://jondotsoy.github.io/json-variants/v1/schemas/dimensions.schema.json",
  "kind": "json-variants/dimensions",
  "id": "hamburguesa",
  "label": "Hamburguesas",
  "dimensions": [
    {
      "key": "extras",
      "label": "Extras",
      "min": 0,
      "max": 2,
      "options": [
        { "value": "tocino", "label": "Tocino" },
        { "value": "queso", "label": "Queso" },
        { "value": "palta", "label": "Palta", "available": false }
      ]
    },
    { "key": "precio_extras", "operation": "push" }
  ]
}
```

La especificación completa de cada campo está en [el estándar v1, sección 4](https://jondotsoy.github.io/json-variants/es/v1/#comportamiento). En resumen, cada elemento de `dimensions[]` es de uno de dos tipos:

- **Con `options`, se elige.** Lleva `key`, `label`, `min`/`max` (opcionales, por defecto 1 y 1: cuántas opciones se eligen), `options[]` y, si quieres, `default`. Es lo que se muestra en el formulario y lo que usan los `when`.
- **Con `operation`, declara cómo se combina una propiedad.** Su `key` es el nombre de la propiedad. No se elige, así que no lleva `min`, `max` ni `options`, y los formularios la ignoran.

### Operaciones

Una propiedad se sobrescribe, salvo que se declare otra cosa. Hay tres [operaciones](https://jondotsoy.github.io/json-variants/es/v1/#operaciones):

| `operation` | Qué hace |
| --- | --- |
| `override` | El valor del override reemplaza al anterior. Dos objetos se combinan clave a clave. Es lo que ocurre si no declaras nada. |
| `push` | El valor se agrega al final de una lista. El resultado siempre es una lista, aunque no se elija nada. |
| `merge` | El valor se aplica como [JSON Merge Patch](https://www.rfc-editor.org/rfc/rfc7396): los objetos se combinan en todos sus niveles y un campo en `null` se elimina (`{ "a": "b" }` con `{ "a": null }` queda `{}`). |

Los documentos llevan valores sueltos y el resultado los junta. Con `"precio_extras": 0` en `defaults` y dos extras elegidos de 1290 y 790, el resultado es `"precio_extras": [0, 1290, 790]`. Con `override`, un extra taparía al otro.

## Documento de entidad

Schema: [`schemas/entity.schema.json`](./schemas/entity.schema.json)

```json
{
  "$schema": "https://jondotsoy.github.io/json-variants/v1/schemas/entity.schema.json",
  "kind": "json-variants/entity",
  "id": "polera-basica",
  "dimensions": "ropa",
  "defaults": { "titulo": "Polera básica blanca", "precio": 9990, "stock": 12, "imagen": "blanco.jpg" },
  "overrides": [
    { "when": { "talla": "XL" }, "values": { "precio": 10990, "stock": 4 } },
    { "when": { "color": "negro" }, "values": { "titulo": "Polera básica negra", "imagen": "negro.jpg" } },
    { "when": { "color": "negro", "talla": "S" }, "values": { "stock": 0 } }
  ]
}
```

La especificación completa está en [el estándar v1, sección 6](https://jondotsoy.github.io/json-variants/es/v1/#entidad). En resumen: `defaults` da el valor de partida de cada clave y `overrides[]` lista reglas `when` → `values`. `dimensions` nombra el documento de dimensiones; es opcional, y sin él todo se sobrescribe. Un override se cumple si todas las opciones de su `when` están elegidas, y solo cambia las claves que aparecen en `values`.

### Valores

**El formato no define el valor de cada propiedad.** Un valor puede ser cualquier valor JSON (número, texto, objeto, lista…) y su significado lo decide la plataforma que consume el documento. La única restricción es que un override no cambia el tipo que la propiedad tiene en `defaults` (salvo `null` y las propiedades con `push`), ver [Valores](https://jondotsoy.github.io/json-variants/es/v1/#valores).

### Reglas de claves

Toda clave (`id`, `dimensions`, `key` de dimensión, `value` de opción, claves de `defaults`) es un identificador sin espacios ni tildes: letras ASCII (mayúsculas y minúsculas), dígitos, guion y guion bajo (`tres-cuartos`, `polera-basica`, `precio_extras`, `XL`).

## Cómo se resuelve una variación

Resolver una variación es calcular los valores finales de una entidad para unas opciones elegidas. Las entradas son tres: el documento de entidad, su documento de dimensiones y la selección (por ejemplo `{ "color": ["negro"], "talla": ["S"] }`). El algoritmo (pasos y orden de aplicación cuando coinciden muchos `when`: se aplican del primero al último y gana el último) está definido en [Resolución](https://jondotsoy.github.io/json-variants/es/v1/#resolucion) y [Orden de aplicación](https://jondotsoy.github.io/json-variants/es/v1/#prioridad) del estándar v1.

## Casos de uso

Tres casos que el formato cubre bien. Cada uno tiene una demo interactiva en la [página de documentación](https://jondotsoy.github.io/json-variants/#casos-de-uso) y el detalle con documentos de ejemplo en [docs/casos-de-uso.md](./docs/casos-de-uso.md).

- **Sitio web con contenido por región, idioma y tema claro/oscuro.** Una portada se guarda una vez y tres dimensiones (`idioma`, `region`, `tema`) cambian textos, moneda y precio, y colores. Un override con varias condiciones cubre un cruce concreto, como español desde EE. UU.
- **Galería de productos.** Una camisa, un zapato o una cama con distintos tamaños y colores son una entidad cada uno: el color cambia el tono y la galería de imágenes, y la talla o el tamaño cambian precio y stock.
- **Restaurante con una hamburguesa personalizable.** Los ingredientes que entran (`extras`) agregan su precio a una lista con `push`, y los que salen (`sin`) viajan en la selección sin alterar los valores. El tamaño cambia el factor de precio, el país cambia el IVA y la aplicación calcula el total.

Antes de modelar tu caso, revisa [cuándo conviene dividir entidades en vez de agregar dimensiones](./docs/consejos.md#no-todo-es-una-dimensión-divide-las-entidades-según-el-negocio).

## ¿Por qué varias dimensiones y no una sola?

Muchos formatos parecidos resuelven variaciones con **una sola dimensión**. Por ejemplo, la localización de un CMS o un archivo i18n tienen un objeto por locale, y un parche JSON o un overlay de configuración se aplica sobre una sola base. Funciona mientras haya un único eje. JSON Variants admite varias dimensiones combinadas porque los ítems reales casi nunca varían en un solo eje:

- **Las variaciones reales se cruzan.** Una polera varía por color *y* por talla. Una ficha de un CMS varía por locale *y* por región: `es` en Chile y `es` en España comparten el texto pero no el precio ni la moneda.
- **Una sola dimensión obliga a enumerar combinaciones.** Para usarla habría que inventar una dimensión `variante` con opciones `negro-S`, `negro-M`, `blanco-S`… Es exactamente la explosión de filas que el formato quiere evitar, ahora movida al JSON: 3 colores × 5 tallas son 15 opciones, y con una dimensión más se multiplican otra vez.
- **Cada dato depende de una parte de la variación.** El tono y la imagen dependen solo del color, el precio solo de la talla y el stock de ambos. Con varias dimensiones se escribe cada override una vez, en el nivel en que ocurre: `{ "color": "negro" }` cambia la imagen en todas las tallas, y `{ "color": "negro", "talla": "S" }` cambia solo el stock de esa combinación. Con una sola dimensión habría que repetir la imagen negra en cada talla.
- **Cada dimensión tiene sus propias reglas de elección.** La talla es única y obligatoria, los extras son varios y opcionales. Si todo fuera un único eje, esas reglas no se podrían separar ni reutilizar.
- **Se reutiliza por partes.** Una dimensión `talla` o `locale` se define una vez y sirve para muchas entidades. Los formularios también se construyen así: un selector por dimensión, no una lista con todas las combinaciones.

Una sola dimensión sigue siendo un caso válido del formato: un documento con solo la dimensión `locale` es la localización clásica de un CMS. JSON Variants no la reemplaza, la generaliza.

## ¿JSON Variants o schema.org `ProductGroup`?

No compiten: **se complementan**. [`ProductGroup`](https://schema.org/ProductGroup) es un formato de **publicación**: describe cada variante ya resuelta para que un buscador la entienda. JSON Variants es un formato de **definición**: describe cómo se obtienen esas variantes. Lo habitual es guardar y editar override, y generar `ProductGroup` a partir de él (ver la [guía](./docs/json-ld-product-group.md)).

JSON Variants aporta dos cosas que `ProductGroup` no tiene:

- **No repite valores.** En un `ProductGroup` cada variante lleva todos sus datos, aunque sean iguales a los de las demás. En JSON Variants, un valor se escribe una vez en `defaults` y vale para todas las variantes, o una vez en un override y vale para un grupo de ellas. En el ejemplo de la polera, el JSON-LD repite el precio, la moneda, el material y la descripción en las 12 variantes; en override el precio aparece en `defaults` y en un solo override (talla XL), y el material, solo en `defaults`.
- **Resuelve lo que no se puede enumerar.** `ProductGroup` solo lista variantes finales. JSON Variants entrega los valores de cualquier combinación elegida, incluidas las que no se pueden enumerar razonablemente: extras que se acumulan (`push`) o elecciones que solo personalizan el pedido.

| | JSON Variants | schema.org `ProductGroup` |
| --- | --- | --- |
| Propósito | Definir y editar las variaciones | Publicar las variantes para buscadores |
| Valores compartidos | Una vez, en `defaults` o en un override | Repetidos en cada variante |
| Combinaciones | Se calculan a partir de las dimensiones | Se enumeran una por una |
| Selecciones múltiples | Sí, con `max` y `push` | No |
| Opciones reutilizables | Sí, en el documento de dimensiones | No |
| Dimensiones | Cualquiera | Las que acepta `variesBy` |

## Ejemplos

Los ejemplos completos están en [`examples/`](./examples) y se validan en cada ejecución de los tests.

| Archivo | Qué muestra |
| --- | --- |
| [`dimensions/ropa.json`](./examples/dimensions/ropa.json) | Color, talla y empaque. |
| [`dimensions/hamburguesa.json`](./examples/dimensions/hamburguesa.json) | Tamaño, país, ingredientes que se quitan y extras. `precio_extras` y `calorias_extras` declaran `push`. |
| [`entities/polera-basica.json`](./examples/entities/polera-basica.json) | Título, descripción, imagen, galería y ficha técnica que cambian por variación. |
| [`entities/poleron.json`](./examples/entities/poleron.json) | Otra entidad que reutiliza las dimensiones `ropa`. |
| [`entities/hamburguesa-clasica.json`](./examples/entities/hamburguesa-clasica.json) | Precio en partes: base, factor, extras e IVA. |
| [`dimensions/burton-boots.json`](./examples/dimensions/burton-boots.json) y [`entities/burton-boots.json`](./examples/entities/burton-boots.json) | Un producto de Shopify: el resultado de compilar la tabla siguiente. |
| [`tables/burton-boots.csv`](./examples/tables/burton-boots.csv) | Tabla para `compile`: las 6 variantes de un producto de los [datos de prueba de Shopify](https://github.com/Shopify/liquid/blob/main/performance/shopify/vision.database.yml) (licencia MIT). Las dimensiones son `option1` (color) y `option2` (talla). |

Resultados de `polera-basica`:

| Variación | Resultado |
| --- | --- |
| blanco, M | Valores por defecto: «Polera básica blanca», 9.990, stock 12. |
| blanco, XL | Precio 10.990, stock 4. La ficha conserva material y gramaje, y cambia el largo a 76 cm (`override` combina objetos). |
| negro, M | «Polera básica negra», sku `POL-BAS-NEG`, imagen y galería del color negro. |
| negro, S | Como negro, M, y además stock 0: agotada. El override de esa combinación está al final de la lista, así que gana. |

Resultados de `hamburguesa-clasica` (`precio_base` es siempre 6990):

| Variación | `factor_precio` | `precio_extras` | `iva` | Total que calcula la aplicación |
| --- | --- | --- | --- | --- |
| simple, Chile | 1 | `[0]` | 0.19 | 6.990 × 1,19 = 8.318,10 |
| simple + tocino + queso, Chile | 1 | `[0, 1290, 790]` | 0.19 | (6.990 + 2.080) × 1,19 = 10.793,30 |
| doble + tocino + queso, Chile | 1.5 | `[0, 1290, 790]` | 0.19 | (10.485 + 2.080) × 1,19 = 14.952,35 |
| doble + tocino + queso, Argentina | 1.5 | `[0, 1290, 790]` | 0.21 | (10.485 + 2.080) × 1,21 = 15.203,65 |

«Sin tomate» no cambia ningún valor: viaja en la selección como `"sin": ["tomate"]`.

## Validación con JSON Schema

Los dos documentos tienen su JSON Schema (draft 2020-12):

- [`schemas/dimensions.schema.json`](./schemas/dimensions.schema.json): documentos `json-variants/dimensions`.
- [`schemas/entity.schema.json`](./schemas/entity.schema.json): documentos `json-variants/entity`.

Su `$id` incluye la versión del estándar: `https://jondotsoy.github.io/json-variants/v1/schemas/<nombre>.schema.json`. Un documento puede declararlo con `$schema` para tener autocompletado y validación en el editor (ver [Cómo crear un documento JSON Variants](./docs/crear-un-documento.md#paso-1-opcional-declarar-schema)).

JSON Schema valida la forma de cada documento por separado. Hay reglas que relacionan campos o documentos entre sí y que un validador debe comprobar aparte:

- `min` ≤ `max`, y `max` no supera la cantidad de opciones.
- `default` solo contiene opciones existentes y disponibles, y no supera `max`.
- Las claves de dimensión y los `value` de opción no se repiten.
- `dimensions` de la entidad apunta a un documento existente.
- Cada `when` usa dimensiones con `options` y opciones existentes en ese documento.
- Cada clave de `values`, y cada propiedad con `push`, existe en `defaults`.
- Un override no cambia el tipo que la propiedad tiene en `defaults`, salvo `null` y las propiedades con `push`.

El [estándar v1](https://jondotsoy.github.io/json-variants/v1/) distingue su fuerza: son **DEBE** las claves únicas (dimensiones y opciones), que `when` use dimensiones con `options` y opciones existentes, que un override no cambie el tipo de una propiedad y que exista el documento que nombra `dimensions`; son **DEBERÍA** `min` ≤ `max` y que cada clave de `values` exista en `defaults`. Los tests de este repositorio comprueban todas.

Los tests de este repositorio ([`packages/override/test/`](./packages/override/test)) comprueban el schema y estas reglas contra los ejemplos y contra documentos inválidos:

```sh
cd packages/override
bun install
bun test
```

## Límites y consejos

JSON Variants resuelve bien un problema concreto: un ítem con variaciones. Antes de adoptarlo, conviene conocer sus límites y cuándo dividir entidades en vez de agregar dimensiones. Todo está en [docs/consejos.md](./docs/consejos.md):

- [Límites](./docs/consejos.md#límites): del formato (condiciones solo «y», valores que no dependen de otros, sin cálculos) y del uso (no es un inventario, buscar requiere resolver, un documento un dueño, no reemplaza al i18n).
- [No todo es una dimensión: divide las entidades según el negocio](./docs/consejos.md#no-todo-es-una-dimensión-divide-las-entidades-según-el-negocio).
- [No uses propiedades como interruptores de personalización](./docs/consejos.md#no-uses-propiedades-como-interruptores-de-personalización).
- [Personaliza en el extremo, no en el origen](./docs/consejos.md#personaliza-en-el-extremo-no-en-el-origen).
- [Los cálculos los hace la aplicación](./docs/consejos.md#los-cálculos-los-hace-la-aplicación) (por ejemplo, el total con IVA).
- [Usa `push` para lo que se acumula](./docs/consejos.md#usa-push-para-lo-que-se-acumula).
- [Si tu app usa i18n, resuelve en dos procesos](./docs/consejos.md#si-tu-app-usa-i18n-resuelve-en-dos-procesos).

## Guías

- [Cómo crear un documento JSON Variants](./docs/crear-un-documento.md): paso a paso para escribir las dimensiones y una entidad, empezando (opcionalmente) por declarar `$schema` con el `$id` del schema para tener autocompletado y validación.
- [De JSON Variants a JSON-LD `ProductGroup`](./docs/json-ld-product-group.md): cómo publicar una entidad y sus variaciones como datos estructurados de schema.org para buscadores ([ejemplo de salida](./examples/json-ld/polera-basica.productgroup.json)).
- [Casos de uso](./docs/casos-de-uso.md): sitio web por región, idioma y tema; galería de productos; restaurante con una hamburguesa personalizable.
- [Matchers](./docs/matchers.md): el `type` de una dimensión de json-variants, con la sintaxis y los formatos de valor de cada tipo (idiomas, fechas y horas, zonas, versiones y matchers propios).

## json-variants

**Instalar desde npm:** [`json-variants` en npmjs.com](https://www.npmjs.com/package/json-variants)

```sh
npm install json-variants
```

json-variants es la implementación de referencia del algoritmo (`packages/override/src/json-variants.ts`). Resuelve una entidad con sus dimensiones y la selección:

```ts
import { override } from "json-variants";

const result = override(entity, dimensions, {
  color: ["negro"],
  talla: ["S"],
});

result.values.titulo; // "Polera básica negra"
result.soldOut; // true (stock 0)
```

Si tus variaciones están en una tabla de tipo Excel o CSV, con una fila por variación, `compile` las reduce a una sola entidad:

```ts
import { compile } from "json-variants";

const entity = compile(filas, ["color", "talla"], { id: "polera-basica" });
```

Para hacerlo sin código, arrastra el archivo al [compilador de tablas](https://jondotsoy.github.io/json-variants/es/compiler/) del sitio.

Ver [`compile`](./packages/override/README.md#compilerows-dimensions-options) con un ejemplo completo.

La API completa (parámetros, resultado y errores de `override()` y `compile()`, matchers, tipos exportados y cómo ejecutar los tests) está en el [README del paquete](./packages/override/README.md). Los [matchers](./docs/matchers.md) son una extensión de json-variants, no parte del estándar, y tienen su propia guía.

## Licencia

[MIT](./LICENSE) © Jonathan Delgado ([jon.soy](https://jon.soy)).
