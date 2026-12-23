"""La API y los estáticos. Todo lo que se decide está en core.py y match.py; aquí solo se conecta."""
from __future__ import annotations

import hashlib
import io
import json
import os
import re
import secrets
import sqlite3
import threading
from contextlib import asynccontextmanager
from datetime import date
from pathlib import Path
from typing import Annotated, Literal

from fastapi import Body as Payload, Depends, FastAPI, Form, HTTPException, Path as InPath, Query, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from PIL import Image, ImageOps
from pydantic import BaseModel, ConfigDict, Field

from . import codes, core, covers as cv, kavita, recognizers, store as st, transfer
from .backups import KEEP, BackupError, Backups
from .guard import Guard
from .match import build_proposals, squash
from .storage_paths import directory, regular

ROOT = Path(__file__).resolve().parent.parent
MAX_PHOTO = 25 * 1024 * 1024
MAX_PIXELS = 110_000_000  # un móvil de 108 Mpx; más es una bomba de memoria
MAX_IMPORT = 20 * 1024 * 1024
CATALOG = [{"title": t, "alt": a, "author": w} for t, a, w in json.loads((ROOT / "app/catalog.json").read_text("utf-8"))]


class Body(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Look(Body):
    color: int | None = Field(None, ge=0, le=99)
    motif: str | None = Field(None, max_length=20, pattern=r"^[a-z]*$")
    font: int | None = Field(None, ge=0, le=99)


class CoverSourceIn(Body):
    id: str | None = Field(None, pattern=f"^{cv.UUID.pattern}$")
    original: str = Field("", max_length=300)
    lang: str = Field("ja", max_length=10, pattern=r"^[a-z-]+$")


class SeriesIn(Body):
    title: str = Field(min_length=1, max_length=200)
    author: str = Field("", max_length=200)
    publisher: str = Field("", max_length=100)
    location: str = Field("", max_length=100)
    published: int | None = Field(None, ge=0, le=core.MAX_NUMBER)
    status: Literal["abierta", "completa", "pausada"] = "abierta"
    follow: bool = True
    look: Look = Look()
    numbers: str = Field("", max_length=400)
    cover: CoverSourceIn | None = None


class SeriesPatch(Body):
    title: str | None = Field(None, min_length=1, max_length=200)
    author: str | None = Field(None, max_length=200)
    publisher: str | None = Field(None, max_length=100)
    location: str | None = Field(None, max_length=100)
    published: int | None = Field(None, ge=0, le=core.MAX_NUMBER)
    status: Literal["abierta", "completa", "pausada"] | None = None
    follow: bool | None = None
    look: Look | None = None


class NumbersIn(Body):
    numbers: str = Field(min_length=1, max_length=400)
    owned: bool = True


class LoanIn(Body):
    borrower: str = Field(min_length=1, max_length=100)
    lent_on: date


class ReadingIn(Body):
    progress: Literal["sin_leer", "leyendo", "leido"]
    finished_on: date | None = None


class VolumePatch(Body):
    owned: bool | None = None
    isbn: str | None = Field(None, max_length=20)
    price: float | None = Field(None, ge=0, le=100000)
    acquired_on: date | None = None
    release_date: date | None = None
    dismissed: bool | None = None


class WishIn(Body):
    title: str = Field(min_length=1, max_length=200)
    series_id: int | None = None
    number: int | None = Field(None, ge=0, le=core.MAX_NUMBER)
    target_price: float | None = Field(None, ge=0, le=100000)
    seen_price: float | None = Field(None, ge=0, le=100000)
    seen_where: str = Field("", max_length=100)


class ConfirmItem(Body):
    series_id: int | None = None
    title: str = Field("", max_length=200)
    author: str = Field("", max_length=200)
    location: str = Field("", max_length=100)
    numbers: str = Field(min_length=1, max_length=400)
    isbn: str | None = Field(None, max_length=20)
    publisher: str = Field("", max_length=100)
    cover: CoverSourceIn | None = None


class FirstLoad(Body):
    backup: dict | None = None
    photo_id: str | None = None
    items: list[ConfirmItem] = Field(default_factory=list, max_length=200)
    review: str | None = None


class ConfirmIn(Body):
    items: list[ConfirmItem] = Field(min_length=1, max_length=200)


def create_app(folder: Path, recognizer=None, demo: bool = True, keep: int = KEEP, hosts=(), covers=None, books=None) -> FastAPI:
    if folder.resolve().is_relative_to((ROOT / "web").resolve()):
        raise ValueError("La carpeta de datos no puede estar bajo la interfaz pública")
    data = st.Store(folder)
    copies = Backups(folder, keep)
    art = cv.Covers(data, covers)
    seen_codes: dict[str, dict | None] = {}  # lo que ya se ha preguntado fuera desde que arrancó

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
    app.add_middleware(Guard, hosts=hosts, limits={"/api/fotos": MAX_PHOTO + 1024 * 1024, "/api/portadas": MAX_PHOTO + 1024 * 1024, "/api/importar": MAX_IMPORT,
                                                    "/api/inicio": MAX_IMPORT, "/api/kavita/apply": MAX_IMPORT})
    eyes = recognizer or recognizers.ManualRecognizer()

    with data.open() as db:  # el ejemplo entra una sola vez, en la primera arrancada
        if not db.execute("SELECT 1 FROM meta WHERE key='started'").fetchone():
            db.execute("INSERT INTO meta VALUES ('started', ?)", (st.now(),))
            if demo:
                st.seed_demo(db, date.today())

    @app.exception_handler(RequestValidationError)
    async def invalid_input(request, error):
        return JSONResponse({"detail": "Revisa el formato y los campos enviados"}, 422)

    @app.exception_handler(OSError)
    @app.exception_handler(sqlite3.Error)
    async def storage_error(request, error):
        return JSONResponse({"detail": "No se pudo acceder al almacenamiento local"}, 503)

    @app.exception_handler(st.ActiveLoan)
    async def active_loan(request, error):
        return JSONResponse({"detail": "Marca primero la devolución del préstamo pendiente"}, 409)

    @app.exception_handler(OverflowError)
    async def absurd_number(request, error):  # un id que no cabe en SQLite
        return JSONResponse({"detail": "Ese número no existe"}, 404)

    def fail(message: str, code: int = 422):
        raise HTTPException(code, message)

    def parse(text: str) -> list[int]:
        try:
            numbers = core.parse_numbers(text)
        except ValueError as error:
            fail(str(error))
        return numbers or fail("Falta decir qué tomos")

    def clean_isbn(code: str | None) -> str | None:
        digits = re.sub(r"[\s-]", "", code or "")
        if digits and not core.valid_isbn(digits):
            fail("Ese ISBN no cuadra: son 13 cifras y empieza por 978 o 979")
        return digits or None

    def need_series(db, series_id: int):
        row = db.execute("SELECT * FROM series WHERE id=? AND deleted_at IS NULL", (series_id,)).fetchone()
        return row or fail("Esa serie no está", 404)

    def twin(db, title: str):
        """Una serie con el mismo nombre, aunque cambien acentos o mayúsculas."""
        key = squash(title) or title.lower()
        return next((r for r in db.execute("SELECT id, title, demo FROM series WHERE deleted_at IS NULL")
                     if (squash(r["title"]) or r["title"].lower()) == key), None)

    def real_twin(db, title: str):
        """Como twin, pero si la que hay es de ejemplo la aparta: lo tuyo nunca se mezcla con datos inventados."""
        row = twin(db, title)
        if row and row["demo"]:
            db.execute("UPDATE series SET deleted_at=? WHERE id=?", (st.now(), row["id"]))
            return None
        return row

    def link_isbn(db, series_id: int, number: int, isbn: str | None):
        if isbn:
            db.execute("UPDATE volumes SET isbn=NULL WHERE isbn=? AND series_id IN (SELECT id FROM series WHERE deleted_at IS NOT NULL)", (isbn,))
            if db.execute("SELECT 1 FROM volumes WHERE isbn=? AND NOT (series_id=? AND number=?)", (isbn, series_id, number)).fetchone():
                fail("Ese ISBN ya está en otro tomo", 409)
        db.execute("UPDATE volumes SET isbn=? WHERE series_id=? AND number=?", (isbn, series_id, number))

    def snapshot(db) -> dict:
        today = date.today()
        first = db.execute("SELECT value FROM meta WHERE key='first_load'").fetchone()
        first = json.loads(first[0]) if first else None
        items = st.collection(db)
        wishes = st.wishes(db)
        undo = bool(first and first["digest"] == digest([items, wishes]))
        for s in items:
            s["summary"] = core.summarize(s, today)
        art.attach(db, items)
        return {
            "covers_busy": art.busy,
            "today": today.isoformat(), "series": items, "wishes": wishes, "can_undo_start": undo, "notices": core.notices(items, today),
            "stats": core.stats(items, today), "recognizer": {"name": eyes.name, "reads": eyes.reads},
            "backup": copies.status(),
            "photos": [dict(r) for r in db.execute("SELECT id, created_at FROM photos ORDER BY created_at DESC")
                       if not first or first.get("photo") != r["id"]],
            "demo": any(s["demo"] for s in items) or bool(db.execute("SELECT 1 FROM wishes WHERE demo=1 AND deleted_at IS NULL").fetchone()),
        }

    @app.get("/api/estado")
    def state():
        with data.open() as db:
            return snapshot(db)

    @app.get("/api/catalogo")
    def catalog():
        return CATALOG

    @app.get("/api/avisos")
    def alerts():
        """Para enganchar un aviso de fuera (Telegram, pocketpanel…): tomos que ya han salido y no tienes."""
        with data.open() as db:
            return core.notices(st.collection(db), date.today())

    @app.get("/api/exportar")
    def export():
        with data.open() as db:
            db.execute("BEGIN")
            payload = transfer.dump(db)
        return Response(json.dumps(payload, ensure_ascii=False, indent=1), media_type="application/json",
                        headers={"Content-Disposition": f'attachment; filename="mangado-{date.today()}.json"'})

    @app.post("/api/importar", status_code=201)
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

    @app.post("/api/kavita/preview")
    def kavita_preview(snapshot: kavita.Snapshot):
        with data.open() as db:
            db.execute("BEGIN")
            return kavita.preview(db, snapshot)

    @app.post("/api/kavita/apply")
    def kavita_apply(snapshot: kavita.Snapshot, rows: list[dict]):
        with data.open() as db:
            db.execute("BEGIN IMMEDIATE")
            current = kavita.preview(db, snapshot)
            if current != rows:
                fail("La vista previa ha cambiado. Vuelve a revisar el archivo", 409)
            if any(row["add"] for row in current):
                try:
                    copies.safety("antes-de-kavita")
                except (BackupError, sqlite3.Error, OSError):
                    fail("No se pudo guardar la copia previa. Importación cancelada", 503)
            return kavita.apply(db, current)

    # --- series y tomos -------------------------------------------------------------------------------------------
    @app.post("/api/series", status_code=201)
    def create_series(body: SeriesIn):
        numbers = parse(body.numbers) if body.numbers else []
        with data.open() as db:
            existing = real_twin(db, body.title)
            if existing:
                fail(f"Ya tienes «{existing['title']}». Añade los tomos desde su ficha", 409)
            fields = body.model_dump(exclude={"numbers", "look", "cover"})
            known = next((c for c in CATALOG if squash(c["title"]) == squash(body.title)), None)
            if known:
                fields["alt"] = known["alt"]
                fields["author"] = fields["author"] or known["author"]
            sid = st.add_series(db, look=body.look.model_dump(exclude_none=True), **fields)
            st.set_owned(db, sid, numbers, True, date.today().isoformat())
            if body.cover and body.cover.id:  # la ha elegido al buscarla: no hay que adivinarla
                art.pick(db, titled(db, sid), body.cover.id, body.cover.original, body.cover.lang)
            return {"id": sid}

    @app.patch("/api/series/{series_id}")
    def edit_series(series_id: int, body: SeriesPatch):
        fields = body.model_dump(exclude_unset=True, exclude_none=True)
        if "published" in body.model_fields_set:
            fields["published"] = body.published  # este sí se puede vaciar
        with data.open() as db:
            need_series(db, series_id)
            if "title" in fields:
                other = twin(db, fields["title"])
                if other and other["id"] != series_id:
                    fail(f"Ya tienes otra serie llamada «{other['title']}»", 409)
            if "look" in fields:
                fields["look"] = json.dumps(fields["look"])
            for key, value in fields.items():  # las claves salen del modelo, no de la petición
                db.execute(f"UPDATE series SET {key}=? WHERE id=?", (value, series_id))
        return {"ok": True}

    @app.delete("/api/series/{series_id}")
    def delete_series(series_id: int):
        with data.open() as db:
            need_series(db, series_id)
            db.execute("BEGIN IMMEDIATE")
            if db.execute("SELECT 1 FROM loans WHERE series_id=?", (series_id,)).fetchone():
                raise st.ActiveLoan()
            db.execute("UPDATE series SET deleted_at=? WHERE id=?", (st.now(), series_id))
        return {"ok": True}

    @app.post("/api/series/{series_id}/recuperar")
    def restore_series(series_id: int):
        with data.open() as db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("SELECT title FROM series WHERE id=? AND deleted_at IS NOT NULL", (series_id,)).fetchone()
            if not row:
                fail("No hay nada que recuperar", 404)
            if twin(db, row["title"]):
                fail(f"Ya vuelve a haber una serie «{row['title']}»", 409)
            if db.execute("SELECT 1 FROM kavita k JOIN series s ON k.series_id=s.id WHERE s.deleted_at IS NULL "
                          "AND k.source_id=(SELECT source_id FROM kavita WHERE series_id=?)", (series_id,)).fetchone():
                fail("Ya hay una serie activa con ese identificador de Kavita", 409)
            db.execute("UPDATE series SET deleted_at=NULL WHERE id=?", (series_id,))
        return {"ok": True}

    @app.put("/api/series/{series_id}/tomos")
    def mark_volumes(series_id: int, body: NumbersIn):
        numbers = parse(body.numbers)
        with data.open() as db:
            need_series(db, series_id)
            st.set_owned(db, series_id, numbers, body.owned, date.today().isoformat())
        return {"numbers": numbers}

    @app.post("/api/series/{series_id}/tomos/{number}/prestamo", status_code=201)
    def lend(series_id: int, number: int, body: LoanIn):
        if body.lent_on > date.today():
            fail("El préstamo no puede empezar en el futuro")
        with data.open() as db:
            db.execute("BEGIN IMMEDIATE")
            need_series(db, series_id)
            if not db.execute("SELECT 1 FROM volumes WHERE series_id=? AND number=? AND owned=1",
                              (series_id, number)).fetchone():
                fail("Solo puedes prestar un tomo que tienes", 409)
            if not db.execute("INSERT OR IGNORE INTO loans VALUES (?,?,?,?)",
                              (series_id, number, body.borrower, body.lent_on.isoformat())).rowcount:
                raise st.ActiveLoan()
        return {"ok": True}

    @app.delete("/api/series/{series_id}/tomos/{number}/prestamo")
    def give_back(series_id: int, number: int):
        with data.open() as db:
            need_series(db, series_id)
            if not db.execute("DELETE FROM loans WHERE series_id=? AND number=?", (series_id, number)).rowcount:
                fail("Este tomo no está prestado", 404)
        return {"ok": True}

    @app.put("/api/series/{series_id}/tomos/{number}/lectura")
    def set_reading(series_id: int, number: int, body: ReadingIn):
        if not 0 <= number <= core.MAX_NUMBER:
            fail("Número de tomo imposible")
        if body.finished_on and (body.progress != "leido" or body.finished_on > date.today()):
            fail("Solo un tomo leído puede tener fecha de fin, como máximo hoy")
        with data.open() as db:
            db.execute("BEGIN IMMEDIATE")
            need_series(db, series_id)
            pair = (series_id, number)
            if body.progress == "sin_leer":
                db.execute("DELETE FROM reading WHERE series_id=? AND number=?", pair)
            else:
                paper = db.execute("SELECT owned FROM volumes WHERE series_id=? AND number=?", pair).fetchone()
                digital = db.execute("SELECT numbers FROM kavita WHERE series_id=?", (series_id,)).fetchone()
                if not ((paper and paper[0]) or (digital and number in json.loads(digital[0]))):
                    fail("El tomo debe estar en papel o en Kavita", 409)
                db.execute("INSERT OR IGNORE INTO volumes (series_id, number) VALUES (?,?)", pair)
                db.execute("INSERT INTO reading VALUES (?,?,?,?) ON CONFLICT(series_id, number) "
                           "DO UPDATE SET progress=excluded.progress, finished_on=excluded.finished_on",
                           (*pair, body.progress, body.finished_on and body.finished_on.isoformat()))
        return {"ok": True}

    @app.patch("/api/series/{series_id}/tomos/{number}")
    def edit_volume(series_id: int, number: int, body: VolumePatch):
        if not 0 <= number <= core.MAX_NUMBER:
            fail("Número de tomo imposible")
        fields = body.model_dump(exclude_unset=True, mode="json")
        with data.open() as db:
            need_series(db, series_id)
            db.execute("INSERT OR IGNORE INTO volumes (series_id, number) VALUES (?,?)", (series_id, number))
            if "isbn" in fields:
                link_isbn(db, series_id, number, clean_isbn(fields.pop("isbn")))
            owned = fields.pop("owned", None)
            if owned is not None:
                st.set_owned(db, series_id, [number], owned, date.today().isoformat())
            if fields.get("dismissed", False) is None:
                fields.pop("dismissed")
            for key, value in fields.items():
                db.execute(f"UPDATE volumes SET {key}=? WHERE series_id=? AND number=?", (value, series_id, number))
        return {"ok": True}

    # --- buscar para añadir ---------------------------------------------------------------------------------------
    def need_source():
        if not art.source:
            fail("La búsqueda de portadas está apagada", 409)

    @app.get("/api/buscar")
    def look_up(q: Annotated[str, Query(min_length=1, max_length=200, pattern=r"\S")]):
        need_source()
        try:
            found = art.look(q.strip())
        except cv.SourceError:
            fail("MangaDex no contesta. Puedes apuntarla a mano", 503)
        with data.open() as db:
            mine = {r["source_id"]: r["id"] for r in db.execute(
                "SELECT c.source_id, s.id FROM cover_sources c JOIN series s ON s.id = c.series_id WHERE s.deleted_at IS NULL AND NOT s.demo")}
            for option in found:
                same = twin(db, option["title"])
                option["series_id"] = mine.get(option["id"]) or (same["id"] if same and not same["demo"] else None)
        return found

    @app.get("/api/buscar/{source_id}/{file}")
    def look_up_thumb(source_id: Annotated[str, InPath(pattern=f"^{cv.UUID.pattern}$")], file: str):
        need_source()
        if not cv.FILE.fullmatch(file):
            fail("Esa portada no está", 404)
        try:
            body = art.thumb(source_id, file)
        except cv.SourceError:
            fail("MangaDex no contesta", 503)
        return Response(body, media_type="image/webp") if body else fail("Esa portada no está", 404)

    # --- códigos de barras ----------------------------------------------------------------------------------------
    @app.get("/api/codigo/{isbn}")
    def read_code(isbn: str):
        """Qué tomo es: primero lo que ya sabes tú; si no, los catálogos. Sin título, es que no lo conoce nadie."""
        if not core.valid_isbn(isbn) or not isbn.isdigit():
            fail("Ese código no es de un libro")
        with data.open() as db:
            row = db.execute("SELECT v.number, v.owned, s.id, s.title, s.author, s.publisher FROM volumes v JOIN series s ON s.id = v.series_id "
                             "WHERE v.isbn=? AND s.deleted_at IS NULL AND NOT s.demo", (isbn,)).fetchone()
        if row:
            return {"isbn": isbn, "series_id": row["id"], "title": row["title"], "number": row["number"], "owned": bool(row["owned"]),
                    "author": row["author"], "publisher": row["publisher"], "cover": None}
        if isbn not in seen_codes and books:
            try:
                seen_codes[isbn] = books.find(isbn)
            except cv.SourceError:
                fail("Los catálogos de libros no contestan. Escríbelo tú o prueba en un rato", 503)
        found, cover = seen_codes.get(isbn), None
        if not found:
            return {"isbn": isbn, "series_id": None, "title": "", "number": None, "owned": False, "author": "", "publisher": "", "cover": None}
        if art.source:
            try:
                cover = art.guess(found["title"], found["author"])
            except cv.SourceError:
                pass  # sin portada se apunta igual
        title = codes.tidy(found["title"], cover["title"]) if cover else found["title"]
        with data.open() as db:
            same = twin(db, title) or twin(db, found["title"])
            same = same if same and not same["demo"] else None
            owned = bool(same and found["number"] is not None and db.execute(
                "SELECT 1 FROM volumes WHERE series_id=? AND number=? AND owned=1", (same["id"], found["number"])).fetchone())
        return {"isbn": isbn, "series_id": same["id"] if same else None, "title": same["title"] if same else title, "number": found["number"], "owned": owned,
                "author": found["author"] or (cover["author"] if cover else ""), "publisher": found["publisher"], "cover": cover}

    @app.post("/api/escaneo", status_code=201)
    def save_codes(body: ConfirmIn):
        with data.open() as db:
            db.execute("BEGIN IMMEDIATE")
            return {"added": insert_items(db, body)}

    # --- portadas -------------------------------------------------------------------------------------------------
    @app.get("/api/portadas/{name}")
    def cover_file(name: str):
        path = art.path(name)
        return FileResponse(path, media_type="image/webp") if path else fail("Esa portada no está", 404)

    @app.post("/api/portadas", status_code=201)
    def own_cover(foto: UploadFile, series_id: int = Form(), number: int = Form(ge=0, le=core.MAX_NUMBER)):
        with data.open() as db:
            need_series(db, series_id)
        art.keep(series_id, number, open_photo(foto))
        return {"ok": True}

    @app.delete("/api/series/{series_id}/tomos/{number}/portada")
    def drop_own_cover(series_id: int, number: int):
        with data.open() as db:
            need_series(db, series_id)
            if not db.execute("DELETE FROM covers WHERE series_id=? AND number=? AND own=1", (series_id, number)).rowcount:
                fail("Ese tomo no tiene foto tuya", 404)
        return {"ok": True}

    def titled(db, series_id: int) -> dict:
        row = dict(need_series(db, series_id))
        return {**row, "alt": json.loads(row["alt"])}

    @app.get("/api/series/{series_id}/portadas")
    def cover_options(series_id: int):
        with data.open() as db:
            series = titled(db, series_id)
        if not art.source:
            fail("La búsqueda de portadas está apagada", 409)
        try:
            return art.options(series)
        except cv.SourceError:
            fail("MangaDex no contesta. Prueba en un rato", 503)

    @app.put("/api/series/{series_id}/portadas")
    def pick_covers(series_id: int, body: CoverSourceIn):
        with data.open() as db:
            db.execute("BEGIN IMMEDIATE")
            art.pick(db, titled(db, series_id), body.id, body.original, body.lang)
        return {"ok": True}

    # --- deseos ---------------------------------------------------------------------------------------------------
    @app.post("/api/deseos", status_code=201)
    def create_wish(body: WishIn):
        with data.open() as db:
            if body.series_id is not None:
                need_series(db, body.series_id)
                if body.number is not None and db.execute(
                        "SELECT 1 FROM wishes WHERE series_id=? AND number=? AND deleted_at IS NULL", (body.series_id, body.number)).fetchone():
                    fail("Ya lo tenías en deseos", 409)
            f = body.model_dump()
            return {"id": db.execute(
                "INSERT INTO wishes (title, series_id, number, target_price, seen_price, seen_where, created_at) VALUES "
                "(:title,:series_id,:number,:target_price,:seen_price,:seen_where,:at)", {**f, "at": st.now()}).lastrowid}

    @app.put("/api/deseos/{wish_id}")
    def edit_wish(wish_id: int, body: WishIn):
        with data.open() as db:
            changed = db.execute(
                "UPDATE wishes SET title=:title, target_price=:target_price, seen_price=:seen_price, seen_where=:seen_where "
                "WHERE id=:id AND deleted_at IS NULL", {**body.model_dump(), "id": wish_id}).rowcount
        return {"ok": True} if changed else fail("Ese deseo no está", 404)

    @app.delete("/api/deseos/{wish_id}")
    def delete_wish(wish_id: int):
        with data.open() as db:
            db.execute("UPDATE wishes SET deleted_at=? WHERE id=? AND deleted_at IS NULL", (st.now(), wish_id))
        return {"ok": True}

    @app.post("/api/deseos/{wish_id}/recuperar")
    def restore_wish(wish_id: int):
        with data.open() as db:
            db.execute("UPDATE wishes SET deleted_at=NULL WHERE id=?", (wish_id,))
        return {"ok": True}

    # --- fotos ----------------------------------------------------------------------------------------------------
    def photo_path(photo_id: str) -> Path:
        if not re.fullmatch(r"[0-9a-f]{16}", photo_id):
            fail("Esa foto no está", 404)
        directory(data.folder)
        directory(data.photos)
        path = data.photos / f"{photo_id}.jpg"
        regular(path)
        return path

    def get_photo(db, photo_id: str) -> dict:
        photo_path(photo_id)
        row = db.execute("SELECT * FROM photos WHERE id=?", (photo_id,)).fetchone()
        return {**dict(row), "result": json.loads(row["result"])} if row else fail("Esa foto no está", 404)

    def open_photo(foto: UploadFile) -> Image.Image:
        mime = (foto.content_type or "").split(";")[0].strip().lower()
        if mime not in {"image/jpeg", "image/png", "image/webp", "application/octet-stream", ""}:
            fail("Tipo de foto no admitido", 415)
        raw = foto.file.read(MAX_PHOTO + 1)
        if len(raw) > MAX_PHOTO:
            fail("La foto pesa demasiado (máximo 25 MB)", 413)
        try:
            # Solo estos tres: Pillow sabe abrir docenas de formatos raros, y cada uno es una puerta más
            image = Image.open(io.BytesIO(raw), formats=("JPEG", "PNG", "WEBP"))
            # Muchos móviles guardan JPEG con una segunda imagen dentro (MPO). Vale la primera, que es la foto.
            kind = "JPEG" if image.format == "MPO" else image.format
            if mime.startswith("image/") and mime != Image.MIME[kind]:
                fail("El tipo indicado no coincide con la foto", 415)
            if image.format != "MPO" and getattr(image, "is_animated", False):
                fail("Elige una foto fija")
            fits = image.width * image.height <= MAX_PIXELS  # se mira antes de descomprimir
            image = ImageOps.exif_transpose(image).convert("RGB") if fits else None
        except HTTPException:
            raise
        except Exception:  # un archivo roto a propósito puede hacer saltar casi cualquier cosa
            fail("Eso no parece una foto que pueda abrir (JPG, PNG o WebP)")
        if not fits:
            fail("La foto es enorme (máximo 110 megapíxeles)", 413)
        image.info.clear()  # Pillow volvería a escribir el comentario del original; aquí solo se guardan píxeles
        return image

    @app.post("/api/fotos", status_code=201)
    def upload_photo(foto: UploadFile):
        image = open_photo(foto)
        reading = eyes.read(image)
        with data.open() as db:
            library = [{**s, "owned": [v["number"] for v in s["volumes"] if v["owned"]],
                        "isbns": {v["isbn"]: v["number"] for v in s["volumes"] if v["isbn"]}} for s in st.collection(db) if not s["demo"]]
            result = build_proposals(reading, library, CATALOG)
            photo_id = secrets.token_hex(8)
            image.thumbnail((2000, 2000))
            path = photo_path(photo_id)
            try:
                with os.fdopen(os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), "wb") as saved:
                    image.save(saved, "JPEG", quality=85)
                db.execute("INSERT INTO photos VALUES (?,?,?,?)", (photo_id, st.now(), eyes.name, json.dumps(result, ensure_ascii=False)))
                db.commit()
            except Exception:  # sin fila no se podría ver ni borrar desde la app
                path.unlink(missing_ok=True)
                raise
            return get_photo(db, photo_id)

    @app.get("/api/fotos/{photo_id}")
    def read_photo(photo_id: str):
        with data.open() as db:
            return get_photo(db, photo_id)

    @app.get("/api/fotos/{photo_id}/imagen")
    def photo_file(photo_id: str):
        with data.open() as db:
            get_photo(db, photo_id)
        path = photo_path(photo_id)
        return FileResponse(path, media_type="image/jpeg") if path.exists() else fail("Esa foto no está", 404)

    @app.delete("/api/fotos/{photo_id}")
    def discard_photo(photo_id: str):
        path = photo_path(photo_id)
        with data.open() as db:
            get_photo(db, photo_id)
            db.execute("DELETE FROM photos WHERE id=?", (photo_id,))
        path.unlink(missing_ok=True)
        return {"ok": True}

    def insert_items(db, body):
        added = 0
        for item in body.items:
            numbers, isbn = parse(item.numbers), clean_isbn(item.isbn)
            if isbn and len(numbers) != 1:
                fail("Un código de barras es de un solo tomo")
            if item.series_id is not None:
                sid = need_series(db, item.series_id)["id"]
            elif item.title:
                existing = real_twin(db, item.title)
                known = next((c for c in CATALOG if squash(c["title"]) == squash(item.title)), None)
                sid = existing["id"] if existing else st.add_series(
                    db, item.title, author=item.author or (known["author"] if known else ""), location=item.location,
                    alt=known["alt"] if known else (), publisher=item.publisher)
                if not existing and item.cover and item.cover.id:
                    art.pick(db, titled(db, sid), item.cover.id, item.cover.original, item.cover.lang)
            else:
                fail("Hay una serie sin título")
            before = {r["number"] for r in db.execute("SELECT number FROM volumes WHERE series_id=? AND owned=1", (sid,))}
            st.set_owned(db, sid, numbers, True, date.today().isoformat())
            added += len(set(numbers) - before)
            if isbn:
                link_isbn(db, sid, numbers[0], isbn)
        return added

    def digest(value):
        return hashlib.sha256(json.dumps(value, sort_keys=True).encode()).hexdigest()

    def collection_id(db):
        return digest([st.collection(db), st.wishes(db)])

    def checkpoint(reason):
        try:
            return copies.safety(reason).name
        except (BackupError, sqlite3.Error, OSError):
            fail("No se pudo guardar la copia previa. No se ha aplicado nada", 503)

    @app.post("/api/inicio")
    def first_load(body: FirstLoad):
        with data.open() as db:
            db.execute("BEGIN IMMEDIATE")
            if st.collection(db) or st.wishes(db):
                fail("La guía solo funciona con la colección vacía. No se ha cambiado nada", 409)
            today = date.today()
            review = digest([body.model_dump(exclude={"review"}), today.isoformat()])
            if body.review:
                if review != body.review:
                    fail("La revisión ha cambiado. Vuelve a revisar los huecos", 409)
                previous = checkpoint("antes-de-inicio")
            if body.backup is not None and not body.photo_id and not body.items:
                try:
                    backup = transfer.read(body.backup)
                    if any(s.demo for s in backup.series) or any(w.demo for w in backup.wishes):
                        fail("El archivo incluye datos de ejemplo. Revísalo antes de empezar")
                    transfer.load(db, backup)
                except transfer.TransferError as error:
                    fail(str(error))
            elif body.photo_id and body.items and body.backup is None:
                get_photo(db, body.photo_id)
                insert_items(db, body)
            else:
                fail("Elige una foto o un JSON de MangaDõ")
            rows = []
            for series in st.collection(db):
                summary = core.summarize(series, today)
                rows.append({"title": series["title"], "owned": core.format_numbers(summary["owned"]),
                             "missing": core.format_numbers(summary["missing"]),
                             "digital": core.format_numbers(series.get("kavita", {}).get("numbers", []))})
            if not rows:
                fail("No hay series para revisar")
            if not body.review:
                db.rollback()
                return {"rows": rows, "review": review, "wishes": len(backup.wishes) if body.backup else 0}
            db.execute("INSERT OR REPLACE INTO meta VALUES ('first_load', ?)",
                       (json.dumps({"before": previous, "digest": collection_id(db), "photo": body.photo_id}),))
        copies.attempt()
        return {"before": previous, "error": copies.error}

    @app.post("/api/inicio/deshacer")
    def undo_first_load():
        with data.open() as db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("SELECT value FROM meta WHERE key='first_load'").fetchone()
            if not row or json.loads(row[0])["digest"] != collection_id(db):
                fail("La colección ha cambiado. No se ha deshecho nada", 409)
            saved = checkpoint("antes-de-deshacer-inicio")
            for table in ("series", "wishes"):
                db.execute(f"UPDATE {table} SET deleted_at=? WHERE deleted_at IS NULL", (st.now(),))
            db.execute("DELETE FROM meta WHERE key='first_load'")
        copies.attempt()
        return {"saved": saved}

    @app.post("/api/copias")
    def backup_now():
        copies.attempt()
        if copies.error:
            fail("No se ha podido crear la copia local. Vuelve a intentarlo", 503)
        return copies.status()

    @app.post("/api/fotos/{photo_id}/confirmar")
    def confirm_photo(photo_id: str, body: ConfirmIn):
        """Lo único que mete en la colección lo de una foto. Guarda lo que tú has dejado escrito, no lo que propuso."""
        path = photo_path(photo_id)
        with data.open() as db:
            get_photo(db, photo_id)
            added = insert_items(db, body)
            db.execute("DELETE FROM photos WHERE id=?", (photo_id,))
        path.unlink(missing_ok=True)
        return {"added": added}

    # --- ejemplo --------------------------------------------------------------------------------------------------
    @app.post("/api/ejemplo", status_code=201)
    def load_demo():
        with data.open() as db:
            if st.collection(db):
                fail("El ejemplo solo se carga con la colección vacía", 409)
            st.seed_demo(db, date.today())
        return {"ok": True}

    @app.delete("/api/ejemplo")
    def clear_demo():
        """Quita solo lo marcado como ejemplo. Lo tuyo no se toca."""
        with data.open() as db:
            st.clear_demo(db)
        return {"ok": True}

    app.mount("/", StaticFiles(directory=ROOT / "web", html=True))
    return app


def data_folder() -> Path:
    return Path(os.environ.get("MANGADO_DATA") or ROOT / "data").expanduser().absolute()


def from_env() -> FastAPI:
    keep = os.environ.get("MANGADO_COPIAS") or str(KEEP)
    if not keep.isdigit() or int(keep) < 1:
        raise SystemExit(f"MANGADO_COPIAS={keep}: pon cuántos días de copias guardar, 1 o más")
    hosts = re.split(r"[,\s]+", os.environ.get("MANGADO_ALLOWED_HOSTS", "").strip())
    return create_app(data_folder(), recognizers.load(os.environ.get("MANGADO_RECOGNIZER") or "local"),
                      demo=os.environ.get("MANGADO_DEMO", "1") != "0", keep=int(keep), hosts=[h for h in hosts if h],
                      covers=cv.load(os.environ.get("MANGADO_PORTADAS") or "1"),
                      books=codes.load(os.environ.get("MANGADO_LIBROS") or "1"))
