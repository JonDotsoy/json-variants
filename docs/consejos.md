# Consejos y límites

Cuándo conviene dividir entidades, qué no debe hacer override.json y dónde termina su alcance. Es la guía de uso que acompaña al [README](../README.md) y al [estándar v1](https://jondotsoy.github.io/override/v1/).

## Límites

override.json resuelve bien un problema concreto: un ítem con variaciones. Fuera de eso tiene límites que conviene conocer antes de adoptarlo.

**Del formato**

- **Las condiciones son solo «y».** Un `when` se cumple si todas sus parejas están elegidas. No hay «o», negación («cualquier color menos negro») ni comparaciones; para eso hay que escribir un override por caso. override.js agrega patterns por dimensión con los [matchers](./matchers.md), pero son una extensión de la librería, no del estándar.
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
