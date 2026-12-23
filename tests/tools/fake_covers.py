"""Un MangaDex de mentira: conoce las series de ejemplo y pinta sus portadas. Para las pruebas y el recorrido, sin red."""
from __future__ import annotations

import colorsys
import io
import uuid

from PIL import Image, ImageDraw

from app.covers import Option, SourceError, key
from app.store import DEMO

ORIGINAL = {"Akira": "アキラ", "Frieren": "葬送のフリーレン", "Chainsaw Man": "チェンソーマン", "Nana": "ナナ"}


def source_id(title: str) -> str:
    return str(uuid.uuid5(uuid.NAMESPACE_URL, title))


def picture(seed: str, size=(256, 384), kind="JPEG") -> bytes:
    hue = (sum(seed.encode()) * 37) % 360 / 360
    back = tuple(int(c * 255) for c in colorsys.hsv_to_rgb(hue, .75, .8))
    image = Image.new("RGB", size, back)
    draw = ImageDraw.Draw(image)
    draw.ellipse([size[0] * .15, size[1] * .3, size[0] * .85, size[1] * .8], fill="white")
    draw.text((size[0] * .3, size[1] * .5), seed[:18], fill="black")
    out = io.BytesIO()
    image.save(out, kind)
    return out.getvalue()


class FakeSource:
    def __init__(self):
        self.calls: list[tuple] = []
        self.down = False
        self.library = {title: [Option(source_id(title), title, ORIGINAL.get(title, ""), author, 2000, "ja", "1.jpg", [title])]
                        for title, author, *_ in DEMO if title != "Mushishi"}  # una sin portadas, para ver el lomo dibujado
        self.covers = {source_id(d[0]): {n: {"ja": f"{n}.jpg"} for n in range(1, 31)} for d in DEMO}
        self.broken: set[str] = set()

    def _call(self, *what):
        self.calls.append(what)
        if self.down:
            raise SourceError("caído")

    def search(self, title, alt):
        self._call("search", title)
        return [o for options in self.library.values() for o in options if key(title) in {key(n) for n in o.names}]

    def look(self, text):
        self._call("look", text)
        return [o for options in self.library.values() for o in options if any(key(text) in key(n) for n in o.names)]

    def volumes(self, source):
        self._call("volumes", source)
        return self.covers.get(source, {})

    def image(self, source, file, size=512):
        self._call("image", source, file, size)
        return b"esto no es una imagen" if file in self.broken else picture(f"{file} {source[:6]}")


class FakeBooks:
    """Un catálogo de ISBN de mentira: {isbn: (título, tomo)}. Sin nada, conoce Frieren 3 y Akira 2."""
    def __init__(self, known=None):
        self.known = known or {"9780306406157": ("Frieren", 3), "9788467940008": ("Akira", 2)}
        self.calls: list[str] = []
        self.down = False

    def find(self, isbn):
        self.calls.append(isbn)
        if self.down:
            raise SourceError("caído")
        title, number = self.known.get(isbn, (None, None))
        return {"title": title, "number": number, "author": "", "publisher": ""} if title else None
