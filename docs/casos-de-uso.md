# Casos de uso

JSON Variants sirve para cualquier ítem que tenga variaciones. Estos cuatro casos muestran cómo se modela cada uno. La [página de documentación](https://jondotsoy.github.io/json-variants/#casos-de-uso) tiene una demo interactiva de los tres primeros, resuelta en vivo con json-variants.

> No todo caso conviene modelarlo con más dimensiones. Si las variantes cambian de ingredientes, calidad o vigencia (por ejemplo, la misma tienda en dos países), suele ser mejor dividir en entidades distintas. Ver [No todo es una dimensión](./consejos.md#no-todo-es-una-dimensión-divide-las-entidades-según-el-negocio).

| Caso | Dimensiones | Qué aporta JSON Variants |
| --- | --- | --- |
| [Sitio web](#sitio-web-por-región-idioma-y-tema) | región, idioma, tema claro/oscuro | Un solo contenido; cada variante declara solo lo que cambia. |
| [Galería de productos](#galería-de-productos) | color, talla o tamaño | Precio, stock e imágenes por variación, sin una fila por combinación. |
| [Restaurante](#restaurante-una-hamburguesa-personalizable) | tamaño, ingredientes que salen, extras que entran | Cada parte del precio por separado; la aplicación calcula el total. |
| [Aviso sin documento de dimensiones](#aviso-una-entidad-sin-documento-de-dimensiones) | idioma y región, tal como se eligen | Variaciones simples con un solo documento. |

## Sitio web por región, idioma y tema

Una portada se guarda **una vez**. Tres dimensiones independientes la personalizan:

- `idioma` cambia los textos.
- `region` cambia la moneda, el precio y el banner.
- `tema` (`claro` / `oscuro`) cambia los colores.

```json
{
  "kind": "json-variants/entity",
  "id": "portada",
  "dimensions": "sitio",
  "defaults": { "titulo": "Café de especialidad", "precio": 9990, "moneda": "CLP", "fondo": "#ffffff", "texto": "#12141a" },
  "overrides": [
    { "when": { "idioma": "en" }, "values": { "titulo": "Specialty coffee" } },
    { "when": { "region": "us" }, "values": { "precio": 12.9, "moneda": "USD" } },
    { "when": { "region": "us", "idioma": "es" }, "values": { "banner": "Envío gratis sobre US$ 50" } },
    { "when": { "tema": "oscuro" }, "values": { "fondo": "#12141a", "texto": "#f1f2f6" } }
  ]
}
```

Las dimensiones se cruzan: el override con `region` y `idioma` solo aplica a quien lee en español desde EE. UU., y gana sobre los de una condición porque está después de ellos en la lista. En json-variants, `idioma` puede declarar `type: "locale"` para que `es-CL` coincida con `es` (extensión de la librería, ver [matchers](./matchers.md)). Si el sitio además usa un sistema de i18n propio, mira el [consejo de dos procesos](./consejos.md#si-tu-app-usa-i18n-resuelve-en-dos-procesos).

## Galería de productos

Una camisa, un zapato y una cama son **tres entidades** con **tres documentos de dimensiones** (talla de ropa, numeración de calzado, tamaño de cama). Cada una guarda una sola fila en la base de datos.

- El **color** cambia el tono, el `sku` y las imágenes de la galería (`galeria`, una lista que el override reemplaza completa).
- La **talla** o el **tamaño** cambian precio, stock y medidas: una cama king cuesta más y tiene menos stock que una de una plaza.
- Un override con dos condiciones (`color: negro` y `talla: S`) fija el stock de esa combinación en 0 sin tocar al resto.

```json
{
  "kind": "json-variants/entity",
  "id": "cama-nordica",
  "dimensions": "cama",
  "defaults": { "titulo": "Cama nórdica 2 plazas", "precio": 289990, "stock": 5, "galeria": ["gris-1.jpg", "gris-2.jpg"] },
  "overrides": [
    { "when": { "tamano": "king" }, "values": { "titulo": "Cama nórdica king", "precio": 389990, "stock": 2 } },
    { "when": { "color": "verde" }, "values": { "galeria": ["verde-1.jpg", "verde-2.jpg"] } },
    { "when": { "tamano": "king", "color": "verde" }, "values": { "stock": 0 } }
  ]
}
```

El ejemplo de [`polera-basica`](../examples/entities/polera-basica.json) tiene este mismo patrón con imagen, galería y ficha técnica.

## Restaurante: una hamburguesa personalizable

Cuatro dimensiones se eligen, y cada una cambia una propiedad distinta:

| Dimensión | Qué cambia |
| --- | --- |
| `tamano` (simple, doble) | Sobrescribe `factor_precio` y `factor_calorias` (doble = 1,5 y 1,7). |
| `country` (cl, ar) | Sobrescribe `iva`: 0,19 en Chile y 0,21 en Argentina. |
| `extras` (tocino, queso, huevo…) | Los ingredientes que **entran** agregan su valor a `precio_extras` y `calorias_extras`. |
| `sin` (tomate, lechuga, cebolla…) | Los ingredientes que **salen** no cambian valores: viajan en la selección. |

Dos extras elegidos a la vez deben aportar cada uno su precio. Por eso el documento de dimensiones declara esas propiedades con `push`:

```json
[
  { "key": "precio_extras", "operation": "push" },
  { "key": "calorias_extras", "operation": "push" }
]
```

En la entidad los valores van sueltos. JSON Variants los junta en una lista:

```json
{
  "kind": "json-variants/entity",
  "id": "hamburguesa-clasica",
  "dimensions": "hamburguesa",
  "defaults": { "precio_base": 6990, "factor_precio": 1, "precio_extras": 0, "iva": 0.19 },
  "overrides": [
    { "when": { "tamano": "doble" }, "values": { "factor_precio": 1.5 } },
    { "when": { "country": "ar" }, "values": { "iva": 0.21 } },
    { "when": { "extras": "tocino" }, "values": { "precio_extras": 1290 } },
    { "when": { "extras": "queso" }, "values": { "precio_extras": 790 } }
  ]
}
```

Una hamburguesa doble con tocino y queso, en Argentina, entrega:

```json
{ "precio_base": 6990, "factor_precio": 1.5, "precio_extras": [0, 1290, 790], "iva": 0.21 }
```

La aplicación calcula el total. Los extras no se multiplican por el tamaño porque la fórmula lo decide así, no el documento:

```js
const sumar = (lista) => lista.reduce((a, b) => a + b, 0);
const neto = v.precio_base * v.factor_precio + sumar(v.precio_extras); // 10485 + 2080 = 12565
const total = neto * (1 + v.iva); // 15203.65
```

Ver [`hamburguesa-clasica`](../examples/entities/hamburguesa-clasica.json) y sus [dimensiones](../examples/dimensions/hamburguesa.json).

Como el formulario se genera desde las dimensiones que tienen `options`, la cocina y la caja leen el mismo documento: `max: 3` en `extras` limita la selección y `available: false` apaga un ingrediente agotado (la palta) sin borrarlo.

El IVA va en su propia propiedad y nunca dentro de `precio_base`. Ver [Los cálculos los hace la aplicación](./consejos.md#los-cálculos-los-hace-la-aplicación).

## Aviso: una entidad sin documento de dimensiones

Un aviso de bienvenida solo cambia sus textos y un umbral según `idioma` y `region`. No necesita un formulario ni límites de selección, así que la entidad no declara `dimensions` y se resuelve sola:

```json
{
  "kind": "json-variants/entity",
  "id": "aviso-bienvenida",
  "defaults": { "titulo": "Bienvenido", "cuerpo": "Gracias por visitarnos.", "umbral-envio": 30000 },
  "overrides": [
    { "when": { "idioma": "en" }, "values": { "titulo": "Welcome", "cuerpo": "Thanks for visiting." } },
    { "when": { "region": "us" }, "values": { "umbral-envio": 50 } },
    { "when": { "region": "us", "idioma": "en" }, "values": { "cuerpo": "Free shipping over US$ 50." } }
  ]
}
```

```js
import { override } from "json-variants";

override(aviso).values; // los defaults

override(aviso, null, { idioma: ["en"], region: ["us"] }).values;
// { titulo: "Welcome", cuerpo: "Free shipping over US$ 50.", "umbral-envio": 50 }
```

Sin documento de dimensiones:

- La selección se usa tal como llega, sin validar. Lo que ningún `when` usa no cambia los valores.
- Todas las propiedades se sobrescriben. Si varios overrides coinciden, en cada clave queda el último de la lista.
- La comparación es exacta: `es-CL` no coincide con `es`.

Para validar opciones, generar un formulario, usar `push` o `merge`, o comparar con un [matcher](./matchers.md), crea el documento de dimensiones y nómbralo en `dimensions`. Desde ese momento es obligatorio para resolver la entidad.

Ver [`aviso-bienvenida`](../examples/entities/aviso-bienvenida.json).
