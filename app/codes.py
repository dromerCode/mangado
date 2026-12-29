"""Qué manga es un código de barras. Pregunta a la vez a Open Library y a la Biblioteca Nacional y, si no lo saben y lo has encendido, a las librerías. Fuera solo va el ISBN."""
from __future__ import annotations

import html
import importlib
import json
import re
import string
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlencode

from .covers import AGENT, CATALOG, SourceError, key

MAX_REPLY = 1024 * 1024
MAX_TITLE = 300
MARC = "{http://www.loc.gov/MARC21/slim}"
MARK = r"(?:n\.?\s*[º°o]\.?|n\.|n[uú]m(?:ero)?\.?|vol(?:umen|ume)?\.?|v\.|tomo|t\.|#)"
PART = re.compile(r"\bpart[e]? \d{1,3}$", re.I)  # «JoJo Parte 1» es una serie, no un tomo
EXTRA = re.compile(r"\s*(?:\([^()\d]*\)|[.,] ?ed(?:\.|ici[oó]n) .*)$", re.I)  # «(Shônen)», «. ED. PROMOCIONAL»
WHOLE = {key(name) for title, alt, _ in CATALOG for name in [title, *alt] if name[-1:].isdigit()}  # «Mob Psycho 100» no es el tomo 100


def split_title(text: str) -> tuple[str, int | None]:
    """«Undead unluck n.7» → («Undead unluck», 7)."""
    text = " ".join(text[:MAX_TITLE].split()).rstrip(" /:;,=")  # se recorta antes: viene de fuera y las expresiones son lentas con textos enormes
    match = re.fullmatch(rf"(.*?[^\s,.:;(-])[\s,.:;(-]*(?:(?<![^\W\d_]){MARK})?\s*(?<!\d)(\d{{1,3}})\)?", text, re.I)
    if not match or key(text) in WHOLE or PART.search(text):
        return text, None
    return match[1], int(match[2])


def tidy(edition: str, other: str) -> str:
    """El título de tu edición, salvo que venga con las mayúsculas de ficha de biblioteca y MangaDex lo escriba mejor."""
    flat = edition.isupper() or (" " in edition and edition[1:].islower())
    shouting = any(len(word) > 1 and word.isupper() for word in other.split())
    return other if flat and not shouting and key(edition) == key(other) and edition != other else edition


def between(text: str, start: str, end: str) -> str:
    _, found, rest = text.partition(start)
    return rest.partition(end)[0][:5000] if found else ""


def fetch(url: str) -> bytes | None:
    """None si no lo conocen."""
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": AGENT}), timeout=8) as reply:
            body = reply.read(MAX_REPLY + 1)
    except urllib.error.HTTPError as error:
        if error.code == 404:
            return None
        raise SourceError(f"El catálogo contesta {error.code}") from error
    except (OSError, ValueError) as error:
        raise SourceError(f"El catálogo no contesta: {error}") from error
    if len(body) > MAX_REPLY:
        raise SourceError("El catálogo ha mandado algo demasiado grande")
    return body


class Books:
    def __init__(self, get=fetch, shops: bool = False):
        self.get, self.shops = get, shops
        self.credits = [{"name": "Open Library", "url": "https://openlibrary.org"}, {"name": "Biblioteca Nacional de España", "url": "https://www.bne.es"}]
        if shops:
            self.credits.append({"name": "TodosTusLibros", "url": "https://www.todostuslibros.com"})

    def find(self, isbn: str) -> dict | None:
        """Título, tomo, autor y editorial. None si no está en ninguno; SourceError si no se puede saber."""
        with ThreadPoolExecutor(2) as pool:
            jobs = [pool.submit(ask, isbn) for ask in (self._open_library, self._national)]
        errors = [job.exception() for job in jobs if job.exception()]
        found = [job.result() for job in jobs if not job.exception() and job.result()]
        if self.shops and all(f["number"] is None for f in found):  # es una web para personas: solo se la molesta si hace falta
            try:
                found += filter(None, [self._shops(isbn)])
            except SourceError as error:
                errors.append(error)
        if not found and errors:
            raise SourceError("Los catálogos de libros no contestan") from errors[0]
        if not found:
            return None
        found.sort(key=lambda f: f["number"] is None)  # si solo una sabe el tomo, la otra suele traer el nombre del tomo y no el de la serie
        return {name: next((f[name] for f in found if f[name] not in ("", None)), found[0][name]) for name in found[0]}

    def _open_library(self, isbn: str) -> dict | None:
        body = self.get(f"https://openlibrary.org/isbn/{isbn}.json")
        if body is None:
            return None
        try:
            book = json.loads(body)
            name, more = book["title"], book.get("subtitle")
            title, number = split_title(f"{name}: {more}" if more and PART.search(name) else name)
            return {"title": title[:200], "number": number, "author": "", "publisher": (book.get("publishers") or [""])[0][:100]}
        except (KeyError, TypeError, AttributeError, ValueError) as error:
            raise SourceError("No se entiende la respuesta de Open Library") from error

    def _national(self, isbn: str) -> dict | None:
        body = self.get("https://catalogo.bne.es/view/sru/34BNE_INST?" + urlencode(
            {"version": "1.2", "operation": "searchRetrieve", "recordSchema": "marcxml", "maximumRecords": 1, "query": f"alma.isbn={isbn}"}))
        if body is None:
            return None
        try:
            record = next(ET.fromstring(body).iter(MARC + "record"), None)
        except (ET.ParseError, ValueError) as error:
            raise SourceError("No se entiende la respuesta de la Biblioteca Nacional") from error
        if record is None:
            return None
        fields = [(f.get("tag"), {s.get("code"): (s.text or "").strip() for s in f}) for f in record.iter(MARC + "datafield")]

        def first(tags: tuple[str, ...], code: str) -> str:
            return next((sub[code] for tag, sub in fields if tag in tags and sub.get(code)), "")
        title, number = split_title(first(("245",), "a"))
        # Una ficha reúne todos los tomos: el número es el que va junto a ESTE código.
        for tag, sub in fields:
            if tag == "020" and re.sub(r"\D", "", sub.get("a", "")[:40]) == isbn:
                if mark := re.search(rf"{MARK}\s*(\d{{1,3}})\b", sub.get("q", "")[:MAX_TITLE], re.I):
                    number = int(mark[1])
        family, _, given = first(("100",), "a").strip(" ,").partition(", ")
        return {"title": title[:200], "number": number, "author": f"{given} {family}".strip()[:200],
                "publisher": first(("264", "260"), "b").strip(" ,:;[]")[:100]} if title else None

    def _shops(self, isbn: str) -> dict | None:
        """TodosTusLibros, la web de las librerías españolas: conoce lo recién salido y lo que falta en los otros dos."""
        body = self.get(f"https://www.todostuslibros.com/isbn/{isbn}")
        if body is None:
            return None
        text = body.decode("utf-8", "replace")
        name = " ".join(html.unescape(between(text, '<h1 class="title">', "</h1>"))[:MAX_TITLE].split())
        if not name or isbn not in text.replace("-", ""):
            raise SourceError("No se entiende la respuesta de TodosTusLibros")
        people = re.search(r"<a\b[^<>]*>([^<>]*)</a>", between(text, '<h2 class="author">', "</h2>"))  # los traductores llevan una etiqueta dentro
        author = " ".join(html.unescape(people[1]).split()) if people else ""
        title, number = split_title(EXTRA.sub("", name))
        title, author = (string.capwords(x) if x.isupper() else x for x in (title, author))
        return {"title": title[:200], "number": number, "author": author[:200], "publisher": ""}


def load(choice: str, shops: str = "0"):
    """MANGADO_LIBROS: 1 (Open Library y Biblioteca Nacional), 0 (apagado) o modulo:Clase. MANGADO_TODOSTUSLIBROS: 1 para preguntar también ahí."""
    if ":" in choice:
        module, _, cls = choice.partition(":")
        return getattr(importlib.import_module(module), cls)()
    if choice not in ("0", "1"):
        raise SystemExit(f"MANGADO_LIBROS={choice}: usa 1, 0 o modulo:Clase")
    if shops not in ("0", "1"):
        raise SystemExit(f"MANGADO_TODOSTUSLIBROS={shops}: usa 1 o 0")
    return Books(shops=shops == "1") if choice == "1" else None
