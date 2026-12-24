#!/usr/bin/env bash
# Arma el sitio de documentación en _site/ (o en la carpeta indicada).
# Copia las páginas, el logo, los ejemplos y los schemas, y compila
# json-variants para el navegador con bun. Uso: .github/pages/build.sh [salida]
set -euo pipefail

root="$(cd "$(dirname "$0")/../.." && pwd)"
out="${1:-$root/_site}"

rm -rf "$out"
mkdir -p "$out"

cp "$root"/.github/pages/*.html "$root"/.github/pages/*.css "$root"/.github/pages/*.js "$out"/
# Páginas por idioma: es/ y en/ (la raíz y /v1/ solo redirigen según el navegador).
cp -R "$root/.github/pages/es" "$out/es"
cp -R "$root/.github/pages/en" "$out/en"
# Estándar versionado: /v1/ redirige a es/v1/ o en/v1/; el $id de los schemas no cambia.
cp -R "$root/.github/pages/v1" "$out/v1"
# Los schemas v1 se publican en /v1/schemas/ (su $id); /schemas/ queda como alias.
cp -R "$root/schemas" "$out/v1/schemas"
cp -R "$root/assets" "$out/assets"
cp -R "$root/examples" "$out/examples"
cp -R "$root/schemas" "$out/schemas"

# json-variants depende de temporal-polyfill: se instala antes de compilar.
(cd "$root/packages/override" && bun install --frozen-lockfile)

bun build "$root/packages/override/src/json-variants.ts" --outdir "$out/lib" --target browser

# Editor (React): página propia en es/editor/ y en/editor/; /editor/ redirige por idioma.
(cd "$root/.github/pages" && bun install --frozen-lockfile)
mkdir -p "$out/editor"
cp "$root/.github/pages/editor/index.html" "$root/.github/pages/editor/editor.css" "$out/editor/"
NODE_ENV=production bun build "$root/.github/pages/editor/main.tsx" --outdir "$out/editor" --target browser --minify

# Compilador de tablas (React): página propia en es/compiler/ y en/compiler/.
mkdir -p "$out/compiler"
cp "$root/.github/pages/compiler/index.html" "$root/.github/pages/compiler/compiler.css" "$out/compiler/"
NODE_ENV=production bun build "$root/.github/pages/compiler/main.tsx" --outdir "$out/compiler" --target browser --minify

# GitHub Pages deja css y js en la caché del navegador unos minutos. La versión en la URL hace que
# cada despliegue pida archivos nuevos y no se mezcle una página nueva con código anterior.
version="$(cd "$out" && find . -type f \( -name '*.js' -o -name '*.css' \) | LC_ALL=C sort | xargs cat | git hash-object --stdin | cut -c1-10)"
find "$out" -name '*.html' -exec perl -pi -e 's{((?:href|src)="\.{1,2}/[^":?]+\.(?:css|js))"}{$1?v='"$version"'"}g' {} +
perl -pi -e 's{(from "\./[^"?]+\.js)"}{$1?v='"$version"'"}g' "$out"/*.js

echo "Sitio generado en $out"
