"""Tus series y tus tomos: apuntarlos, cambiarlos, borrarlos y deshacerlo."""
from __future__ import annotations

from fastapi import APIRouter
from pydantic import Field

from .. import core, store as st
from ..common import CATALOG, Body, CoverSourceIn, State, clean_isbn, fail, need_series, parse, titled, twin
from ..core import squash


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


# Qué tomos no hay que volver a apuntar. Querer uno que ya tienes no te lo quita.
NOTED = {"tengo": "SELECT number FROM volumes WHERE series_id=? AND owned=1",
         "quiero": "SELECT number FROM volumes WHERE series_id=? AND (owned=1 OR wanted=1)"}


def routes(data, art) -> APIRouter:
    api = APIRouter(prefix="/api")

    def series_of(db, item: NoteItem) -> int:
        """La serie a la que va: la que dice, la que se llama igual o una nueva."""
        if item.series_id is not None:
            return need_series(db, item.series_id)["id"]
        if not item.title:
            fail("Hay una serie sin título")
        if same := twin(db, item.title):
            return same["id"]
        known = next((c for c in CATALOG if squash(c["title"]) == squash(item.title)), {"alt": (), "author": ""})
        sid = st.add_series(db, item.title, author=item.author or known["author"], alt=known["alt"])
        if item.cover and item.cover.id:  # la ha elegido al buscarla: no hay que adivinarla
            art.pick(db, titled(db, sid), item.cover.id, item.cover.original, item.cover.lang)
        return sid

    @api.post("/apuntar", status_code=201)
    def note(body: NoteIn):
        """Apuntar tomos, escaneados o escritos: los que tienes o los que quieres. O entran todos o ninguno."""
        added, touched = 0, []
        with data.open() as db:
            db.execute("BEGIN IMMEDIATE")
            for item in body.items:
                numbers, isbn = parse(item.numbers), clean_isbn(item.isbn)
                if isbn and len(numbers) != 1:
                    fail("Un código de barras es de un solo tomo")
                sid = series_of(db, item)
                have = {r["number"] for r in db.execute(NOTED[body.state], (sid,))} if body.state in NOTED else set()
                fresh = [n for n in numbers if n not in have]
                st.mark(db, sid, fresh, body.state)
                added += len(fresh)
                touched.append(sid)
                if isbn:  # si estaba en otro tomo, vale lo último que has dicho
                    db.execute("UPDATE volumes SET isbn=NULL WHERE isbn=?", (isbn,))
                    db.execute("UPDATE volumes SET isbn=? WHERE series_id=? AND number=?", (isbn, sid, numbers[0]))
        return {"added": added, "series": touched}

    @api.patch("/series/{series_id}")
    def edit_series(series_id: int, body: SeriesPatch):
        fields = body.model_dump(exclude_unset=True, exclude_none=True)
        with data.open() as db:
            now = {**dict(need_series(db, series_id)), **fields}
            if "title" in fields:
                other = twin(db, fields["title"])
                if other and other["id"] != series_id:
                    fail(f"Ya tienes otra serie llamada «{other['title']}»", 409)
            db.execute("UPDATE series SET title=?, author=?, published=? WHERE id=?", (now["title"], now["author"], now["published"] or None, series_id))
        return {"ok": True}

    @api.delete("/series/{series_id}")
    def delete_series(series_id: int):
        with data.open() as db:
            need_series(db, series_id)
            db.execute("UPDATE series SET deleted_at=? WHERE id=?", (st.now(), series_id))
        return {"ok": True}

    @api.post("/series/{series_id}/recuperar")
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

    @api.patch("/series/{series_id}/tomos/{number}")
    def edit_volume(series_id: int, number: int, body: VolumePatch):
        if not 0 <= number <= core.MAX_NUMBER:
            fail("Número de tomo imposible")
        with data.open() as db:
            need_series(db, series_id)
            st.mark(db, series_id, [number], body.state)
        return {"ok": True}

    return api
