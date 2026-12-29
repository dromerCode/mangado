"""Buscar series por su portada y cambiar las de las tuyas."""
from __future__ import annotations

import threading
from typing import Annotated

from fastapi import APIRouter, Form, Path as InPath, Query, UploadFile
from fastapi.responses import FileResponse, Response

from .. import core, covers as cv
from ..common import CoverSourceIn, fail, need_series, titled, twin
from ..photos import open_photo


def routes(data, art) -> APIRouter:
    api = APIRouter(prefix="/api")
    one_photo = threading.Lock()  # de una en una: varias grandes a la vez se comerían la memoria

    def need_source():
        if not art.source:
            fail("La búsqueda de portadas está apagada", 409)

    @api.get("/buscar")
    def look_up(q: Annotated[str, Query(min_length=1, max_length=200, pattern=r"\S")]):
        need_source()
        try:
            found = art.look(q.strip())
        except cv.SourceError:
            fail("MangaDex no contesta. Puedes apuntarla a mano", 503)
        with data.open() as db:
            mine = {r["source_id"]: r["id"] for r in db.execute(
                "SELECT c.source_id, s.id FROM cover_sources c JOIN series s ON s.id = c.series_id WHERE s.deleted_at IS NULL")}
            for option in found:
                same = twin(db, option["title"])
                option["series_id"] = mine.get(option["id"]) or (same["id"] if same else None)
        return found

    @api.get("/buscar/{source_id}/{file}")
    def look_up_thumb(source_id: Annotated[str, InPath(pattern=f"^{cv.UUID.pattern}$")], file: str):
        need_source()
        if not cv.FILE.fullmatch(file):
            fail("Esa portada no está", 404)
        try:
            body = art.thumb(source_id, file)
        except cv.SourceError:
            fail("MangaDex no contesta", 503)
        return Response(body, media_type="image/webp") if body else fail("Esa portada no está", 404)

    # --- las tuyas ---
    @api.get("/portadas/{name}")
    def cover_file(name: str):
        path = art.path(name)
        return FileResponse(path, media_type="image/webp") if path else fail("Esa portada no está", 404)

    @api.post("/portadas", status_code=201)
    def own_cover(foto: UploadFile, series_id: int = Form(), number: int = Form(ge=0, le=core.MAX_NUMBER)):
        with data.open() as db:
            need_series(db, series_id)
        with one_photo:
            art.keep(series_id, number, open_photo(foto))
        return {"ok": True}

    @api.delete("/series/{series_id}/tomos/{number}/portada")
    def drop_own_cover(series_id: int, number: int):
        with data.open() as db:
            need_series(db, series_id)
            if not db.execute("DELETE FROM covers WHERE series_id=? AND number=? AND own=1", (series_id, number)).rowcount:
                fail("Ese tomo no tiene foto tuya", 404)
        return {"ok": True}

    @api.get("/series/{series_id}/portadas")
    def cover_options(series_id: int, q: Annotated[str, Query(max_length=200)] = ""):
        with data.open() as db:
            series = titled(db, series_id)
        if not art.source:
            fail("La búsqueda de portadas está apagada", 409)
        try:
            return art.options(series, q.strip())
        except cv.SourceError:
            fail("MangaDex no contesta. Prueba en un rato", 503)

    @api.put("/series/{series_id}/portadas")
    def pick_covers(series_id: int, body: CoverSourceIn):
        with data.open() as db:
            db.execute("BEGIN IMMEDIATE")
            art.pick(db, titled(db, series_id), body.id, body.original, body.lang)
        return {"ok": True}

    return api
