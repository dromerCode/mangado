"""Portadas: buscarlas en MangaDex, guardarlas aquí y servirlas. A MangaDex solo le llegan títulos y alias."""
from __future__ import annotations

import base64
import hashlib
import importlib
import io
import json
import logging
import os
import re
import threading
import time
import unicodedata
import urllib.request
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from pathlib import Path
from urllib.parse import urlencode

from PIL import Image

from . import core, store as st
from .storage_paths import directory, regular

log = logging.getLogger("uvicorn.error")

API, FILES = "https://api.mangadex.org", "https://uploads.mangadex.org"
AGENT = "MangaDo/1.0"
MAX_REPLY = 8 * 1024 * 1024
MAX_PIXELS = 20_000_000
EVERY = 3600  # segundos entre repasos
STALE = timedelta(days=7)  # cada cuánto se vuelve a mirar si ha salido la portada de un tomo que no la tenía
SIZE = (512, 800)
RATIOS = (.55, .85)  # ancho entre alto; una foto fuera de esto se recorta por el centro
CATALOG = json.loads((Path(__file__).parent / "catalog.json").read_text("utf-8"))
IMAGE = re.compile(r"[0-9a-f]{16}")
UUID = re.compile(r"[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}")
SKIP = ("b13b2a48-c720-44a9-9c77-39c9979373fb", "7b2ce280-79ef-4c09-9b58-12b7c23a9b78")  # fanzines y coloreadas por fans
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
    spanish: str = ""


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
    credits = [{"name": "MangaDex", "url": "https://mangadex.org"}]  # citarlo es la condición para usar su API

    def __init__(self, get=fetch, pause: float = .3):
        self.get, self.pause = get, pause

    def _ask(self, path: str, query: list[tuple]) -> dict:
        time.sleep(self.pause)
        return json.loads(self.get(f"{API}{path}?{urlencode(query)}"))

    def search(self, title: str, alt: list[str]) -> list[Option]:
        found: dict[str, Option] = {}
        try:
            for name in dict.fromkeys([title, *alt[:3]]):
                for option in self._find(name):
                    found.setdefault(option.id, option)
        except (KeyError, TypeError, AttributeError, ValueError) as error:
            raise SourceError("No se entiende la respuesta de MangaDex") from error
        return list(found.values())

    def look(self, text: str) -> list[Option]:
        """Para buscar mientras se escribe: una sola pregunta y sin lo hecho por fans."""
        try:
            return self._find(text, [("excludedTags[]", tag) for tag in SKIP], 40)
        except (KeyError, TypeError, AttributeError, ValueError) as error:
            raise SourceError("No se entiende la respuesta de MangaDex") from error

    def _find(self, name: str, extra: list[tuple] = (), limit: int = 10) -> list[Option]:
        reply = self._ask("/manga", [("title", name), ("limit", limit), ("order[relevance]", "desc"),
                                     ("includes[]", "author"), ("includes[]", "artist"), ("includes[]", "cover_art"), *extra])
        return [self._option(row) for row in reply["data"]]

    @staticmethod
    def _option(row: dict) -> Option:
        about = row["attributes"]
        pairs = [(lang, name) for group in [about["title"], *about["altTitles"]] for lang, name in group.items()]
        related = [(r["type"], r.get("attributes") or {}) for r in row["relationships"]]
        people = dict.fromkeys(extra["name"] for kind, extra in related if kind in ("author", "artist") and extra)
        lang = about.get("originalLanguage") or "ja"
        return Option(id=row["id"], title=pairs[0][1], names=[name for _, name in pairs], lang=lang, year=about.get("year"),
                      original=next((name for key, name in pairs if key == lang), ""),
                      spanish=next((name for wanted in ("es", "es-la") for key, name in pairs if key == wanted), ""),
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


key = core.squash


def _words(text: str) -> set[str]:
    plain = "".join(c for c in unicodedata.normalize("NFKD", text.lower()) if not unicodedata.combining(c))
    return {w for w in re.split(r"[\W_]+", plain) if len(w) > 2 or not w.isascii()} - {""}


def same_author(mine: str, theirs: str) -> bool:
    """«Taizan 5» es «Taizan5», y «Genki Ono», «Ono Genki»."""
    return bool(_words(mine) & _words(theirs)) or key(mine) in {key(name) for name in theirs.split(",")} - {""}


EDITION = re.compile(r"\b(?:re-?edici[oó]n|reprint|(?:nueva )?edici[oó]n(?: (?:de lujo|coleccionista|integral|especial|deluxe|definitiva|original))?"
                     r"|maximum|kanzenban|deluxe|integral|(?:master|ultimate|perfect) edition|[23] en 1)\b", re.I)
VAGUE = {"parte", "part", "tomo", "volumen", "saga", "manga", "original", "serie"}


def plain_title(title: str) -> str:
    """Sin las palabras de la edición, que en Japón no son del nombre: «Berserk (Maximum)» → «Berserk»."""
    text = re.sub(r"\(\s*\)", " ", EDITION.sub(" ", title))
    return " ".join(text.split()).strip(" .,:;-") or title


def _parted(name: str) -> tuple[str, str]:
    """«JoJo: Part 7 - Steel Ball Run» → («JoJo Part 7», «Steel Ball Run»)."""
    *head, tail = re.split(r"\s*[:：]\s*|\s+[-–—]\s+", name)
    return " ".join(head), tail


def _is_part(title: str, name: str) -> bool:
    """¿Es `title` la parte de una serie larga que en `name` lleva delante el nombre de la serie?"""
    (mine, part), (theirs, other) = _parted(title), _parted(name)
    return bool(theirs and key(part)) and key(part) == key(other) and (not mine or bool(_words(mine) & _words(theirs)))


def matching(options: list[Option], title: str, alt: list[str], author: str) -> list[Option]:
    """Las que son tu serie sin duda: mismo nombre y mismo autor. Sin autor apuntado, solo si todas son de la misma persona."""
    if author:
        options = [o for o in options if same_author(author, o.author)]
    wanted, plain = {key(name) for name in [title, *alt]} - {""}, key(plain_title(title))
    for fits in (lambda name: key(name) in wanted, lambda name: _is_part(title, name), lambda name: key(name) == plain):
        if named := [o for o in options if any(fits(name) for name in o.names)]:
            return named if author or len({o.author for o in named}) == 1 else []
    return []


def clues(title: str) -> list[str]:
    """Qué buscar si el título entero no da nada, que es lo normal con los traducidos: la parte, la última palabra y la primera."""
    plain = plain_title(title)
    words = [w.strip(".,:;!?¡¿()«»\"") for w in plain.split()]
    words = [w for w in words if len(key(w)) > 3 and key(w) not in VAGUE]
    part = [_parted(plain)[1]] if _parted(plain)[0] else []
    return [c for c in dict.fromkeys([*([plain] if len(words) == 1 else []), *part, *words[-1:], *words[:1]]) if key(c) != key(title)][:3]


def hinted(options: list[Option], clue: str, author: str) -> list[Option]:
    """Las que llevan esa palabra y son de ese autor. Sin autor, solo si no sale ninguna otra."""
    named = [o for o in options if any(key(clue) in key(name) for name in o.names)]
    if author:
        return [o for o in named if same_author(author, o.author)]
    return named if len(options) == 1 else []


def ranked(options: list[Option], text: str) -> list[Option]:
    """La que se llama así, las que empiezan así y el resto. A igualdad, el nombre más corto: la serie antes que sus derivados."""
    wanted = key(text)

    def place(option: Option) -> tuple[int, int]:
        names = [key(name) for name in option.names]
        for level, fits in enumerate((lambda n: n == wanted, lambda n: n.startswith(wanted), lambda n: wanted in n)):
            if lengths := [len(n) for n in names if fits(n)]:
                return level, min(lengths)
        return 3, 0
    return sorted(options, key=place)


def friendly(option: Option, text: str) -> str:
    """El título con el que la apuntarías: el que has escrito, el del catálogo de la app, el español o el de MangaDex."""
    names = {key(name) for name in option.names}
    known = next((title for title, alt, author in CATALOG if names & {key(n) for n in [title, *alt]} and _words(author) & _words(option.author)), "")
    typed = next((name for name in option.names if key(name) == key(text)), "")
    return typed or known or option.spanish or option.title


def language(volumes: dict[int, dict[str, str]], owned: list[int], original: str) -> str:
    """Un solo idioma por serie, para no mezclar ediciones: español si están todos los que tienes; si no, el original."""
    return "es" if owned and all("es" in volumes.get(n, {}) for n in owned) else original


def _color(image: Image.Image) -> str:
    """El color del lomo: el más vivo de los que mandan en la portada."""
    small = image.resize((60, 90)).quantize(5).convert("RGB")
    main = sorted(small.getcolors(60 * 90), reverse=True)[:4]
    _, best = max(main, key=lambda item: max(item[1]) - min(item[1]))
    return "#%02x%02x%02x" % best


def prepare(image: Image.Image) -> tuple[bytes, float, str]:
    """Imagen lista para guardar, su proporción y el color para el lomo."""
    image = image.convert("RGB")
    width, height = image.size
    low, high = RATIOS
    if width / height > high:
        width = max(1, round(height * high))
    elif width / height < low:
        height = max(1, round(width / low))
    left, top = (image.width - width) // 2, (image.height - height) // 2
    image = image.crop((left, top, left + width, top + height))
    ratio = min(high, max(low, round(width / height, 3)))
    image.thumbnail(SIZE)
    image.info.clear()
    out = io.BytesIO()
    image.save(out, "WEBP", quality=80)
    return out.getvalue(), ratio, _color(image)


def decode(body: bytes) -> Image.Image | None:
    try:
        image = Image.open(io.BytesIO(body), formats=("JPEG", "PNG", "WEBP"))
        if image.width * image.height > MAX_PIXELS:
            return None
        image.load()
        return image
    except Exception:  # una imagen rota puede hacer saltar casi cualquier cosa
        return None


def nicknames(title: str, alt: list[str]) -> list[str]:
    """Tus alias y los que el catálogo de la app sabe de ese título: MangaDex suele usar el japonés."""
    known = next((names for name, names, _ in CATALOG if key(name) == key(title)), [])
    return list(dict.fromkeys([*alt, *known]))


def fresh(row: dict) -> bool:
    return bool(row["checked_at"]) and datetime.now() - datetime.fromisoformat(row["checked_at"]) < STALE


def query_of(series: dict) -> str:
    return hashlib.sha256(json.dumps([series["title"], nicknames(series["title"], series["alt"]), series["author"]]).encode()).hexdigest()[:16]


class Covers:
    """Repasa la colección en un hilo aparte y baja lo que falte. Sin fuente solo sirve las fotos propias."""

    def __init__(self, store: st.Store, source=None):
        self.store, self.source = store, source
        self.folder, self.mine = store.folder / "portadas", store.folder / "portadas" / "propias"
        for folder in (self.folder, self.mine):
            directory(folder, create=True)
            if folder.stat().st_mode & 0o077:
                folder.chmod(0o700)
        self._call = threading.Event()
        self._working = self._stopping = False

    # --- el hilo ----------------------------------------------------------------------------------------------------
    @property
    def busy(self) -> bool:
        return self._working or self._call.is_set()

    def wake(self) -> None:
        if self.source:
            self._call.set()

    def stop(self) -> None:
        self._stopping = True
        self._call.set()

    def run(self) -> None:
        self.wake()
        while not self._stopping:
            self._call.wait(EVERY)
            self._working = True
            try:
                self.round()
            except Exception:  # el hilo no se muere por una serie rara
                log.exception("Las portadas han fallado. Se reintenta más tarde")
            finally:
                self._working = False

    def round(self) -> int:
        """Una pasada por toda la colección: lo tuyo de todas las series y después lo que falta. Devuelve cuántas portadas nuevas hay."""
        if not self.source:
            return 0
        self._call.clear()
        self._forget_lost()
        with self.store.open() as db:
            library = st.collection(db)
        added, known = 0, {}  # qué portadas hay de cada serie, para no preguntarlo en las dos vueltas
        try:
            for rest in (False, True):
                for series in library:
                    if self._enough(rest):
                        return added
                    added += self._series(series, known, rest)
        except SourceError as error:
            log.warning("Portadas sin terminar: %s", error)
        return added

    def _enough(self, rest: bool) -> bool:
        """Lo que falta puede esperar: si acabas de apuntar algo, se deja a medias y se empieza por lo tuyo."""
        return self._stopping or (rest and self._call.is_set())

    def _row(self, series_id: int) -> dict | None:
        with self.store.open() as db:
            row = db.execute("SELECT * FROM cover_sources WHERE series_id=?", (series_id,)).fetchone()
        return dict(row) if row else None

    def _series(self, series: dict, known: dict, rest: bool) -> int:
        row, query = self._row(series["id"]), query_of(series)
        if not row or (not row["manual"] and (row["query"] != query or (row["state"] == "dudosa" and not fresh(row)))):
            self._identify(series, query)
            row = self._row(series["id"])
        return self._download(series, row, known, rest) if row["state"] == "lista" else 0

    def _identify(self, series: dict, query: str) -> None:
        found, _ = self._find(series)
        if len(found) > 1:  # ediciones a color y parecidos: la buena es la que tiene más tomos
            found = [max(found[:4], key=lambda option: len(self.source.volumes(option.id)))]
        with self.store.open() as db:
            old = db.execute("SELECT source_id, manual FROM cover_sources WHERE series_id=?", (series["id"],)).fetchone()
            if old and old["manual"]:  # la has elegido tú mientras se buscaba
                return
            self._point(db, series["id"], found[0].id if found else None, "lista" if found else "dudosa", query=query, manual=0,
                        original=found[0].original if found else "", origin=found[0].lang if found else "ja")
            if not found:
                db.execute("UPDATE cover_sources SET checked_at=? WHERE series_id=?", (st.now(), series["id"]))

    def _find(self, series: dict) -> tuple[list[Option], list[Option]]:
        """Las que son tu serie y todas las que han salido al buscarla."""
        title, author, alt = series["title"], series["author"], nicknames(series["title"], series["alt"])
        seen = self.source.search(title, alt)
        found = matching(seen, title, alt, author)
        for clue in clues(title):
            if found:
                break
            more = ranked(self.source.look(clue), clue)
            found = matching(more, title, alt, author) or hinted(more, clue, author)
            seen = seen + more
        return found, seen

    @staticmethod
    def _point(db, series_id, source_id, state, *, query, manual, original="", origin="ja") -> None:
        old = db.execute("SELECT source_id FROM cover_sources WHERE series_id=?", (series_id,)).fetchone()
        if not old or old["source_id"] != source_id:
            db.execute("DELETE FROM covers WHERE series_id=? AND own=0", (series_id,))
        db.execute("INSERT OR REPLACE INTO cover_sources (series_id, source_id, original, origin_lang, state, manual, query) "
                   "VALUES (?,?,?,?,?,?,?)", (series_id, source_id, original, origin, state, manual, query))

    def _download(self, series: dict, row: dict, known: dict, rest: bool) -> int:
        def due() -> set[int]:
            summary = core.summarize(series)
            return {*summary["owned"], *summary["wanted"], *(summary["missing"] if rest else ())}
        recent = fresh(row)
        absent = set(json.loads(row["absent"])) if recent else set()
        with self.store.open() as db:
            have = {r[0] for r in db.execute("SELECT number FROM covers WHERE series_id=? AND own=0", (series["id"],))}
        if recent and row["last"] is not None and not due() - have - absent:
            return 0
        if row["source_id"] not in known:
            known[row["source_id"]] = self.source.volumes(row["source_id"])
        volumes = known[row["source_id"]]
        series["last"] = min(max(volumes, default=0), core.MAX_NUMBER)
        with self.store.open() as db:
            db.execute("UPDATE cover_sources SET last=? WHERE series_id=? AND source_id=?", (series["last"], series["id"], row["source_id"]))
        wanted, owned = due(), {v["number"] for v in series["volumes"] if v["owned"]}  # al saber cuántos hay pueden faltar más
        lang = language(volumes, sorted(owned), row["origin_lang"])
        if lang != row["lang"]:
            have = set()
            with self.store.open() as db:
                db.execute("DELETE FROM covers WHERE series_id=? AND own=0", (series["id"],))
                db.execute("UPDATE cover_sources SET lang=? WHERE series_id=? AND source_id=?", (lang, series["id"], row["source_id"]))
        added = 0
        for n in sorted(wanted - have - absent, key=lambda n: (n not in owned, n)):
            if self._enough(rest):
                return added
            file = volumes.get(n, {}).get(lang) or volumes.get(n, {}).get(row["origin_lang"])  # los tuyos están todos en `lang`; los demás, como los haya
            image = decode(self.source.image(row["source_id"], file)) if file and FILE.fullmatch(file) else None
            if not image:
                absent.add(n)
            elif not self._save(series["id"], n, image, own=False, source_id=row["source_id"]):
                return added  # has cambiado de portadas a mitad: la siguiente vuelta baja las buenas
            else:
                added += 1
        with self.store.open() as db:
            db.execute("UPDATE cover_sources SET absent=?, checked_at=? WHERE series_id=? AND source_id=?",
                       (json.dumps(sorted(absent)), st.now(), series["id"], row["source_id"]))
        return added

    # --- guardar y servir -------------------------------------------------------------------------------------------
    def _save(self, series_id: int, number: int, image: Image.Image, *, own: bool, source_id: str | None = None) -> bool:
        body, ratio, color = prepare(image)
        name = hashlib.sha256(body).hexdigest()[:16]
        path = (self.mine if own else self.folder) / f"{name}.webp"
        regular(path)
        if not path.exists():
            partial = path.with_name(f".{name}.{threading.get_ident()}")
            with os.fdopen(os.open(partial, os.O_CREAT | os.O_TRUNC | os.O_WRONLY | os.O_NOFOLLOW, 0o600), "wb") as out:
                out.write(body)
            os.replace(partial, path)
        with self.store.open() as db:
            db.execute("BEGIN IMMEDIATE")
            if not own and not db.execute("SELECT 1 FROM cover_sources WHERE series_id=? AND source_id=?", (series_id, source_id)).fetchone():
                return False
            db.execute("INSERT OR REPLACE INTO covers VALUES (?,?,?,?,?,?)", (series_id, number, int(own), name, ratio, color))
        return True

    def keep(self, series_id: int, number: int, image: Image.Image) -> None:
        self._save(series_id, number, image, own=True)

    def path(self, name: str) -> Path | None:
        if not IMAGE.fullmatch(name):
            return None
        for folder in (self.mine, self.folder):
            path = folder / f"{name}.webp"
            regular(path)
            if path.exists():
                return path
        return None

    def _files(self) -> set[tuple[int, str]]:
        return {(own, path.stem) for own, folder in ((0, self.folder), (1, self.mine)) for path in folder.glob("*.webp")}

    def _forget_lost(self) -> None:
        """Las bajadas cuyo archivo ya no está (una copia antigua, una carpeta borrada) se vuelven a pedir."""
        files = self._files()
        with self.store.open() as db:
            lost = [(r["series_id"], r["number"]) for r in db.execute("SELECT * FROM covers WHERE own=0") if (0, r["image"]) not in files]
            db.executemany("DELETE FROM covers WHERE own=0 AND series_id=? AND number=?", lost)

    def attach(self, db, items: list[dict]) -> None:
        """Añade las portadas al estado. Nunca a la colección: el JSON y la huella de la primera carga no las llevan."""
        files, found = self._files(), {}
        for r in db.execute("SELECT * FROM covers ORDER BY own"):  # la propia, después: pisa a la otra
            if (r["own"], r["image"]) in files:
                found.setdefault(r["series_id"], {})[str(r["number"])] = {
                    "id": r["image"], "ratio": r["ratio"], "color": r["color"], "own": bool(r["own"])}
        sources = {r["series_id"]: r for r in db.execute("SELECT * FROM cover_sources")}
        for item in items:
            source = sources.get(item["id"])
            item["covers"] = found.get(item["id"], {})
            item["original"] = source["original"] if source else ""
            item["cover_state"] = source["state"] if source else None

    # --- elegir a mano ----------------------------------------------------------------------------------------------
    def options(self, series: dict, text: str = "") -> list[dict]:
        """Con `text` se busca eso y no el título."""
        if text:
            found = ranked(self.source.look(text), text)
        else:
            sure, seen = self._find(series)
            found = list({option.id: option for option in [*sure, *seen]}.values())
        out = []
        for option in found[:6]:
            image = decode(self.source.image(option.id, option.cover, 256)) if option.cover and FILE.fullmatch(option.cover) else None
            thumb = "data:image/webp;base64," + base64.b64encode(prepare(image)[0]).decode() if image else ""
            out.append({"id": option.id, "title": option.title, "original": option.original, "author": option.author,
                        "year": option.year, "lang": option.lang, "thumb": thumb})
        return out

    def look(self, text: str) -> list[dict]:
        """Series que se parecen a lo que se está escribiendo, para apuntarlas. Las miniaturas van aparte: así salen antes los títulos."""
        found, loose = ranked(self.source.look(text), text), False
        for clue in clues(text):
            if found:
                break
            found, loose = ranked(self.source.look(clue), clue), True  # se llama de otra forma: el título bueno es el que has escrito
        return [{"id": o.id, "title": friendly(o, text), "original": o.original, "author": o.author, "year": o.year, "lang": o.lang,
                 "file": o.cover if o.cover and FILE.fullmatch(o.cover) else None, "loose": loose} for o in found[:8]]

    def guess(self, title: str, author: str) -> dict | None:
        """La serie que se llama justo así, para enseñarla al escanear. Si hay varias, mejor la del mismo autor."""
        found = ranked(self.source.look(title), title)
        named = [o for o in found if key(title) in {key(name) for name in o.names}] or matching(found, title, [], author)
        for clue in clues(title):  # MangaDex la llama de otra forma
            if named:
                break
            found = ranked(self.source.look(clue), clue)
            named = matching(found, title, [], author) or hinted(found, clue, author)
        if not named:
            return None
        o = min(named, key=lambda option: (bool(author) and not same_author(author, option.author), title.lower() not in {name.lower() for name in option.names}))
        return {"id": o.id, "title": next((n for n in o.names if key(n) == key(title)), o.title), "original": o.original, "author": o.author, "lang": o.lang,
                "file": o.cover if o.cover and FILE.fullmatch(o.cover) else None}

    def thumb(self, source_id: str, file: str) -> bytes | None:
        image = decode(self.source.image(source_id, file, 256))
        return prepare(image)[0] if image else None

    def pick(self, db, series: dict, source_id: str | None, original: str, lang: str) -> None:
        self._point(db, series["id"], source_id, "lista" if source_id else "ninguna", query=query_of(series), manual=1, original=original, origin=lang)


def load(choice: str):
    """MANGADO_PORTADAS: 1 (MangaDex), 0 (apagado) o modulo:Clase."""
    if ":" in choice:
        module, _, cls = choice.partition(":")
        return getattr(importlib.import_module(module), cls)()
    if choice not in ("0", "1"):
        raise SystemExit(f"MANGADO_PORTADAS={choice}: usa 1, 0 o modulo:Clase")
    return MangaDex() if choice == "1" else None
