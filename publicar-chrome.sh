#!/bin/zsh
# Sube la versión de chrome/ a Chrome Web Store con la API v2 y la envía a revisión.
# Con --solo-subir, deja el paquete como borrador y no lo envía (sirve para que el panel muestre
# los cuadros de justificación de permisos nuevos antes de enviar).
# Con --solo-enviar, no sube nada: envía a revisión el borrador que ya está en la tienda.
# Las claves OAuth se leen del Llavero de macOS (servicios cws-client-id, cws-client-secret y cws-refresh-token)
# o de variables de entorno:
#   CWS_CLIENT_ID, CWS_CLIENT_SECRET, CWS_REFRESH_TOKEN
# Ficha: https://chromewebstore.google.com/detail/pohpngagedlajcjcpkdjapnfmaddjdgo
set -euo pipefail
cd "${0:A:h}"
solo_subir=false
solo_enviar=false
[[ ${1:-} == --solo-subir ]] && solo_subir=true
[[ ${1:-} == --solo-enviar ]] && solo_enviar=true

key() { security find-generic-password -s "$1" -w 2>/dev/null || true; }
: ${CWS_CLIENT_ID:=$(key cws-client-id)}
: ${CWS_CLIENT_SECRET:=$(key cws-client-secret)}
: ${CWS_REFRESH_TOKEN:=$(key cws-refresh-token)}
: ${CWS_PUBLISHER_ID:=0d7f1c0f-fc64-4ca2-bd1b-885872278be1}   # ID del editor (no es secreto)
: ${CWS_ITEM_ID:=pohpngagedlajcjcpkdjapnfmaddjdgo}            # ID de la ficha (no es secreto)
for v in CWS_CLIENT_ID CWS_CLIENT_SECRET CWS_REFRESH_TOKEN CWS_PUBLISHER_ID CWS_ITEM_ID; do
  if [[ -z ${(P)v} ]]; then
    echo "Falta $v: guárdala en el Llavero de macOS o defínela como variable de entorno." >&2
    exit 1
  fi
done

version=$(python3 -c "import json;print(json.load(open('chrome/manifest.json'))['version'])")
zip_file="dist/meeting-transcript-saver-chrome-$version.zip"
echo "Empaquetando chrome/ (versión $version)…"
rm -f "$zip_file"
(cd chrome && zip -qr "../$zip_file" . -x '.*')

echo "Pidiendo el token de acceso…"
token=$(curl -sS --fail-with-body https://oauth2.googleapis.com/token \
  --data-urlencode "client_id=$CWS_CLIENT_ID" \
  --data-urlencode "client_secret=$CWS_CLIENT_SECRET" \
  --data-urlencode "refresh_token=$CWS_REFRESH_TOKEN" \
  --data-urlencode "grant_type=refresh_token" |
  python3 -c "import json,sys;print(json.load(sys.stdin)['access_token'])")

base="https://chromewebstore.googleapis.com"
item="publishers/$CWS_PUBLISHER_ID/items/$CWS_ITEM_ID"

if ! $solo_enviar; then
  echo "Subiendo $zip_file…"
  upload=$(curl -sS --fail-with-body -X POST -H "Authorization: Bearer $token" -T "$zip_file" "$base/upload/v2/${item}:upload")
  echo "$upload"
  state=$(print -r -- "$upload" | python3 -c "import json,sys;print(json.load(sys.stdin).get('uploadState',''))")
  for i in {1..30}; do
    [[ $state == IN_PROGRESS ]] || break
    sleep 5
    state=$(curl -sS --fail-with-body -H "Authorization: Bearer $token" "$base/v2/${item}:fetchStatus" |
      python3 -c "import json,sys;d=json.load(sys.stdin);print(d.get('lastAsyncUploadState',''))")
  done
  if [[ $state != SUCCEEDED ]]; then
    echo "La subida no terminó bien (estado: $state)." >&2
    exit 1
  fi

fi

if $solo_subir; then
  echo "Listo. La versión $version quedó como borrador. Completa la ficha y luego corre: ./publicar-chrome.sh --solo-enviar"
  exit 0
fi

echo "Enviando a revisión…"
curl -sS --fail-with-body -X POST -H "Authorization: Bearer $token" -H "Content-Type: application/json" \
  -d '{"publishType":"DEFAULT_PUBLISH"}' "$base/v2/${item}:publish"
echo
echo "Listo. La versión $version queda en revisión de Google y se publica sola al aprobarse."
