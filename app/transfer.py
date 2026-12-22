"""Sacar la colección a un archivo y volver a meterla. Entra entera en una colección vacía, o no entra nada."""
from __future__ import annotations

import json
import re
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator

from . import core, store as st
from .match import squash
from .kavita import Digital

VERSION = 2  # Los lectores antiguos deben rechazar el archivo en vez de perder las lecturas.


class TransferError(Exception):
    """Con un mensaje que se puede enseñar tal cual."""


class Item(BaseModel):
    model_config = ConfigDict(extra="ignore", str_strip_whitespace=True)


class Look(Item):
    color: int | None = Field(None, ge=0, le=99)
    motif: str | None = Field(None, max_length=20, pattern=r"^[a-z]*$")
    font: int | None = Field(None, ge=0, le=99)


class Volume(Item):
    number: int = Field(ge=0, le=core.MAX_NUMBER)
    owned: bool = False
    isbn: str | None = None
    price: float | None = Field(None, ge=0, le=100000)
    acquired_on: date | None = None
    release_date: date | None = None
    dismissed: bool = False
    borrower: str | None = Field(None, min_length=1, max_length=100)
    lent_on: date | None = None
    progress: Literal["sin_leer", "leyendo", "leido"] = "sin_leer"
    finished_on: date | None = None

    @field_validator("isbn")
    @classmethod
    def isbn_ok(cls, value):
        digits = re.sub(r"[\s-]", "", value or "")
        if digits and not core.valid_isbn(digits):
            raise ValueError("isbn")
        return digits or None


class Series(Item):
    kavita: Digital | None = None
    id: int
    title: str = Field(min_length=1, max_length=200)
    alt: list[str] = Field([], max_length=50)
    author: str = Field("", max_length=200)
    publisher: str = Field("", max_length=100)
    location: str = Field("", max_length=100)
    published: int | None = Field(None, ge=0, le=core.MAX_NUMBER)
    status: Literal["abierta", "completa", "pausada"] = "abierta"
    follow: bool = True
    look: Look = Look()
    demo: bool = False
    created_at: datetime | None = None
    volumes: list[Volume] = Field([], max_length=core.MAX_NUMBER + 1)


class Wish(Item):
    id: int = 0
    title: str = Field(min_length=1, max_length=200)
    series_id: int | None = None
    number: int | None = Field(None, ge=0, le=core.MAX_NUMBER)
    target_price: float | None = Field(None, ge=0, le=100000)
    seen_price: float | None = Field(None, ge=0, le=100000)
    seen_where: str = Field("", max_length=100)
    demo: bool = False
    created_at: datetime | None = None


class Backup(Item):
    app: Literal["mangado"] = "mangado"
    version: int = Field(1, ge=1, le=VERSION, strict=True)  # los archivos de antes de numerarlos son como la 1
    series: list[Series] = Field(max_length=5000)
    wishes: list[Wish] = Field(max_length=5000)


def dump(db) -> dict:
    series, wishes = st.collection(db), st.wishes(db)
    ids = {s["id"] for s in series}
    for w in wishes:  # un deseo de una serie borrada sigue siendo un deseo, pero ya no apunta a nada
        if w["series_id"] not in ids:
            w["series_id"] = None
    return {"app": "mangado", "version": VERSION, "exported_at": st.now(), "series": series, "wishes": wishes}


def read(payload) -> Backup:
    if not isinstance(payload, dict) or not isinstance(payload.get("series"), list) or not isinstance(payload.get("wishes"), list):
        raise TransferError("Ese archivo no es de MangaDõ")
    if isinstance(payload.get("version"), int) and payload["version"] > VERSION:
        raise TransferError("Ese archivo es de una versión más nueva de MangaDõ")
    try:
        backup = Backup.model_validate(payload)
    except ValidationError as error:
        where = error.errors(include_input=False, include_url=False, include_context=False)[0]["loc"]
        # Las posiciones, contando desde 1: «series 3, volumes 12, price»
        text = "".join(f" {p + 1}" if isinstance(p, int) else f", {p}" for p in where)[2:]
        raise TransferError(f"No se ha importado nada. Hay un dato que no cuadra en: {text}") from error
    ids, titles, codes = set(), set(), set()
    sources = set()
    for s in backup.series:
        if s.kavita:
            if s.kavita.id in sources or s.kavita.numbers != sorted(set(s.kavita.numbers)):
                raise TransferError("Serie o tomo de Kavita repetido")
            sources.add(s.kavita.id)
        key = squash(s.title) or s.title.lower()
        for v in s.volumes:
            if v.finished_on and (v.progress != "leido" or v.finished_on > date.today()):
                raise TransferError(f"Fecha de lectura incorrecta en «{s.title}», tomo {v.number}")
            if bool(v.borrower) != bool(v.lent_on) or (v.lent_on and (not v.owned or v.lent_on > date.today())):
                raise TransferError(f"Préstamo incorrecto en «{s.title}», tomo {v.number}")
        numbers = {v.number for v in s.volumes}
        isbns = [v.isbn for v in s.volumes if v.isbn]
        if s.id in ids or key in titles:
            raise TransferError(f"No se ha importado nada. «{s.title}» está repetida en el archivo")
        if len(numbers) != len(s.volumes):
            raise TransferError(f"No se ha importado nada. «{s.title}» tiene un tomo repetido")
        if len(set(isbns)) != len(isbns) or codes & set(isbns):
            raise TransferError(f"No se ha importado nada. Un ISBN de «{s.title}» está en dos tomos")
        ids.add(s.id)
        titles.add(key)
        codes.update(isbns)
    if any(w.series_id is not None and w.series_id not in ids for w in backup.wishes):
        raise TransferError("Hay un deseo que apunta a una serie ausente")
    return backup


def _when(value: datetime | None) -> str:
    return value.isoformat(timespec="seconds") if value else st.now()


def is_empty(db) -> bool:
    """Sin nada tuyo. El ejemplo no cuenta."""
    return not db.execute("SELECT 1 FROM series WHERE demo=0 AND deleted_at IS NULL UNION ALL "
                          "SELECT 1 FROM wishes WHERE demo=0 AND deleted_at IS NULL").fetchone()


def load(db, backup: Backup) -> dict:
    """Los números internos (id) se dan nuevos; los deseos se vuelven a enganchar a su serie."""
    if not is_empty(db):
        raise TransferError("Solo se importa con la colección vacía, para no mezclar ni pisar lo que ya tienes")
    st.clear_demo(db)
    # Libera solo los ISBN reutilizados, conservando el resto para deshacer borrados.
    db.executemany("UPDATE volumes SET isbn=NULL WHERE isbn=? AND series_id IN "
                   "(SELECT id FROM series WHERE deleted_at IS NOT NULL)",
                   ((v.isbn,) for s in backup.series for v in s.volumes if v.isbn))
    ids = {}
    for s in sorted(backup.series, key=lambda s: s.id):
        ids[s.id] = db.execute(
            "INSERT INTO series (title, alt, author, publisher, status, published, follow, location, look, demo, created_at) "
            "VALUES (?,?,?,?,?,?,?,?,?,?,?)",
            (s.title, json.dumps(s.alt, ensure_ascii=False), s.author, s.publisher, s.status, s.published, int(s.follow), s.location,
             json.dumps(s.look.model_dump(exclude_none=True)), int(s.demo), _when(s.created_at))).lastrowid
        db.executemany(
            "INSERT INTO volumes (series_id, number, owned, isbn, price, acquired_on, release_date, dismissed) VALUES (?,?,?,?,?,?,?,?)",
            [(ids[s.id], v.number, int(v.owned), v.isbn, v.price, v.acquired_on and v.acquired_on.isoformat(),
              v.release_date and v.release_date.isoformat(), int(v.dismissed)) for v in s.volumes])
        if s.kavita:
            db.execute("INSERT INTO kavita VALUES (?,?,?)", (ids[s.id], s.kavita.id, json.dumps(s.kavita.numbers)))
        db.executemany("INSERT INTO reading VALUES (?,?,?,?)",
                       [(ids[s.id], v.number, v.progress, v.finished_on and v.finished_on.isoformat())
                        for v in s.volumes if v.progress != "sin_leer"])
        db.executemany("INSERT INTO loans VALUES (?,?,?,?)",
                       [(ids[s.id], v.number, v.borrower, v.lent_on.isoformat()) for v in s.volumes if v.lent_on])
    for w in sorted(backup.wishes, key=lambda w: w.id):
        db.execute(
            "INSERT INTO wishes (title, series_id, number, target_price, seen_price, seen_where, demo, created_at) VALUES (?,?,?,?,?,?,?,?)",
            (w.title, ids.get(w.series_id), w.number, w.target_price, w.seen_price, w.seen_where, int(w.demo), _when(w.created_at)))
    return {"series": len(backup.series), "volumes": sum(v.owned for s in backup.series for v in s.volumes), "wishes": len(backup.wishes)}
