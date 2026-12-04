#!/bin/sh
# Falla si un lote ya publicado (data/*) fue modificado o borrado. Solo se permiten archivos nuevos.
# Uso: sh scripts/lotes-inmutables.sh <commit-base> [commit-final]
set -eu
BASE="${1:-}"; FIN="${2:-HEAD}"
CERO=0000000000000000000000000000000000000000
if [ -z "$BASE" ] || [ "$BASE" = "$CERO" ]; then BASE="$(git merge-base origin/main "$FIN" 2>/dev/null || true)"; fi
if [ -z "$BASE" ]; then echo "::error::No se pudo determinar el commit base; no se puede garantizar la inmutabilidad."; exit 1; fi
git rev-parse --verify "$BASE^{commit}" >/dev/null
git rev-parse --verify "$FIN^{commit}" >/dev/null
# Excluir solo adiciones. Sin pipelines que puedan ocultar un error de Git.
CAMBIOS="$(git diff --name-status --no-renames --diff-filter=a "$BASE" "$FIN" -- data/ biblioteca/)"
if [ -n "$CAMBIOS" ]; then
  echo "::error title=Lote publicado modificado::Los lotes ya publicados no se editan ni se borran; solo se agregan lotes nuevos. Para una corrección autorizada, el administrador debe activar la variable PERMITIR_EDITAR_LOTES=1 y luego quitarla."
  echo "$CAMBIOS"; exit 1
fi
echo "✔ Ningún lote publicado fue modificado ni borrado."
