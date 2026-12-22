"""Banco reproducible. Ejecutar con python -m tests.tools.shelf_stress."""
from io import BytesIO

import numpy as np
from PIL import Image, ImageEnhance, ImageFilter

from app.main import CATALOG
from app.match import build_proposals
from app.recognizers import LocalRecognizer
from tests.tools.shelf_photo import FONTS, SHELF, TRUTH, spine

# Inclinación individual, giro de cámara, luz, contraste, radio de desenfoque
CASES = {
    "mezcla": (0, 0, 1, 1, .6),
    "inclinados": (1, 3, 1, .95, .9),
    "penumbra": (1, -3, .64, .65, 1.3),
    "lateral": (1, 90, .95, .9, .8),
    "derecha": (1, -90, .95, .9, .8),
    "lavado": (1, 2, .88, .22, 1.2),
    "reflejos": (1, -2, .95, .63, 1.1),
    "oscuros": (1, 3, .56, .74, 1.2),
    "brillo_oscuro": (1, -4, .58, .54, 1.4),
    "contraluz": (1, 6, .75, .42, 1.7),
}
ORDER = [0, 7, 4, 9, 1, 5, 11, 2, 8, 6, 10, 3]


def scene(case):
    tilt, angle, light, contrast, blur = CASES[case]
    rng = np.random.default_rng(42)
    canvas = Image.new("RGB", (1530, 1120), "#533927")
    for i, index in enumerate(ORDER):
        title, n, bg, ink, font = SHELF[index]
        if case in {"oscuros", "brillo_oscuro"}:
            bg = ["#19172b", "#14242f", "#29151b"][index % 3]
            ink = ["#9490ad", "#949984", "#b39192"][index % 3]
        height = int(rng.integers(805, 905))
        book = spine(title, n, bg, ink, FONTS[font % len(FONTS)], (92, height))
        # Los lomos de cada grupo se apoyan unos en otros.
        degrees = (-4, -3, -2, -1, 0, 1, 2, 3, 4, 4, 5, 6)[i] * tilt
        book = book.convert("RGBA").rotate(degrees, Image.Resampling.BICUBIC, expand=True)
        x = 145 + i * 109 - book.width // 2
        canvas.paste(book, (x, 1010 - book.height), book)
    img = canvas.rotate(angle, Image.Resampling.BICUBIC, expand=True, fillcolor="#533927")
    img = ImageEnhance.Contrast(img).enhance(contrast).filter(ImageFilter.GaussianBlur(blur))
    shade = np.linspace(.62, 1.18, img.width)[None, :, None]
    pixels = np.asarray(img) * shade * light + rng.normal(0, 5, (img.height, img.width, 3))
    if case in {"reflejos", "brillo_oscuro"}:
        # Dos bandas diagonales de luz sobre el plástico, con el centro casi saturado.
        y, x = np.ogrid[:img.height, :img.width]
        distance = np.minimum(abs(x - .32*y - 90), abs(x + .22*y - 1170))
        glare = (.96 * np.exp(-.5 * (distance / 35)**2))[:, :, None]
        pixels = pixels * (1 - glare) + 255 * glare
    buf = BytesIO()
    Image.fromarray(pixels.clip(0, 255).astype("uint8")).save(buf, "JPEG", quality=83)
    return Image.open(buf).convert("RGB")


def report(eyes, case):
    reading = eyes.read(scene(case))
    groups = build_proposals(reading, [], CATALOG)["proposals"]
    got = {p["title"]: p["numbers"] for p in groups}
    expected = {(t, n) for t, nums in TRUTH.items() for n in nums}
    found = {(t, n) for t, nums in got.items() for n in nums}
    print(case, len(found & expected), "faltan", sorted(expected - found),
          "extras", sorted(found - expected), "series extra", sorted(got.keys() - TRUTH.keys()), flush=True)
    return got, found & expected, found - expected


if __name__ == "__main__":
    eyes = LocalRecognizer()
    for case in CASES:
        report(eyes, case)
