FROM python:3.12-slim-bookworm
COPY --from=ghcr.io/astral-sh/uv:0.13.15 /uv /usr/local/bin/uv
RUN apt-get update && apt-get install -y --no-install-recommends libglib2.0-0 libgomp1
WORKDIR /opt/mangado
COPY pyproject.toml uv.lock ./
RUN uv sync --locked --no-dev --no-managed-python
COPY app app
COPY web web
RUN chmod -R a+rX app web
ENV HOME=/tmp PYTHONDONTWRITEBYTECODE=1
CMD [".venv/bin/python","-m","uvicorn","app.main:from_env","--factory","--host","127.0.0.1","--port","9480","--proxy-headers","--forwarded-allow-ips","127.0.0.1","--no-access-log","--no-server-header"]
