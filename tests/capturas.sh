#!/usr/bin/env bash
# Rehace las capturas y el GIF del README con una colección de muestra. Baja sus portadas de MangaDex; necesita ffmpeg.
#   MUESTRA=carpeta ./tests/capturas.sh     guarda ahí la colección, para no volver a bajarlas
set -euo pipefail
cd "$(dirname "$0")/.."
tmp="$(mktemp -d)"
data="${MUESTRA:-$tmp/data}"
fresh=1; [ -e "$data/mangado.db" ] && fresh=
port="$(.venv/bin/python -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1])')"
MANGADO_DATA="$data" MANGADO_LIBROS=0 .venv/bin/python -m uvicorn app.main:from_env --factory --port "$port" --no-access-log --log-level warning &
server=$!
trap 'kill "$server" || true; wait "$server" || true; rm -rf "$tmp"' EXIT
until curl -sf "http://127.0.0.1:$port/api/salud" -o /dev/null; do sleep .2; done
if [ -n "$fresh" ]; then .venv/bin/python -m tests.tools.muestra "http://127.0.0.1:$port"; fi
until curl -s "http://127.0.0.1:$port/api/estado" | grep -q '"covers_busy":false'; do sleep 1; done
out="${CAPTURAS:-docs/capturas}"
mkdir -p "$out" "$tmp/cuadros"
node tests/capturas.mjs "http://127.0.0.1:$port" "$out" "$tmp/cuadros"
ffmpeg -v error -y -f concat -safe 0 -i "$tmp/cuadros/lista.txt" -filter_complex "fps=15,scale=800:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=160:stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle" "$out/mangado.gif"
ls -la "$out"
