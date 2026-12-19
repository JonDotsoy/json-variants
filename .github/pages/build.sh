#!/usr/bin/env bash
# Arma el sitio de documentación en _site/ (o en la carpeta indicada).
# Copia las páginas, el logo, los ejemplos y los schemas, y compila
# override.js para el navegador con bun. Uso: .github/pages/build.sh [salida]
set -euo pipefail

root="$(cd "$(dirname "$0")/../.." && pwd)"
out="${1:-$root/_site}"

rm -rf "$out"
mkdir -p "$out"

cp "$root"/.github/pages/*.html "$root"/.github/pages/*.css "$root"/.github/pages/*.js "$out"/
# Estándar versionado: .github/pages/v1/ se publica en /v1/.
cp -R "$root/.github/pages/v1" "$out/v1"
# Los schemas v1 se publican en /v1/schemas/ (su $id); /schemas/ queda como alias.
cp -R "$root/schemas" "$out/v1/schemas"
cp -R "$root/assets" "$out/assets"
cp -R "$root/examples" "$out/examples"
cp -R "$root/schemas" "$out/schemas"

# override.js depende de temporal-polyfill: se instala antes de compilar.
(cd "$root/packages/override" && bun install --frozen-lockfile)

bun build "$root/packages/override/src/override.ts" --outdir "$out/lib" --target browser

echo "Sitio generado en $out"
