"""La API y los estáticos. Todo lo que se decide está en core.py; aquí solo se conecta."""
from __future__ import annotations

import io
import json
import os
import re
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

from . import codes, core, covers as cv, store as st, transfer
from .backups import KEEP, BackupError, Backups
from .guard import Guard
from .core import squash

ROOT = Path(__file__).resolve().parent.parent
MAX_PHOTO = 25 * 1024 * 1024
MAX_PIXELS = 110_000_000  # un móvil de 108 Mpx; más es una bomba de memoria
MAX_WHOLE = cv.MAX_PIXELS  # lo que no es JPEG hay que abrirlo entero, y una de 108 Mpx tira el contenedor
MAX_PROGRESSIVE = 50_000_000  # un JPEG progresivo reserva la imagen entera aunque se abra reducido
MAX_IMPORT = 20 * 1024 * 1024
CATALOG = [{"title": t, "alt": a, "author": w} for t, a, w in json.loads((ROOT / "app/catalog.json").read_text("utf-8"))]


class Body(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


State = Literal["tengo", "quiero", "nada"]


class CoverSourceIn(Body):
    id: str | None = Field(None, pattern=f"^{cv.UUID.pattern}$")
    original: str = Field("", max_length=300)
    lang: str = Field("ja", max_length=10, pattern=r"^[a-z-]+$")


class SeriesPatch(Body):
    title: str | None = Field(None, min_length=1, max_length=200)
    author: str | None = Field(None, max_length=200)
    published: int | None = Field(None, ge=0, le=core.MAX_NUMBER)  # 0: ya no lo digo yo


class VolumePatch(Body):
    state: State


class NoteItem(Body):
    series_id: int | None = None
    title: str = Field("", max_length=200)
    author: str = Field("", max_length=200)
    numbers: str = Field(min_length=1, max_length=400)
    isbn: str | None = Field(None, max_length=20)
    cover: CoverSourceIn | None = None


class NoteIn(Body):
    state: State = "tengo"
    items: list[NoteItem] = Field(min_length=1, max_length=200)


def create_app(folder: Path, keep: int = KEEP, hosts=(), covers=None, books=None) -> FastAPI:
    if folder.resolve().is_relative_to((ROOT / "web").resolve()):
        raise ValueError("La carpeta de datos no puede estar bajo la interfaz pública")
    data = st.Store(folder)
    copies = Backups(folder, keep)
    art = cv.Covers(data, covers)
    one_photo = threading.Lock()  # de una en una: varias grandes a la vez se comerían la memoria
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
        return next((r for r in db.execute("SELECT id, title FROM series WHERE deleted_at IS NULL")
                     if (squash(r["title"]) or r["title"].lower()) == key), None)

    def snapshot(db) -> dict:
        items = st.collection(db)
        for s in items:
            s["summary"], s["total"] = core.summarize(s), core.total(s)
        art.attach(db, items)
        return {"covers_busy": art.busy, "series": items, "backup": copies.status()}

    @app.get("/api/estado")
    def state():
        with data.open() as db:
            return snapshot(db)

    @app.get("/api/catalogo")
    def catalog():
        return CATALOG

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

    # --- series y tomos -------------------------------------------------------------------------------------------
    @app.post("/api/apuntar", status_code=201)
    def note(body: NoteIn):
        """Apuntar tomos, escaneados o escritos: los que tienes o los que quieres. O entran todos o ninguno."""
        added, touched = 0, []
        with data.open() as db:
            db.execute("BEGIN IMMEDIATE")
            for item in body.items:
                numbers, isbn = parse(item.numbers), clean_isbn(item.isbn)
                if isbn and len(numbers) != 1:
                    fail("Un código de barras es de un solo tomo")
                if item.series_id is not None:
                    sid = need_series(db, item.series_id)["id"]
                elif not item.title:
                    fail("Hay una serie sin título")
                elif same := twin(db, item.title):
                    sid = same["id"]
                else:
                    known = next((c for c in CATALOG if squash(c["title"]) == squash(item.title)), {"alt": (), "author": ""})
                    sid = st.add_series(db, item.title, author=item.author or known["author"], alt=known["alt"])
                    if item.cover and item.cover.id:  # la ha elegido al buscarla: no hay que adivinarla
                        art.pick(db, titled(db, sid), item.cover.id, item.cover.original, item.cover.lang)
                kept = {"tengo": "owned=1", "quiero": "(owned=1 OR wanted=1)"}.get(body.state, "0")  # querer uno que ya tienes no te lo quita
                have = {r["number"] for r in db.execute(f"SELECT number FROM volumes WHERE series_id=? AND {kept}", (sid,))}
                fresh = [n for n in numbers if n not in have]
                st.mark(db, sid, fresh, body.state)
                added += len(fresh)
                touched.append(sid)
                if isbn:  # si estaba en otro tomo, vale lo último que has dicho
                    db.execute("UPDATE volumes SET isbn=NULL WHERE isbn=?", (isbn,))
                    db.execute("UPDATE volumes SET isbn=? WHERE series_id=? AND number=?", (isbn, sid, numbers[0]))
        return {"added": added, "series": touched}

    @app.patch("/api/series/{series_id}")
    def edit_series(series_id: int, body: SeriesPatch):
        fields = body.model_dump(exclude_unset=True, exclude_none=True)
        with data.open() as db:
            need_series(db, series_id)
            if "title" in fields:
                other = twin(db, fields["title"])
                if other and other["id"] != series_id:
                    fail(f"Ya tienes otra serie llamada «{other['title']}»", 409)
            for key, value in fields.items():  # las claves salen del modelo, no de la petición
                db.execute(f"UPDATE series SET {key}=? WHERE id=?", (None if key == "published" and not value else value, series_id))
        return {"ok": True}

    @app.delete("/api/series/{series_id}")
    def delete_series(series_id: int):
        with data.open() as db:
            need_series(db, series_id)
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
            db.execute("UPDATE series SET deleted_at=NULL WHERE id=?", (series_id,))
        return {"ok": True}

    @app.patch("/api/series/{series_id}/tomos/{number}")
    def edit_volume(series_id: int, number: int, body: VolumePatch):
        if not 0 <= number <= core.MAX_NUMBER:
            fail("Número de tomo imposible")
        with data.open() as db:
            need_series(db, series_id)
            st.mark(db, series_id, [number], body.state)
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
                "SELECT c.source_id, s.id FROM cover_sources c JOIN series s ON s.id = c.series_id WHERE s.deleted_at IS NULL")}
            for option in found:
                same = twin(db, option["title"])
                option["series_id"] = mine.get(option["id"]) or (same["id"] if same else None)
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
            row = db.execute("SELECT v.number, v.owned, s.id, s.title, s.author FROM volumes v JOIN series s ON s.id = v.series_id "
                             "WHERE v.isbn=? AND s.deleted_at IS NULL", (isbn,)).fetchone()
        blank = {"isbn": isbn, "series_id": None, "title": "", "number": None, "owned": False, "author": "", "publisher": "", "cover": None}
        if row:
            return {**blank, "series_id": row["id"], "title": row["title"], "number": row["number"], "owned": bool(row["owned"]),
                    "author": row["author"]}
        if isbn not in seen_codes and books:
            try:
                seen_codes[isbn] = books.find(isbn)
            except cv.SourceError:
                fail("Los catálogos de libros no contestan. Escríbelo tú o prueba en un rato", 503)
        found, cover = seen_codes.get(isbn), None
        if not found:
            return blank
        if art.source:
            try:
                cover = art.guess(found["title"], found["author"])
            except cv.SourceError:
                pass  # sin portada se apunta igual
        title = codes.tidy(found["title"], cover["title"]) if cover else found["title"]
        with data.open() as db:
            same = twin(db, title) or twin(db, found["title"])
            mine = db.execute("SELECT owned FROM volumes WHERE series_id=? AND number=?", (same["id"], found["number"])).fetchone() if same else None
        return {**blank, "series_id": same["id"] if same else None, "title": same["title"] if same else title, "number": found["number"],
                "owned": bool(mine and mine["owned"]),
                "author": found["author"] or (cover["author"] if cover else ""), "publisher": found["publisher"], "cover": cover}

    # --- portadas -------------------------------------------------------------------------------------------------
    @app.get("/api/portadas/{name}")
    def cover_file(name: str):
        path = art.path(name)
        return FileResponse(path, media_type="image/webp") if path else fail("Esa portada no está", 404)

    @app.post("/api/portadas", status_code=201)
    def own_cover(foto: UploadFile, series_id: int = Form(), number: int = Form(ge=0, le=core.MAX_NUMBER)):
        with data.open() as db:
            need_series(db, series_id)
        with one_photo:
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
    def cover_options(series_id: int, q: Annotated[str, Query(max_length=200)] = ""):
        with data.open() as db:
            series = titled(db, series_id)
        if not art.source:
            fail("La búsqueda de portadas está apagada", 409)
        try:
            return art.options(series, q.strip())
        except cv.SourceError:
            fail("MangaDex no contesta. Prueba en un rato", 503)

    @app.put("/api/series/{series_id}/portadas")
    def pick_covers(series_id: int, body: CoverSourceIn):
        with data.open() as db:
            db.execute("BEGIN IMMEDIATE")
            art.pick(db, titled(db, series_id), body.id, body.original, body.lang)
        return {"ok": True}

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
            most = MAX_WHOLE if image.mode == "CMYK" else MAX_PROGRESSIVE if image.info.get("progressive") else MAX_PIXELS
            fits = image.width * image.height <= most  # se mira antes de descomprimir
            image.draft("RGB", (max(cv.SIZE), max(cv.SIZE)))  # un JPEG grande se abre ya reducido; los demás formatos no saben
            fits = fits and image.width * image.height <= MAX_WHOLE  # lo que se va a descomprimir de verdad
            if fits:
                image = ImageOps.exif_transpose(image).convert("RGB")
        except HTTPException:
            raise
        except Exception:  # un archivo roto a propósito puede hacer saltar casi cualquier cosa
            fail("Eso no parece una foto que pueda abrir (JPG, PNG o WebP)")
        if not fits:
            fail("La foto es enorme. Prueba con una de menos de 20 megapíxeles", 413)
        image.info.clear()  # Pillow volvería a escribir el comentario del original; aquí solo se guardan píxeles
        return image

    @app.post("/api/copias")
    def backup_now():
        copies.attempt()
        if copies.error:
            fail("No se ha podido crear la copia local. Vuelve a intentarlo", 503)
        return copies.status()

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
                      books=codes.load(os.environ.get("MANGADO_LIBROS") or "1"))
