#!/bin/zsh
# Sube la versión de firefox/ a addons.mozilla.org (canal público) con la API de Mozilla.
# Las claves se leen del Llavero de macOS (servicios amo-api-key y amo-api-secret) o de WEB_EXT_API_KEY / WEB_EXT_API_SECRET.
# No esperan la revisión humana: la versión queda en la fila de revisión de Mozilla.
set -euo pipefail
cd "${0:A:h}"

: ${WEB_EXT_API_KEY:=$(security find-generic-password -s amo-api-key -w 2>/dev/null || true)}
: ${WEB_EXT_API_SECRET:=$(security find-generic-password -s amo-api-secret -w 2>/dev/null || true)}
if [[ -z $WEB_EXT_API_KEY || -z $WEB_EXT_API_SECRET ]]; then
  echo "Faltan las claves de la API de Mozilla: guárdalas en el Llavero de macOS o en WEB_EXT_API_KEY / WEB_EXT_API_SECRET." >&2
  exit 1
fi
export WEB_EXT_API_KEY WEB_EXT_API_SECRET

version=$(python3 -c "import json;print(json.load(open('firefox/manifest.json'))['version'])")
echo "Validando firefox/ (versión $version)…"
npx -y web-ext@8 lint --source-dir firefox

echo "Subiendo la versión $version a addons.mozilla.org…"
npx -y web-ext@8 sign \
  --source-dir firefox \
  --artifacts-dir dist \
  --channel listed \
  --amo-metadata dist/amo-metadata.json \
  --approval-timeout 0
echo "Listo. Si cambió dist/politica-de-privacidad.md, pégala también en la ficha de addons.mozilla.org."
