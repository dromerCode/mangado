"""Lo que comparten las rutas: leer lo que llega, encontrar una serie y decir que no."""
from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Literal, NoReturn

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field

from . import core, covers as cv
from .core import squash

ROOT = Path(__file__).resolve().parent.parent
CATALOG = [{"title": t, "alt": a, "author": w} for t, a, w in json.loads((ROOT / "app/catalog.json").read_text("utf-8"))]
State = Literal["tengo", "quiero", "nada"]


class Body(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class CoverSourceIn(Body):
    id: str | None = Field(None, pattern=f"^{cv.UUID.pattern}$")
    original: str = Field("", max_length=300)
    lang: str = Field("ja", max_length=10, pattern=r"^[a-z-]+$")


def fail(message: str, code: int = 422) -> NoReturn:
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


def titled(db, series_id: int) -> dict:
    row = dict(need_series(db, series_id))
    return {**row, "alt": json.loads(row["alt"])}
