#!/usr/bin/env bash
# Sin nada, enseña las copias que hay. Con un nombre, vuelve a esa (con MangaDõ apagada).
#   ./restaurar.sh         ./restaurar.sh mangado-2026-12-22.db
set -euo pipefail
. "$(dirname "$0")/entorno.sh"
exec .venv/bin/python -m app.restaurar "$@"
