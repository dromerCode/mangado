"""Junta las piezas: la colección, las copias, las portadas, la puerta, las rutas y los estáticos."""
from __future__ import annotations

import os
import re
import sqlite3
import threading
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import Depends, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from . import codes, covers as cv, store as st
from .api import codes as code_routes, covers as cover_routes, data as data_routes, series as series_routes
from .backups import KEEP, Backups
from .common import ROOT
from .guard import Guard
from .photos import MAX_PHOTO

MAX_IMPORT = 20 * 1024 * 1024


def create_app(folder: Path, keep: int = KEEP, hosts=(), covers=None, books=None) -> FastAPI:
    if folder.resolve().is_relative_to((ROOT / "web").resolve()):
        raise ValueError("La carpeta de datos no puede estar bajo la interfaz pública")
    data = st.Store(folder)
    copies = Backups(folder, keep)
    art = cv.Covers(data, covers)

    @asynccontextmanager
    async def lifespan(_):
        """Copia al arrancar, cada hora si algo ha cambiado, y al apagar."""
        with copies.in_use():
            copies.attempt()
            stop = threading.Event()
            thread = threading.Thread(target=copies.loop, args=(stop,), daemon=True)
            thread.start()
            painter = threading.Thread(target=art.run, daemon=True)
            if art.source:
                painter.start()
            yield
            stop.set()
            art.stop()
            thread.join()
            if art.source:
                painter.join(timeout=3)  # si está esperando a la red no se le espera
            copies.attempt()

    def after(request: Request):
        """Tras cada cambio se repasa si falta alguna portada. Si no falta, no sale nada a la red."""
        yield
        if request.method != "GET":
            art.wake()

    app = FastAPI(title="MangaDõ", docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan, dependencies=[Depends(after)])
    app.state.covers = art
    app.add_middleware(Guard, hosts=hosts, limits={"/api/portadas": MAX_PHOTO + 1024 * 1024, "/api/importar": MAX_IMPORT})

    @app.exception_handler(RequestValidationError)
    async def invalid_input(request, error):
        return JSONResponse({"detail": "Revisa el formato y los campos enviados"}, 422)

    @app.exception_handler(OSError)
    @app.exception_handler(sqlite3.Error)
    async def storage_error(request, error):
        return JSONResponse({"detail": "No se pudo acceder al almacenamiento local"}, 503)

    @app.exception_handler(OverflowError)
    async def absurd_number(request, error):  # un id que no cabe en SQLite
        return JSONResponse({"detail": "Ese número no existe"}, 404)

    app.include_router(data_routes.routes(data, art, books, copies))
    app.include_router(series_routes.routes(data, art))
    app.include_router(cover_routes.routes(data, art))
    app.include_router(code_routes.routes(data, art, books))
    app.mount("/", StaticFiles(directory=ROOT / "web", html=True))
    return app


def data_folder() -> Path:
    return Path(os.environ.get("MANGADO_DATA") or ROOT / "data").expanduser().absolute()


def from_env() -> FastAPI:
    keep = os.environ.get("MANGADO_COPIAS") or str(KEEP)
    if not keep.isdigit() or int(keep) < 1:
        raise SystemExit(f"MANGADO_COPIAS={keep}: pon cuántos días de copias guardar, 1 o más")
    hosts = re.split(r"[,\s]+", os.environ.get("MANGADO_ALLOWED_HOSTS", "").strip())
    return create_app(data_folder(), keep=int(keep), hosts=[h for h in hosts if h],
                      covers=cv.load(os.environ.get("MANGADO_PORTADAS") or "1"),
                      books=codes.load(os.environ.get("MANGADO_LIBROS") or "1", os.environ.get("MANGADO_TODOSTUSLIBROS") or "0"))
