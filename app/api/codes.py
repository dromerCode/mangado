"""Los códigos de barras: qué tomo es cada uno."""
from __future__ import annotations

from fastapi import APIRouter

from .. import codes, core, covers as cv
from ..common import fail, twin


def routes(data, art, books) -> APIRouter:
    api = APIRouter(prefix="/api")
    seen_codes: dict[str, dict | None] = {}  # lo que ya se ha preguntado fuera desde que arrancó

    @api.get("/codigo/{isbn}")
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

    return api
