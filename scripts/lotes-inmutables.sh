#!/bin/sh
# Los lotes publicados no cambian. Solo la pareja cifrada de la biblioteca puede borrarse.
# Uso: sh scripts/lotes-inmutables.sh <commit-base> [commit-final]
set -eu
BASE="${1:-}"; FIN="${2:-HEAD}"
CERO=0000000000000000000000000000000000000000
FIN="$(git rev-parse --verify --end-of-options "$FIN^{commit}")"
if [ -z "$BASE" ] || [ "$BASE" = "$CERO" ]; then BASE="$(git merge-base origin/main "$FIN" 2>/dev/null || true)"; fi
if [ -z "$BASE" ]; then echo "::error::No se pudo determinar el commit base; no se puede garantizar la inmutabilidad."; exit 1; fi
BASE="$(git rev-parse --verify --end-of-options "$BASE^{commit}")"
# Excluir solo adiciones. Sin pipelines que puedan ocultar un error de Git.
CAMBIOS="$(git diff --name-status --no-renames --diff-filter=a "$BASE" "$FIN" -- data/)"
if [ -n "$CAMBIOS" ]; then
  echo "::error title=Lote publicado modificado::Los lotes ya publicados no se editan ni se borran; solo se agregan lotes nuevos."
  echo "$CAMBIOS"; exit 1
fi
case "$0" in */*) GUARD_DIR="${0%/*}" ;; *) GUARD_DIR=. ;; esac
GUARD_DIR="$(CDPATH= cd -- "$GUARD_DIR" && pwd)"
node "$GUARD_DIR/biblioteca-inmutable.mjs" "$BASE" "$FIN"
echo "✔ Ningún lote publicado fue modificado ni borrado."
