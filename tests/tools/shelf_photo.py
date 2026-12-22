"""Fabrica «fotos» de estantería para probar el lector de verdad: lomos con tipografías distintas, perspectiva, ruido y
desenfoque. Son sintéticas: sirven para saber que la tubería funciona, NO para presumir de acierto con fotos reales."""
from __future__ import annotations

import random
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

FONTS = sorted((Path(__file__).resolve().parents[2] / "web/fonts").glob("*.woff2"))


def spine(title: str, number: int, bg: str, ink: str, font: Path, size=(92, 860)) -> Image.Image:
    w, h = size
    img = Image.new("RGB", size, bg)
    text = Image.new("RGB", (h, w), bg)
    px = 54
    while ImageDraw.Draw(text).textlength(title, ImageFont.truetype(font, px)) > h - 260:
        px -= 2
    ImageDraw.Draw(text).text((40, w / 2), title, fill=ink, font=ImageFont.truetype(font, px), anchor="lm")
    img.paste(text.rotate(-90, expand=True), (0, 0))
    draw = ImageDraw.Draw(img)
    draw.text((w / 2, h - 110), str(number), fill=ink, font=ImageFont.truetype(font, 46), anchor="mm")
    draw.line((0, 0, 0, h), fill="#00000055", width=3)
    return img


def photo(books: list[tuple], seed=1, angle=1.5, blur=1.0, noise=6) -> Image.Image:
    """books: (título, tomo, fondo, tinta, índice de fuente)."""
    rnd = np.random.default_rng(seed)
    random.seed(seed)
    img = Image.new("RGB", (96 * len(books) + 200, 1100), "#6b5040")
    for i, (title, number, bg, ink, font) in enumerate(books):
        img.paste(spine(title, number, bg, ink, FONTS[font % len(FONTS)]), (100 + i * 96, 130 + random.randint(0, 8)))
    w, h = img.size
    # Perspectiva suave, como si no te pusieras justo enfrente
    img = img.transform((w, h), Image.Transform.QUAD, (0, 0, 0, h, w, h - 40, w, 40), Image.Resampling.BICUBIC)
    img = img.rotate(angle, Image.Resampling.BICUBIC, fillcolor="#6b5040").filter(ImageFilter.GaussianBlur(blur))
    shade = np.linspace(1.1, .7, w)[None, :, None]
    return Image.fromarray(np.clip(np.asarray(img) * shade + rnd.normal(0, noise, (h, w, 3)), 0, 255).astype("uint8"))


SHELF = (
    [("CHAINSAW MAN", n, "#f2b21b", "#1d1533", 0) for n in (1, 2, 3, 5)]
    + [("Frieren", n, "#bfd9cf", "#17403f", 3) for n in (1, 2, 4)]
    + [("VINLAND SAGA", n, "#26304a", "#f3ead9", 5) for n in (11, 12)]
    + [("Los diarios de la boticaria", n, "#1f5b4c", "#f5f2dc", 6) for n in (7, 8)]
    + [("Serie Inventada", 1, "#ffffff", "#c7274f", 2)]
)
TRUTH = {"Chainsaw Man": [1, 2, 3, 5], "Frieren": [1, 2, 4], "Vinland Saga": [11, 12], "Los diarios de la boticaria": [7, 8]}

if __name__ == "__main__":
    import sys
    photo(SHELF).save(sys.argv[1], quality=88)
