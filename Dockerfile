FROM python:3.12-slim-bookworm
COPY --from=ghcr.io/astral-sh/uv:0.13.15 /uv /usr/local/bin/uv
WORKDIR /opt/mangado
COPY pyproject.toml uv.lock ./
RUN uv sync --locked --no-dev --no-managed-python
COPY app app
COPY web web
RUN chmod -R a+rX app web && install -d -o 1000 -g 1000 -m 700 /coleccion
ENV HOME=/tmp PYTHONDONTWRITEBYTECODE=1 MANGADO_DATA=/coleccion
USER 1000:1000
HEALTHCHECK --interval=10s --timeout=6s --retries=5 --start-period=30s \
  CMD [".venv/bin/python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:9480/api/estado', timeout=4).read()"]
# Sin MANGADO_HOST solo escucha dentro: no hay contraseña, así que abrirla es cosa de quien la monta (docker-compose.yml).
CMD ["sh", "-c", "exec .venv/bin/python -m uvicorn app.main:from_env --factory --host \"${MANGADO_HOST:-127.0.0.1}\" --port 9480 --no-access-log --no-server-header"]
