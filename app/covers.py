"""Portadas: buscarlas en MangaDex, guardarlas aquí y servirlas. A MangaDex solo le llegan títulos y alias."""
from __future__ import annotations

import json
import re
import time
import unicodedata
import urllib.request
from dataclasses import dataclass, field
from urllib.parse import urlencode

API, FILES = "https://api.mangadex.org", "https://uploads.mangadex.org"
AGENT = "MangaDo/1.0"
MAX_REPLY = 8 * 1024 * 1024
UUID = re.compile(r"[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}")
FILE = re.compile(r"[\w-]+(\.[\w-]+)*\.(jpg|jpeg|png|webp|gif)", re.I)


class SourceError(Exception):
    """MangaDex no contesta o contesta algo que no se entiende. Se reintenta más tarde."""


@dataclass
class Option:
    """Una serie de MangaDex que podría ser la tuya."""
    id: str
    title: str
    original: str
    author: str
    year: int | None
    lang: str
    cover: str | None
    names: list[str] = field(default_factory=list)


def fetch(url: str) -> bytes:
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": AGENT}), timeout=20) as reply:
            body = reply.read(MAX_REPLY + 1)
    except (OSError, ValueError) as error:
        raise SourceError(f"MangaDex no contesta: {error}") from error
    if len(body) > MAX_REPLY:
        raise SourceError("MangaDex ha mandado algo demasiado grande")
    return body


class MangaDex:
    def __init__(self, get=fetch, pause: float = .3):
        self.get, self.pause = get, pause

    def _ask(self, path: str, query: list[tuple]) -> dict:
        time.sleep(self.pause)
        return json.loads(self.get(f"{API}{path}?{urlencode(query)}"))

    def search(self, title: str, alt: list[str]) -> list[Option]:
        found: dict[str, Option] = {}
        try:
            for name in dict.fromkeys([title, *alt[:3]]):
                reply = self._ask("/manga", [("title", name), ("limit", 10), ("order[relevance]", "desc"),
                                             ("includes[]", "author"), ("includes[]", "artist"), ("includes[]", "cover_art")])
                for row in reply["data"]:
                    found.setdefault(row["id"], self._option(row))
        except (KeyError, TypeError, AttributeError, ValueError) as error:
            raise SourceError("No se entiende la respuesta de MangaDex") from error
        return list(found.values())

    @staticmethod
    def _option(row: dict) -> Option:
        about = row["attributes"]
        pairs = [(lang, name) for group in [about["title"], *about["altTitles"]] for lang, name in group.items()]
        related = [(r["type"], r.get("attributes") or {}) for r in row["relationships"]]
        people = dict.fromkeys(extra["name"] for kind, extra in related if kind in ("author", "artist") and extra)
        lang = about.get("originalLanguage") or "ja"
        return Option(id=row["id"], title=pairs[0][1], names=[name for _, name in pairs], lang=lang, year=about.get("year"),
                      original=next((name for key, name in pairs if key == lang), ""),
                      author=", ".join(people), cover=next((extra["fileName"] for kind, extra in related if kind == "cover_art" and extra), None))

    def volumes(self, source_id: str) -> dict[int, dict[str, str]]:
        """Tomo → idioma → archivo. Si hay varias del mismo tomo e idioma vale la primera."""
        self._check(source_id)
        out: dict[int, dict[str, str]] = {}
        try:
            for offset in range(0, 1000, 100):
                reply = self._ask("/cover", [("manga[]", source_id), ("limit", 100), ("offset", offset), ("order[volume]", "asc")])
                for row in reply["data"]:
                    about = row["attributes"]
                    if re.fullmatch(r"[0-9]{1,3}", about["volume"] or ""):
                        out.setdefault(int(about["volume"]), {}).setdefault(about["locale"], about["fileName"])
                if offset + 100 >= reply["total"]:
                    break
        except (KeyError, TypeError, AttributeError, json.JSONDecodeError) as error:
            raise SourceError("No se entiende la respuesta de MangaDex") from error
        return out

    def image(self, source_id: str, file: str, size: int = 512) -> bytes:
        self._check(source_id)
        if not FILE.fullmatch(file):
            raise ValueError("Archivo de portada no válido")
        time.sleep(self.pause)
        return self.get(f"{FILES}/covers/{source_id}/{file}.{size}.jpg")

    @staticmethod
    def _check(source_id: str) -> None:
        if not UUID.fullmatch(source_id):
            raise ValueError("Identificador de MangaDex no válido")


def key(text: str) -> str:
    """Como squash, pero sin perder los títulos en japonés."""
    plain = "".join(c for c in unicodedata.normalize("NFKD", text.lower()) if not unicodedata.combining(c))
    return re.sub(r"[\W_]", "", plain)


def _words(text: str) -> set[str]:
    plain = "".join(c for c in unicodedata.normalize("NFKD", text.lower()) if not unicodedata.combining(c))
    return {w for w in re.split(r"[\W_]+", plain) if len(w) > 2 or not w.isascii()} - {""}


def matching(options: list[Option], title: str, alt: list[str], author: str) -> list[Option]:
    """Las que son tu serie sin duda: mismo nombre y mismo autor. Sin autor apuntado, solo si no hay dónde elegir."""
    wanted = {key(name) for name in [title, *alt]} - {""}
    named = [o for o in options if wanted & {key(name) for name in o.names}]
    if author:
        return [o for o in named if _words(author) & _words(o.author)]
    return named if len(named) == 1 else []


def language(volumes: dict[int, dict[str, str]], owned: list[int], original: str) -> str:
    """Un solo idioma por serie, para no mezclar ediciones: español si están todos los que tienes; si no, el original."""
    return "es" if owned and all("es" in volumes.get(n, {}) for n in owned) else original
