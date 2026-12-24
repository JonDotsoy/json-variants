# Casos de uso

override.json sirve para cualquier ítem que tenga variaciones. Estos tres casos muestran cómo se modela cada uno. La [página de documentación](https://jondotsoy.github.io/override/#casos-de-uso) tiene una demo interactiva de cada caso, resuelta en vivo con override.js.

> No todo caso conviene modelarlo con más dimensiones. Si las variantes cambian de ingredientes, calidad o vigencia (por ejemplo, la misma tienda en dos países), suele ser mejor dividir en entidades distintas. Ver [No todo es una dimensión](./consejos.md#no-todo-es-una-dimensión-divide-las-entidades-según-el-negocio).

| Caso | Dimensiones | Qué aporta override |
| --- | --- | --- |
| [Sitio web](#sitio-web-por-región-idioma-y-tema) | región, idioma, tema claro/oscuro | Un solo contenido; cada variante declara solo lo que cambia. |
| [Galería de productos](#galería-de-productos) | color, talla o tamaño | Precio, stock e imágenes por variación, sin una fila por combinación. |
| [Restaurante](#restaurante-una-hamburguesa-personalizable) | tamaño, ingredientes que salen, extras que entran | Precio y calorías calculados con multiplicaciones y sumas. |

## Sitio web por región, idioma y tema

Una portada se guarda **una vez**. Tres dimensiones independientes la personalizan:

- `idioma` cambia los textos.
- `region` cambia la moneda, el precio y el banner.
- `tema` (`claro` / `oscuro`) cambia los colores.

```json
{
  "kind": "override/entity",
  "id": "portada",
  "behavior": "sitio",
  "defaults": { "titulo": "Café de especialidad", "precio": 9990, "moneda": "CLP", "fondo": "#ffffff", "texto": "#12141a" },
  "overrides": [
    { "when": { "idioma": "en" }, "values": { "titulo": "Specialty coffee" } },
    { "when": { "region": "us" }, "values": { "precio": 12.9, "moneda": "USD" } },
    { "when": { "region": "us", "idioma": "es" }, "values": { "banner": "Envío gratis sobre US$ 50" } },
    { "when": { "tema": "oscuro" }, "values": { "fondo": "#12141a", "texto": "#f1f2f6" } }
  ]
}
```

Las dimensiones se cruzan: el override con `region` y `idioma` solo aplica a quien lee en español desde EE. UU., y gana sobre los de una condición porque es más específico. En override.js, `idioma` puede declarar `type: "locale"` para que `es-CL` coincida con `es` (extensión de la librería, ver [matchers](./matchers.md)). Si el sitio además usa un sistema de i18n propio, mira el [consejo de dos procesos](./consejos.md#si-tu-app-usa-i18n-resuelve-en-dos-procesos).

## Galería de productos

Una camisa, un zapato y una cama son **tres entidades** con **tres comportamientos** (talla de ropa, numeración de calzado, tamaño de cama). Cada una guarda una sola fila en la base de datos.

- El **color** cambia el tono, el `sku` y las imágenes de la galería (`galeria`, una lista que el override reemplaza completa).
- La **talla** o el **tamaño** cambian precio, stock y medidas: una cama king cuesta más y tiene menos stock que una de una plaza.
- Un override con dos condiciones (`color: negro` y `talla: S`) fija el stock de esa combinación en 0 sin tocar al resto.

```json
{
  "kind": "override/entity",
  "id": "cama-nordica",
  "behavior": "cama",
  "defaults": { "titulo": "Cama nórdica 2 plazas", "precio": 289990, "stock": 5, "galeria": ["gris-1.jpg", "gris-2.jpg"] },
  "overrides": [
    { "when": { "tamano": "king" }, "values": { "titulo": "Cama nórdica king", "precio": 389990, "stock": 2 } },
    { "when": { "color": "verde" }, "values": { "galeria": ["verde-1.jpg", "verde-2.jpg"] } },
    { "when": { "tamano": "king", "color": "verde" }, "values": { "stock": 0 } }
  ]
}
```

El ejemplo de [`polera-basica`](../examples/legacy/entities/polera-basica.json) tiene este mismo patrón con imagen, galería y ficha técnica.

## Restaurante: una hamburguesa personalizable

Los ingredientes **entran** y **salen** con dos dimensiones que se comportan distinto:

| Dimensión | Operación | Efecto |
| --- | --- | --- |
| `tamano` (simple, doble) | `multiply` | Multiplica precio y calorías (doble = ×1,5 y ×1,7). |
| `extras` (tocino, queso, huevo…) | `sum` | Los ingredientes que **entran** suman precio y calorías. |
| `sin` (tomate, lechuga, cebolla) | `customize` | Los ingredientes que **salen** no cambian valores: viajan en el pedido como «Sin: Tomate». |

Primero se multiplica y después se suma, así que una hamburguesa doble con tocino y queso cuesta 6.990 × 1,5 + 1.290 + 790 = **12.565**. Los extras no se multiplican por el tamaño. Ver [`hamburguesa-clasica`](../examples/legacy/entities/hamburguesa-clasica.json) y su [comportamiento](../examples/legacy/behaviors/hamburguesa.json).

Como el formulario se genera desde el comportamiento, la cocina y la caja leen el mismo documento: `max: 3` en `extras` limita la selección y `available: false` apaga un ingrediente agotado (la palta) sin borrarlo.

El precio que entrega override.json es el subtotal de la variación. El IVA (19 % en la demo, la tasa de Chile) no va en la entidad: lo aplica otro componente sobre ese resultado. Ver [Los cálculos de negocio van en otro componente](./consejos.md#los-cálculos-de-negocio-van-en-otro-componente).
