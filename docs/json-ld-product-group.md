# Guía: de JSON Variants a JSON-LD `ProductGroup`

Esta guía explica cómo transformar un documento de entidad override (con sus dimensiones) en datos estructurados [schema.org](https://schema.org/ProductGroup) de tipo `ProductGroup`, el formato que usa Google para las [variantes de producto](https://developers.google.com/search/docs/appearance/structured-data/product-variants).

Los dos modelos encajan bien y se complementan: un `ProductGroup` es la entidad y cada `Product` de `hasVariant` es una variación resuelta. JSON Variants guarda la definición sin repetir valores; `ProductGroup` es la forma de publicarla. Más detalle en el [README](../README.md#json-variants-o-schemaorg-productgroup).

## Correspondencia

| Override | JSON-LD |
| --- | --- |
| Documento de entidad | `ProductGroup` |
| `id` de la entidad | `productGroupID` |
| Valor por defecto del título o nombre | `name` del `ProductGroup` |
| Dimensiones de selección única (`max: 1`) que aparecen en algún `when` | `variesBy` |
| Cada combinación de opciones disponibles de esas dimensiones | Un `Product` en `hasVariant` |
| Valores resueltos de esa combinación | Propiedades del `Product` (`sku`, `name`, `image`, `offers`…) |
| Dimensiones de selección múltiple (`max` mayor que 1), como los extras | No generan variantes: son agregados del pedido. |
| Dimensiones que ningún `when` usa | Se omiten: no cambian datos. |
| Dimensiones con `operation` | Se omiten: no se eligen. |
| Opción con `available: false` | Se omite, o se publica con `availability: OutOfStock` si la página la muestra. |

### Dimensiones y `variesBy`

`variesBy` acepta URLs de schema.org. Google admite estas:

| Dimensión típica | `variesBy` | Propiedad del `Product` |
| --- | --- | --- |
| color | `https://schema.org/color` | `color` |
| talla, tamaño | `https://schema.org/size` | `size` |
| material | `https://schema.org/material` | `material` |
| estampado, diseño | `https://schema.org/pattern` | `pattern` |
| edad | `https://schema.org/suggestedAge` | `suggestedAge` |
| género | `https://schema.org/suggestedGender` | `suggestedGender` |

Una dimensión que no está en esta lista (por ejemplo, `locale` o `region`) no va en `variesBy`. Si distingue variantes, se publica en el `Product` como `additionalProperty` con un `PropertyValue`.

### Claves de valores

El formato override no impone nombres de claves, así que cada plataforma define una tabla de correspondencia. Para los ejemplos de este repositorio:

| Clave de la entidad | Propiedad JSON-LD |
| --- | --- |
| `titulo` | `name` |
| `descripcion` | `description` |
| `sku` | `sku` (ver nota sobre unicidad) |
| `imagen` + `galeria` | `image` (lista de URLs absolutas) |
| `precio` | `offers.price` |
| `stock` | `offers.availability`: `InStock` si es mayor que 0, `OutOfStock` si no |
| `ficha.material` | `material` |

La moneda (`priceCurrency`) no está en la entidad: la entrega la plataforma (la tienda o la galería), por ejemplo `CLP`.

## Algoritmo

1. Leer la entidad y su documento de dimensiones (`dimensions`).
2. Elegir las dimensiones que definen variantes: las que tienen `options` y `max: 1`, y aparecen en algún `when`.
3. Calcular todas las combinaciones de sus opciones disponibles (producto cartesiano).
4. Para cada combinación, resolver la variación con el [algoritmo del formato](../README.md#cómo-se-resuelve-una-variación). Las dimensiones no elegidas usan su `default`.
5. Construir un `Product` con los valores resueltos, la propiedad de cada dimensión (`color`, `size`…) con el `label` de la opción, y una `offers` con su URL, precio, moneda y disponibilidad.
6. Construir el `ProductGroup` con `productGroupID`, `name`, `description`, `brand`, `variesBy` y la lista `hasVariant`.

```
grupo = { "@type": "ProductGroup", productGroupID: entidad.id, variesBy: [...], hasVariant: [] }
usadas = claves de todos los entidad.overrides[].when
dims = dimensiones.dimensions.filter(d => d.options && (d.max ?? 1) == 1 && d.key in usadas)
para cada combinación en producto(dims.map(d => opcionesDisponibles(d))):
  vals = resolver(entidad, dimensiones, combinación)
  grupo.hasVariant.push(producto(vals, combinación))
```

### `sku` único por variante

Google pide un identificador único por variante (`sku` o `gtin`). Si la entidad no define un `sku` distinto para cada combinación, se compone uno con el `sku` resuelto y los `value` de las dimensiones que no lo cambian. En el ejemplo, el `sku` cambia por color (`POL-BAS-NEG`) pero no por talla, así que la variante negra talla S queda `POL-BAS-NEG-S`.

### URL de cada variante

Cada `offers.url` debe llevar a la página con esa variante seleccionada. Una convención simple es usar las claves de dimensión como parámetros: `?color=negro&talla=S`.

## Ejemplo

Entrada: [`examples/entities/polera-basica.json`](../examples/entities/polera-basica.json) con las dimensiones [`examples/dimensions/ropa.json`](../examples/dimensions/ropa.json).

- Dimensiones de variante: `color` (3 opciones) y `talla` (4 disponibles; `XXL` está apagada). Son 12 variantes.
- Ningún `when` usa `empaque`: se omite.

Salida completa: [`examples/json-ld/polera-basica.productgroup.json`](../examples/json-ld/polera-basica.productgroup.json). Un extracto:

```json
{
  "@context": "https://schema.org/",
  "@type": "ProductGroup",
  "name": "Polera básica",
  "description": "Algodón peinado, cuello redondo.",
  "productGroupID": "polera-basica",
  "url": "https://tienda.example.com/poleras/polera-basica",
  "brand": { "@type": "Brand", "name": "[TU MARCA]" },
  "variesBy": ["https://schema.org/color", "https://schema.org/size"],
  "hasVariant": [
    {
      "@type": "Product",
      "sku": "POL-BAS-BLA-XL",
      "name": "Polera básica blanca, talla XL",
      "color": "Blanco",
      "size": "XL",
      "image": ["https://tienda.example.com/img/polera-basica/blanco.jpg"],
      "material": "100% algodón",
      "offers": {
        "@type": "Offer",
        "url": "https://tienda.example.com/poleras/polera-basica?color=blanco&talla=XL",
        "price": 10990,
        "priceCurrency": "CLP",
        "availability": "https://schema.org/InStock"
      }
    },
    {
      "@type": "Product",
      "sku": "POL-BAS-NEG-S",
      "name": "Polera básica negra, talla S",
      "color": "Negro",
      "size": "S",
      "image": ["https://tienda.example.com/img/polera-basica/negro.jpg"],
      "material": "100% algodón",
      "offers": {
        "@type": "Offer",
        "url": "https://tienda.example.com/poleras/polera-basica?color=negro&talla=S",
        "price": 9990,
        "priceCurrency": "CLP",
        "availability": "https://schema.org/OutOfStock"
      }
    }
  ]
}
```

Qué salió de cada override:

| Variante | Override aplicado | Resultado |
| --- | --- | --- |
| blanco, XL | `{ "talla": "XL" }` | precio 10.990 |
| negro, S | `{ "color": "negro" }` y luego `{ "color": "negro", "talla": "S" }` | título y sku negros; stock 0 → `OutOfStock` |

## Comprobar el resultado

- Probar la página con la [prueba de resultados enriquecidos](https://search.google.com/test/rich-results) de Google.
- Publicar el JSON-LD en la página del producto, dentro de `<script type="application/ld+json">`.
- Si cada variante tiene su propia página, cada una publica su `Product` con `isVariantOf` apuntando al grupo, en lugar de anidar todo en `hasVariant`.
