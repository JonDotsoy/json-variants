# Reducers (operaciones propias)

> **Los reducers no son parte del estándar override.json.** Son una extensión exclusiva de override.js: las funciones no existen en JSON, así que solo se usan desde código. El formato solo define las operaciones por nombre. Para cómo se comparan las opciones, ver [matchers](./matchers.md).

En código, `dimensions[].behavior` (y `operations[clave]`) puede ser una función `(current, operand, { key, when }) => nuevo` que se usa como reducer de esa dimensión. Se ejecuta después de las operaciones estándar, en el orden de la lista de overrides. Si una dimensión que coincide tiene reducer, manda sobre las operaciones estándar de las otras. No es JSON: el schema sigue exigiendo los nombres de operación.

Las operaciones estándar están disponibles como reducers en `override.behaviors` (`override`, `replace`, `sum`, `subtract`, `multiply`, `divide`). Usadas como `behavior`, el motor las trata igual que su nombre; también se pueden componer dentro de un reducer propio:

```ts
{ key: "talla", behavior: override.behaviors.sum, /* … */ }
{ key: "talla", behavior: (a, b) => ({ ...a, value: override.behaviors.sum(a.value, b.value) }), /* … */ }
```

Los matchers incluidos también cuelgan de la función: `override.matchers.<name>` (`literal`, `locale`, `PlainDate`, …, `semver`; es el mismo objeto que `defaultMatchers`). Sirven como `type` de una dimensión (`type: override.matchers.locale` equivale a `type: "locale"`) y para llamarlos directo: `override.matchers.literal("a", "a")`.
