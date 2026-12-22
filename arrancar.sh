#!/usr/bin/env bash
# Arranca MangaDõ. Por defecto solo escucha en este equipo (127.0.0.1).
#   ./arrancar.sh          MANGADO_PORT=9500 ./arrancar.sh
set -euo pipefail
cd "$(dirname "$0")"
export PATH="$HOME/.local/bin:/DATA/claude-home/.local/bin:$PATH"
command -v uv >/dev/null || { echo "Falta uv: https://docs.astral.sh/uv/"; exit 1; }
HOST="${MANGADO_HOST:-127.0.0.1}"
PORT="${MANGADO_PORT:-9480}"
uv sync --quiet --no-dev --inexact
echo "MangaDõ → http://$HOST:$PORT"
exec .venv/bin/python -m uvicorn app.main:from_env --factory --host "$HOST" --port "$PORT" --no-access-log
