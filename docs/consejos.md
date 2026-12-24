# Consejos y límites

Cuándo conviene dividir entidades, qué no debe hacer JSON Variants y dónde termina su alcance. Es la guía de uso que acompaña al [README](../README.md) y al [estándar v1](https://jondotsoy.github.io/json-variants/v1/).

## Límites

JSON Variants resuelve bien un problema concreto: un ítem con variaciones. Fuera de eso tiene límites que conviene conocer antes de adoptarlo.

**Del formato**

- **Las condiciones son solo «y».** Un `when` se cumple si todas sus parejas están elegidas. No hay «o», negación («cualquier color menos negro») ni comparaciones; para eso hay que escribir un override por caso. json-variants agrega patterns por dimensión con los [matchers](./matchers.md), pero son una extensión de la librería, no del estándar.
- **No calcula.** Un override no puede decir «el precio es el costo más 30 %», ni sumar, ni leer otra clave. Entrega valores, y la aplicación hace las cuentas.
- **Las listas se reemplazan completas o solo crecen.** Sin declarar nada, un override escribe la lista entera (por ejemplo, la galería). Con `push` agrega al final. En ningún caso puede quitar un elemento ni ponerlo en otra posición.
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

La personalización con JSON Variants vive **en el extremo de tu solución**: en el contenido de cada pieza. No uses una entrada para decidir **qué contenido se muestra**.

En una página web, una entidad puede personalizar sus textos, imágenes, fotos y galerías según la región, el idioma o el tema. Lo que no conviene es usar esa entrada para definir qué bloques, productos o banners aparecen en el home. Esa composición, qué se muestra, en qué orden y a quién, es tarea de otra herramienta: el CMS que arma la página, un motor de recomendaciones o un servicio de feature flags.

- **JSON Variants responde:** «¿cómo se ve este contenido para esta variación?».
- **Otra herramienta responde:** «¿qué contenido va en esta página?».

Mantener separadas las dos preguntas evita que una entidad termine haciendo de página, de menú y de configuración a la vez.

### Los cálculos los hace la aplicación

JSON Variants entrega los valores de la variación, no el precio final de una boleta. Guarda **cada parte del cálculo en su propia propiedad** y deja la fórmula en la aplicación, en una función que compartan el front y el back.

```js
const { values: v } = override(hamburguesa, dimensiones, seleccion);
// { precio_base: 6990, factor_precio: 1.5, precio_extras: [0, 1290, 790], iva: 0.21 }

const sumar = (lista) => lista.reduce((a, b) => a + b, 0);
const neto = v.precio_base * v.factor_precio + sumar(v.precio_extras); // 12565
const total = neto * (1 + v.iva); // 15203.65
```

- **No metas el impuesto en el precio.** Si `precio_base` ya incluye el IVA, no se puede saber cuánto es impuesto ni cambiar la tasa sin recalcular cada valor.
- **La tasa puede variar por país.** Una dimensión `country` que sobrescribe `iva` (0,19 en Chile, 0,21 en Argentina) basta para una entidad. Si la misma tasa vale para todo el catálogo, es mejor que la aplique un componente de impuestos y no repetirla en cada entidad.
- **Descuentos por cupón y despacho van fuera.** Dependen del cliente o del momento, no del ítem.

La [demo del restaurante](https://jondotsoy.github.io/json-variants/#caso-restaurante) muestra el resultado de JSON Variants y, aparte, el cálculo de la aplicación.

### Usa `push` para lo que se acumula

En una dimensión con `max` mayor que 1 se pueden elegir varias opciones a la vez. Si dos de ellas escriben la misma propiedad, la última tapa a la anterior y el valor de la otra se pierde. Si cada opción debe aportar lo suyo, declara la propiedad con `operation: "push"`:

```json
{ "key": "precio_extras", "operation": "push" }
```

- **Usa valores sueltos.** Escribe `0`, `1290` y `790`. El resultado los junta: `[0, 1290, 790]`.
- **El resultado siempre es una lista.** También cuando no se elige nada (`[0]`), así que la aplicación siempre puede recorrerla.
- **No cambia los formularios.** Genera campos solo para las dimensiones que tienen `options` e ignora las demás. Así puedes agregar propiedades con `push` sin tocar los formularios que ya existen.

### Si tu app usa i18n, resuelve en dos procesos

Cuando una entidad tiene variaciones (color, talla) y además se traduce, no mezcles el locale con las dimensiones de la variación. Sepáralo en **dos procesos que se ejecutan en orden**:

1. **Primero, las variaciones.** Se resuelve el documento de la entidad con las opciones elegidas. Los textos no salen traducidos: salen como claves de traducción.
2. **Después, el i18n.** Sobre el resultado del primer proceso, se traducen esas claves al locale pedido. Puede hacerlo el sistema de i18n que ya usa la app o un segundo documento JSON Variants con una sola dimensión `locale`.

Proceso 1, la entidad (extracto):

```json
{
  "kind": "json-variants/entity",
  "id": "polera-basica",
  "dimensions": "ropa",
  "defaults": { "precio": 9990, "titulo": "polera-basica-titulo-blanco" },
  "overrides": [
    { "when": { "color": "negro" }, "values": { "titulo": "polera-basica-titulo-negro" } }
  ]
}
```

Con color negro, el resultado es `{ "precio": 9990, "titulo": "polera-basica-titulo-negro" }`.

Proceso 2, las traducciones como documento JSON Variants:

```json
{
  "kind": "json-variants/entity",
  "id": "polera-basica-i18n",
  "dimensions": "locale",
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
