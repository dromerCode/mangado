# Lo comparten arrancar.sh y restaurar.sh: sitio, uv y los ajustes de mangado.env (si existe).
cd "$(dirname "${BASH_SOURCE[0]}")"
export PATH="$HOME/.local/bin:/DATA/claude-home/.local/bin:$PATH"
command -v uv >/dev/null || { echo "Falta uv: https://docs.astral.sh/uv/"; exit 1; }
if [ -f mangado.env ]; then
  while IFS='=' read -r key value || [ -n "$key" ]; do
    # Solo MANGADO_*, sin ejecutar nada. Lo que venga ya puesto en la orden manda sobre el archivo.
    if [[ "$key" =~ ^MANGADO_[A-Z_]+$ ]] && [ -z "${!key+x}" ]; then export "$key=$value"; fi
  done < mangado.env
fi
uv sync --quiet --no-dev --inexact
