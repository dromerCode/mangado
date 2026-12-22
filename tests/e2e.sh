#!/usr/bin/env bash
# Arranca MangaDõ con datos temporales en un puerto libre, hace el recorrido y lo apaga.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp="$(mktemp -d)"
port="$(.venv/bin/python -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1])')"
MANGADO_DATA="$tmp/data" .venv/bin/python -m uvicorn app.main:from_env --factory --port "$port" --no-access-log --log-level warning &
server=$!
trap 'kill "$server"; rm -rf "$tmp"' EXIT
.venv/bin/python -m tests.tools.shelf_photo "$tmp/estanteria.jpg"
until curl -sf "http://127.0.0.1:$port/api/estado" -o /dev/null; do sleep .3; done
mkdir -p docs/capturas
node tests/e2e.mjs "http://127.0.0.1:$port" "$tmp/estanteria.jpg" docs/capturas
