"""Sacar la colección a un archivo y volver a meterla. Entra entera en una colección vacía, o no entra nada."""
from __future__ import annotations

import re
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator

from . import core, store as st
from .core import squash

VERSION = 3  # la 3 es la versión simple: solo lo que tienes y lo que quieres


class TransferError(Exception):
    """Con un mensaje que se puede enseñar tal cual."""


class Item(BaseModel):
    model_config = ConfigDict(extra="ignore", str_strip_whitespace=True)


class Volume(Item):
    number: int = Field(ge=0, le=core.MAX_NUMBER)
    owned: bool = False
    wanted: bool = False
    dismissed: bool = False
    isbn: str | None = None

    @field_validator("isbn")
    @classmethod
    def isbn_ok(cls, value):
        digits = re.sub(r"[\s-]", "", value or "")
        if digits and not core.valid_isbn(digits):
            raise ValueError("isbn")
        return digits or None


class Series(Item):
    id: int
    title: str = Field(min_length=1, max_length=200)
    alt: list[str] = Field([], max_length=50)
    author: str = Field("", max_length=200)
    published: int | None = Field(None, ge=1, le=core.MAX_NUMBER)
    follow: bool = True
    created_at: datetime | None = None
    volumes: list[Volume] = Field([], max_length=core.MAX_NUMBER + 1)


class Backup(Item):
    app: Literal["mangado"]
    version: int = Field(strict=True)
    series: list[Series] = Field(max_length=5000)


def dump(db) -> dict:
    series = [{k: v for k, v in s.items() if k != "last"} for s in st.collection(db)]  # eso lo dice MangaDex, no es tuyo
    return {"app": "mangado", "version": VERSION, "exported_at": st.now(), "series": series}


def read(payload) -> Backup:
    if not isinstance(payload, dict) or payload.get("app") != "mangado" or not isinstance(payload.get("series"), list):
        raise TransferError("Ese archivo no es de MangaDõ")
    if payload.get("version") != VERSION or isinstance(payload["version"], bool):
        raise TransferError("Ese archivo es de otra versión de MangaDõ")
    try:
        backup = Backup.model_validate(payload)
    except ValidationError as error:
        where = error.errors(include_input=False, include_url=False, include_context=False)[0]["loc"]
        # Las posiciones, contando desde 1: «series 3, volumes 12, isbn»
        text = "".join(f" {p + 1}" if isinstance(p, int) else f", {p}" for p in where)[2:]
        raise TransferError(f"No se ha importado nada. Hay un dato que no cuadra en: {text}") from error
    ids, titles, codes = set(), set(), set()
    for s in backup.series:
        key = squash(s.title) or s.title.lower()
        isbns = [v.isbn for v in s.volumes if v.isbn]
        if s.id in ids or key in titles:
            raise TransferError(f"No se ha importado nada. «{s.title}» está repetida en el archivo")
        if len({v.number for v in s.volumes}) != len(s.volumes):
            raise TransferError(f"No se ha importado nada. «{s.title}» tiene un tomo repetido")
        if len(set(isbns)) != len(isbns) or codes & set(isbns):
            raise TransferError(f"No se ha importado nada. Un ISBN de «{s.title}» está en dos tomos")
        ids.add(s.id)
        titles.add(key)
        codes.update(isbns)
    return backup


def is_empty(db) -> bool:
    return not db.execute("SELECT 1 FROM series WHERE deleted_at IS NULL").fetchone()


def load(db, backup: Backup) -> dict:
    """Los números internos (id) se dan nuevos."""
    if not is_empty(db):
        raise TransferError("Solo se importa con la colección vacía, para no mezclar ni pisar lo que ya tienes")
    # Libera solo los ISBN reutilizados, conservando el resto para deshacer borrados.
    db.executemany("UPDATE volumes SET isbn=NULL WHERE isbn=?", ((v.isbn,) for s in backup.series for v in s.volumes if v.isbn))
    for s in sorted(backup.series, key=lambda s: s.id):
        sid = st.add_series(db, s.title, author=s.author, alt=s.alt, published=s.published, follow=s.follow, created_at=s.created_at and s.created_at.isoformat(timespec="seconds"))
        db.executemany("INSERT INTO volumes (series_id, number, owned, wanted, dismissed, isbn) VALUES (?,?,?,?,?,?)",
                       [(sid, v.number, int(v.owned), int(v.wanted), int(v.dismissed), v.isbn) for v in s.volumes])
    return {"series": len(backup.series), "volumes": sum(v.owned for s in backup.series for v in s.volumes)}
