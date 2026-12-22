#!/usr/bin/env bash
# Arranca MangaDõ. Por defecto solo escucha en este equipo (127.0.0.1).
#   ./arrancar.sh          MANGADO_PORT=9500 ./arrancar.sh
# Ajustes fijos: mangado.env (copia mangado.env.ejemplo).
set -euo pipefail
. "$(dirname "$0")/entorno.sh"
HOST="${MANGADO_HOST:-127.0.0.1}"
PORT="${MANGADO_PORT:-9480}"
echo "MangaDõ → http://$HOST:$PORT"
echo "Datos   → ${MANGADO_DATA:-$PWD/data}"
[ -n "${MANGADO_DATA:-}" ] || echo "          (carpeta de pruebas, sin copia nocturna; para los de verdad mira «Pasar a datos reales» en README.md)"
exec .venv/bin/python -m uvicorn app.main:from_env --factory --host "$HOST" --port "$PORT" --no-access-log --no-server-header
