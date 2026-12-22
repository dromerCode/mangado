"""La API y los estáticos. Todo lo que se decide está en core.py y match.py; aquí solo se conecta."""
from __future__ import annotations

import io
import json
import os
import re
import secrets
from datetime import date
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from PIL import Image, ImageOps, UnidentifiedImageError
from pydantic import BaseModel, ConfigDict, Field

from . import core, recognizers, store as st
from .match import build_proposals, squash

ROOT = Path(__file__).resolve().parent.parent
MAX_PHOTO = 25 * 1024 * 1024
Image.MAX_IMAGE_PIXELS = 80_000_000
CATALOG = [{"title": t, "alt": a, "author": w} for t, a, w in json.loads((ROOT / "app/catalog.json").read_text("utf-8"))]


class Body(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Look(Body):
    color: int | None = Field(None, ge=0, le=99)
    motif: str | None = Field(None, max_length=20, pattern=r"^[a-z]*$")
    font: int | None = Field(None, ge=0, le=99)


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


class ConfirmIn(Body):
    items: list[ConfirmItem] = Field(min_length=1, max_length=200)


def create_app(folder: Path, recognizer=None, demo: bool = True) -> FastAPI:
    app = FastAPI(title="MangaDõ", docs_url=None, redoc_url=None, openapi_url=None)
    data = st.Store(folder)
    eyes = recognizer or recognizers.ManualRecognizer()

    with data.open() as db:  # el ejemplo entra una sola vez, en la primera arrancada
        if not db.execute("SELECT 1 FROM meta WHERE key='started'").fetchone():
            db.execute("INSERT INTO meta VALUES ('started', ?)", (st.now(),))
            if demo:
                st.seed_demo(db, date.today())

    @app.middleware("http")
    async def guard(request: Request, call_next):
        # Sin cuentas: al menos que otra web abierta en el navegador no pueda escribir aquí.
        if request.method not in ("GET", "HEAD") and request.headers.get("sec-fetch-site", "same-origin") not in ("same-origin", "none"):
            return JSONResponse({"detail": "Petición de otra web"}, 403)
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'")
        if not request.url.path.startswith("/fonts/"):
            response.headers["Cache-Control"] = "no-cache"
        return response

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
        items = st.collection(db)
        for s in items:
            s["summary"] = core.summarize(s, today)
        return {
            "today": today.isoformat(), "series": items, "wishes": st.wishes(db), "notices": core.notices(items, today),
            "stats": core.stats(items, today), "recognizer": {"name": eyes.name, "reads": eyes.reads},
            "photos": [dict(r) for r in db.execute("SELECT id, created_at FROM photos ORDER BY created_at DESC")],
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
            payload = {"exported_at": st.now(), "series": st.collection(db), "wishes": st.wishes(db)}
        return Response(json.dumps(payload, ensure_ascii=False, indent=1), media_type="application/json",
                        headers={"Content-Disposition": f'attachment; filename="mangado-{date.today()}.json"'})

    # --- series y tomos -------------------------------------------------------------------------------------------
    @app.post("/api/series", status_code=201)
    def create_series(body: SeriesIn):
        numbers = parse(body.numbers) if body.numbers else []
        with data.open() as db:
            existing = real_twin(db, body.title)
            if existing:
                fail(f"Ya tienes «{existing['title']}». Añade los tomos desde su ficha", 409)
            fields = body.model_dump(exclude={"numbers", "look"})
            known = next((c for c in CATALOG if squash(c["title"]) == squash(body.title)), None)
            if known:
                fields["alt"] = known["alt"]
                fields["author"] = fields["author"] or known["author"]
            sid = st.add_series(db, look=body.look.model_dump(exclude_none=True), **fields)
            st.set_owned(db, sid, numbers, True, date.today().isoformat())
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
            db.execute("UPDATE series SET deleted_at=? WHERE id=?", (st.now(), series_id))
        return {"ok": True}

    @app.post("/api/series/{series_id}/recuperar")
    def restore_series(series_id: int):
        with data.open() as db:
            row = db.execute("SELECT title FROM series WHERE id=? AND deleted_at IS NOT NULL", (series_id,)).fetchone()
            if not row:
                fail("No hay nada que recuperar", 404)
            if twin(db, row["title"]):
                fail(f"Ya vuelve a haber una serie «{row['title']}»", 409)
            db.execute("UPDATE series SET deleted_at=NULL WHERE id=?", (series_id,))
        return {"ok": True}

    @app.put("/api/series/{series_id}/tomos")
    def mark_volumes(series_id: int, body: NumbersIn):
        numbers = parse(body.numbers)
        with data.open() as db:
            need_series(db, series_id)
            st.set_owned(db, series_id, numbers, body.owned, date.today().isoformat())
        return {"numbers": numbers}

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
        return data.photos / f"{photo_id}.jpg"

    def get_photo(db, photo_id: str) -> dict:
        row = db.execute("SELECT * FROM photos WHERE id=?", (photo_id,)).fetchone()
        return {**dict(row), "result": json.loads(row["result"])} if row else fail("Esa foto no está", 404)

    @app.post("/api/fotos", status_code=201)
    def upload_photo(foto: UploadFile):
        raw = foto.file.read(MAX_PHOTO + 1)
        if len(raw) > MAX_PHOTO:
            fail("La foto pesa demasiado (máximo 25 MB)", 413)
        try:
            image = ImageOps.exif_transpose(Image.open(io.BytesIO(raw))).convert("RGB")
        except (UnidentifiedImageError, OSError, Image.DecompressionBombError, ValueError):
            fail("Eso no parece una foto que pueda abrir (JPG, PNG o WebP)")
        reading = eyes.read(image)
        with data.open() as db:
            library = [{**s, "owned": [v["number"] for v in s["volumes"] if v["owned"]],
                        "isbns": {v["isbn"]: v["number"] for v in s["volumes"] if v["isbn"]}} for s in st.collection(db) if not s["demo"]]
            result = build_proposals(reading, library, CATALOG)
            photo_id = secrets.token_hex(8)
            image.thumbnail((2000, 2000))
            image.save(photo_path(photo_id), "JPEG", quality=85)  # recodificada: sin GPS ni demás EXIF
            db.execute("INSERT INTO photos VALUES (?,?,?,?)", (photo_id, st.now(), eyes.name, json.dumps(result, ensure_ascii=False)))
            return get_photo(db, photo_id)

    @app.get("/api/fotos/{photo_id}")
    def read_photo(photo_id: str):
        with data.open() as db:
            return get_photo(db, photo_id)

    @app.get("/api/fotos/{photo_id}/imagen")
    def photo_file(photo_id: str):
        path = photo_path(photo_id)
        return FileResponse(path, media_type="image/jpeg") if path.exists() else fail("Esa foto no está", 404)

    @app.delete("/api/fotos/{photo_id}")
    def discard_photo(photo_id: str):
        path = photo_path(photo_id)
        with data.open() as db:
            db.execute("DELETE FROM photos WHERE id=?", (photo_id,))
        path.unlink(missing_ok=True)
        return {"ok": True}

    @app.post("/api/fotos/{photo_id}/confirmar")
    def confirm_photo(photo_id: str, body: ConfirmIn):
        """Lo único que mete en la colección lo de una foto. Guarda lo que tú has dejado escrito, no lo que propuso."""
        path = photo_path(photo_id)
        added = 0
        with data.open() as db:
            get_photo(db, photo_id)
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
                        alt=known["alt"] if known else ())
                else:
                    fail("Hay una serie sin título")
                before = {r["number"] for r in db.execute("SELECT number FROM volumes WHERE series_id=? AND owned=1", (sid,))}
                st.set_owned(db, sid, numbers, True, date.today().isoformat())
                added += len(set(numbers) - before)
                if isbn:
                    link_isbn(db, sid, numbers[0], isbn)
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
            at = st.now()
            db.execute("UPDATE series SET deleted_at=? WHERE demo=1 AND deleted_at IS NULL", (at,))
            db.execute("UPDATE wishes SET deleted_at=? WHERE demo=1 AND deleted_at IS NULL", (at,))
        return {"ok": True}

    app.mount("/", StaticFiles(directory=ROOT / "web", html=True))
    return app


def from_env() -> FastAPI:
    return create_app(Path(os.environ.get("MANGADO_DATA", ROOT / "data")),
                      recognizers.load(os.environ.get("MANGADO_RECOGNIZER", "local")),
                      demo=os.environ.get("MANGADO_DEMO", "1") != "0")
