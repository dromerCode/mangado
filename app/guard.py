"""La puerta: quién puede hablar con la app, cuánto puede mandar y qué cabeceras lleva cada respuesta.

No hay contraseña. Esto evita que OTRA web abierta en tu navegador lea o escriba aquí; no decide qué personas entran.
"""
from __future__ import annotations

import re
from urllib.parse import urlsplit

from starlette.datastructures import Headers, MutableHeaders
from starlette.exceptions import HTTPException
from starlette.responses import JSONResponse

LOCAL = ("localhost", "127.0.0.1", "::1")
MAX_BODY = 1024 * 1024
HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Permissions-Policy": "camera=(self), microphone=(), geolocation=()",  # la cámara, solo para leer códigos de barras desde la propia app
    "Content-Security-Policy": "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; "
                               "form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
}


def _hostname(host: str) -> str:
    try:
        if not re.fullmatch(r"(?:[a-zA-Z0-9._-]+|\[[0-9a-fA-F:]+\])(?::[0-9]{1,5})?", host):
            return ""
        parsed = urlsplit(f"//{host}")
        if parsed.port == 0:
            return ""
        return (parsed.hostname or "").rstrip(".")
    except ValueError:
        return ""


class Guard:
    def __init__(self, app, hosts=(), limits: dict[str, int] | None = None):
        self.app = app
        self.hosts = {h.lower() for h in (*LOCAL, *hosts)}
        self.limits = limits or {}

    def refuse(self, scope, headers: Headers) -> tuple[int, str] | None:
        host = headers.get("host", "")
        # Una web ajena puede hacer que su dominio apunte a 127.0.0.1; el nombre que manda el navegador la delata.
        if len(headers.getlist("host")) != 1 or _hostname(host) not in self.hosts:
            return 421, "MangaDõ no atiende con ese nombre. Si es tuyo, añádelo a MANGADO_ALLOWED_HOSTS"
        if scope["method"] not in ("GET", "HEAD"):
            site, origin = headers.get("sec-fetch-site"), headers.get("origin")
            # Sin HTTPS el navegador no manda sec-fetch-site: entonces decide el origen.
            if (site and site not in ("same-origin", "none")) or (origin and origin.lower() != f"{scope['scheme']}://{host.lower()}"):
                return 403, "Petición de otra web"
        return None

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        path, headers = scope["path"], Headers(scope=scope)
        limit = self.limits.get(path, MAX_BODY)
        too_big = f"Pesa demasiado (máximo {limit // (1024 * 1024)} MB)"
        seen = 0

        async def counted():
            """Aunque no diga cuánto va a mandar, se corta al pasarse, antes de llenar el disco."""
            nonlocal seen
            message = await receive()
            seen += len(message.get("body", b""))
            if seen > limit:
                raise HTTPException(413, too_big)
            return message

        async def dressed(message):
            if message["type"] == "http.response.start":
                out = MutableHeaders(scope=message)
                for key, value in HEADERS.items():
                    out[key] = value
                if re.match(r"/api/(fotos|exportar)", path):
                    out["Cache-Control"] = "no-store"
                elif path.startswith("/api/portadas/") and message["status"] == 200:  # el nombre es la huella: no cambia nunca
                    out["Cache-Control"] = "private, max-age=31536000, immutable"
                elif path.startswith("/api/buscar/") and message["status"] == 200:
                    out["Cache-Control"] = "private, max-age=86400"
                elif not path.startswith("/fonts/"):
                    out["Cache-Control"] = "no-cache"
            await send(message)

        refused = self.refuse(scope, headers)
        length = headers.get("content-length", "")
        if not refused and "content-length" in headers:
            if len(headers.getlist("content-length")) != 1 or not re.fullmatch(r"[0-9]{1,20}", length):
                refused = 400, "Longitud no válida"
            elif int(length) > limit:
                refused = 413, too_big
        if not refused and scope["method"] == "POST":
            kind = headers.get("content-type", "").split(";")[0].strip().lower()
            if path in {"/api/importar", "/api/inicio", "/api/kavita/preview", "/api/kavita/apply"} and kind != "application/json":
                refused = 415, "Envía un archivo JSON"
            if path in {"/api/fotos", "/api/portadas"} and kind != "multipart/form-data":
                refused = 415, "Envía la foto como archivo"
        if refused:
            return await JSONResponse({"detail": refused[1]}, refused[0])(scope, receive, dressed)
        await self.app(scope, counted, dressed)
