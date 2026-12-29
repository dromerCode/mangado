#!/usr/bin/env bash
# Arranca MangaDõ con datos temporales en un puerto libre, hace el recorrido y lo apaga.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp="$(mktemp -d)"
port="$(.venv/bin/python -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1])')"
MANGADO_DATA="$tmp/data" MANGADO_PORTADAS=tests.tools.fake_covers:FakeSource MANGADO_LIBROS=0 .venv/bin/python -m uvicorn app.main:from_env --factory --port "$port" --no-access-log --log-level warning &
server=$!
trap 'kill "$server" || true; wait "$server" || true; rm -rf "$tmp"' EXIT
.venv/bin/python - "$tmp/codigo.jpg" <<'CODE'
import sys
import zxingcpp
from PIL import Image
code = zxingcpp.create_barcode("9780306406157", zxingcpp.BarcodeFormat.EAN13)
Image.fromarray(code.to_image(scale=4)).rotate(6, fillcolor=255).save(sys.argv[1], quality=85)
CODE
until curl -sf "http://127.0.0.1:$port/api/estado" -o /dev/null; do sleep .3; done
.venv/bin/python -m tests.tools.fake_covers "http://127.0.0.1:$port"
out="${CAPTURAS:-tests/capturas}"
mkdir -p "$out"
node tests/carga.mjs "http://127.0.0.1:$port"
node tests/detalles.mjs "http://127.0.0.1:$port"
node tests/e2e.mjs "http://127.0.0.1:$port" "$out" "$tmp/codigo.jpg"
