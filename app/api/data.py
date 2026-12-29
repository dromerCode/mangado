"""La colección entera: verla, llevártela, recuperarla y sus copias."""
from __future__ import annotations

import json
import sqlite3
from datetime import date

from fastapi import APIRouter, Body as Payload
from fastapi.responses import Response

from .. import core, store as st, transfer
from ..backups import BackupError
from ..common import CATALOG, fail


def routes(data, art, books, copies) -> APIRouter:
    api = APIRouter(prefix="/api")
    credits = {"covers": getattr(art.source, "credits", []), "codes": getattr(books, "credits", [])}  # a quién se pregunta fuera

    @api.get("/estado")
    def state():
        """Todo lo que pinta la interfaz, de una vez."""
        with data.open() as db:
            items = st.collection(db)
            for s in items:
                s["summary"], s["total"] = core.summarize(s), core.total(s)
            art.attach(db, items)
            return {"covers_busy": art.busy, "series": items, "backup": copies.status(), "credits": credits}

    @api.get("/salud")
    def health():
        """Para Docker: si la base de datos contesta, la app está viva."""
        with data.open() as db:
            db.execute("SELECT 1 FROM series LIMIT 1").fetchone()
        return {"ok": True}

    @api.get("/catalogo")
    def catalog():
        return CATALOG

    @api.get("/exportar")
    def export():
        with data.open() as db:
            db.execute("BEGIN")
            payload = transfer.dump(db)
        return Response(json.dumps(payload, ensure_ascii=False, indent=1), media_type="application/json",
                        headers={"Content-Disposition": f'attachment; filename="mangado-{date.today()}.json"'})

    @api.post("/importar", status_code=201)
    def import_(payload: dict = Payload()):
        try:
            backup = transfer.read(payload)
            with data.open() as db:
                db.execute("BEGIN IMMEDIATE")
                if transfer.is_empty(db):  # si no, load lo rechaza y no hay nada que guardar
                    try:
                        copies.safety("antes-de-importar")
                    except (BackupError, sqlite3.Error, OSError):
                        fail("No se pudo guardar la copia previa. Importación cancelada", 503)
                return transfer.load(db, backup)
        except transfer.TransferError as error:
            fail(str(error), 409 if "colección vacía" in str(error) else 422)

    @api.post("/copias")
    def backup_now():
        copies.attempt()
        if copies.error:
            fail("No se ha podido crear la copia local. Vuelve a intentarlo", 503)
        return copies.status()

    return api
