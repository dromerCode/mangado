#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")"
base=/DATA/AppData/mangado
case "${1:-}" in
  --seco) base=$(mktemp -d); dns=prueba.example.ts.net ;;
  --desplegar) ;;
  *) echo "Uso: $0 --seco | --desplegar"; exit 2 ;;
esac
export DOCKER_CONFIG=/tmp/docker-picha
mkdir -p "$DOCKER_CONFIG"
ts() { docker exec tailscale tailscale "$@"; }
libre() {
  ts serve status --json | python3 -c '
import json,sys
c=json.load(sys.stdin) or {}
if "9443" in json.dumps(c):
    sys.exit("9443 aparece en Serve o Funnel. Revisa la configuración.")'
}
if [[ $1 == --desplegar ]]; then
  [[ $(id -un) == picha ]]
  [[ $(docker inspect -f '{{.HostConfig.NetworkMode}}' tailscale) == host ]] ||
    { echo "Tailscale no comparte localhost con el host"; exit 1; }
  dns=$(ts status --json | python3 -c '
import json,re,sys
s=json.load(sys.stdin)
d=s["Self"]["DNSName"].rstrip(".")
if s["BackendState"]!="Running" or not re.fullmatch(r"[a-zA-Z0-9.-]+\.ts\.net",d):
    sys.exit("Revisa Tailscale y MagicDNS")
print(d)')
  libre
  python3 -c 'import socket; socket.socket().bind(("127.0.0.1",9480))'
  names=$(docker ps -a --format '{{.Names}}')
  if grep -qx mangado <<<"$names"; then echo "Ya existe mangado"; exit 1; fi
  mkdir "$base"
fi
echo "Directorio: $base"
mkdir "$base"/{src,data}
cp -R app web pyproject.toml uv.lock despliegue/Dockerfile despliegue/.dockerignore "$base/src/"
cp despliegue/docker-compose.yml "$base/"
cd "$base"
printf 'DNS_TS=%s\nAPP_USER=%s:%s\n' "$dns" "$(id -u)" "$(id -g)" > .env
compose() { docker compose --env-file .env -f docker-compose.yml "$@"; }
compose config -q
if [[ $1 == --seco ]]; then
  echo "Compose válido. Plan: 127.0.0.1:9480 ← Serve HTTPS 9443"
  exit 0
fi
libre
ts serve status --json > serve-antes.json
compose up -d --build --wait --wait-timeout 120
curl --noproxy '*' -fsS -H "Host: $dns:9443" http://127.0.0.1:9480/api/estado >/dev/null
libre
ts serve --bg --https=9443 http://127.0.0.1:9480
echo "Comprueba desde el móvil: https://$dns:9443/"
