"""Un MangaDex de mentira: conoce las series de ejemplo y pinta sus portadas. Para las pruebas y el recorrido, sin red."""
from __future__ import annotations

import colorsys
import io
import json
import sys
import urllib.request
import uuid

from PIL import Image, ImageDraw

from app.covers import MangaDex, Option, SourceError, key

# Una colección de muestra. Los tomos son inventados.
DEMO = [("Frieren", "Kanehito Yamada y Tsukasa Abe", "1-8, 10", "12"), ("Chainsaw Man", "Tatsuki Fujimoto", "1-12, 14-16", "17"),
        ("Witch Hat Atelier", "Kamome Shirahama", "1-12", ""), ("Akira", "Katsuhiro Otomo", "1-6", ""), ("Yotsuba", "Kiyohiko Azuma", "1-9, 13", ""),
        ("Vinland Saga", "Makoto Yukimura", "1-19", "20-22"), ("Dandadan", "Yukinobu Tatsu", "1-7, 9", ""), ("Nana", "Ai Yazawa", "1-21", ""),
        ("Slam Dunk", "Takehiko Inoue", "", "1"), ("Mushishi", "Yuki Urushibara", "1-4", ""),
        ("Mob Psycho 100", "ONE", "", "")]  # esta solo sale al buscarla: el 100 es del título
LAST = [12, 17, 12, 6, 13, 22, 9, 21, 20, 4, 16]  # cuántos hay de cada una


def fill(url: str, demo=DEMO) -> None:
    """Mete la muestra en un MangaDõ vacío:  python -m tests.tools.fake_covers http://127.0.0.1:9602"""
    for place, state in ((2, "tengo"), (3, "quiero")):
        items = [{"title": d[0], "author": d[1], "numbers": d[place]} for d in demo if d[place]]
        body = json.dumps({"state": state, "items": items}).encode()
        urllib.request.urlopen(urllib.request.Request(f"{url}/api/apuntar", body, {"Content-Type": "application/json"})).read()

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
    credits = MangaDex.credits

    def __init__(self):
        self.calls: list[tuple] = []
        self.down = False
        self.library = {title: [Option(source_id(title), title, ORIGINAL.get(title, ""), author, 2000, "ja", "1.jpg", [title])]
                        for title, author, *_ in DEMO if title != "Mushishi"}  # una sin portadas, para ver el lomo dibujado
        self.covers = {source_id(d[0]): {n: {"ja": f"{n}.jpg"} for n in range(1, last + 1)} for d, last in zip(DEMO, LAST)}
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


if __name__ == "__main__":
    fill(sys.argv[1])
