#!/usr/bin/env bash
# El escáner con una cámara de mentira que «ve» un código de barras. Datos temporales y sin red.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp="$(mktemp -d)"
port="$(.venv/bin/python -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1])')"
MANGADO_DATA="$tmp/data" MANGADO_DEMO=0 MANGADO_RECOGNIZER=manual MANGADO_PORTADAS=tests.tools.fake_covers:FakeSource MANGADO_LIBROS=tests.tools.fake_covers:FakeBooks \
  .venv/bin/python -m uvicorn app.main:from_env --factory --port "$port" --no-access-log --log-level warning &
server=$!
trap 'kill "$server" || true; wait "$server" || true; rm -rf "$tmp"' EXIT
.venv/bin/python - "$tmp" <<'CAMERA'
import sys
import zxingcpp
from PIL import Image


def bars(code, scale):
    return Image.fromarray(zxingcpp.create_barcode(code, zxingcpp.BarcodeFormat.EAN13).to_image(scale=scale)).convert("L")


code = bars("9780306406157", 3)  # algo torcido, sobre una contraportada gris
frame = Image.new("L", (1280, 720), 170)
frame.paste(code, ((1280 - code.width) // 2, (720 - code.height) // 2))
frame = frame.rotate(4, fillcolor=170, resample=Image.Resampling.BICUBIC)
with open(f"{sys.argv[1]}/camara.y4m", "wb") as out:
    out.write(b"YUV4MPEG2 W1280 H720 F10:1 Ip A1:1 C420jpeg\n")
    for _ in range(10):
        out.write(b"FRAME\n" + frame.tobytes() + bytes([128]) * (640 * 360 * 2))
bars("9788467940008", 4).save(f"{sys.argv[1]}/foto.png")
CAMERA
for _ in $(seq 60); do curl -sf "http://127.0.0.1:$port/api/estado" -o /dev/null && break; sleep .3; done
out="${CAPTURAS:-docs/capturas}"
mkdir -p "$out"
node tests/escaner.mjs "http://127.0.0.1:$port" "$tmp" "$out"
