"""Genera los lomos de MangaDõ localmente. Ejecutar con python -m tests.tools.pwa_icons."""
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2] / "web/icons"


def icon(size, maskable=False):
    image = Image.new("RGB", (512, 512), "#F0EDF7")
    draw = ImageDraw.Draw(image)
    for x in (96, 170, 354):
        draw.rectangle((x, 96, x + 61, 383), "#1D1533")
        draw.rectangle((x, 214, x + 61, 287), "#FF5C86")
    for x in (247, 339):
        for y in range(101, 384, 38):
            draw.line((x, y, x, min(y + 22, 384)), "#1D1533", 10)
    for y in (101, 384):
        for x in range(247, 339, 38):
            draw.line((x, y, min(x + 22, 339), y), "#1D1533", 10)
    draw.rectangle((64, 384, 447, 409), "#C9C0DD")
    if maskable:
        canvas = Image.new("RGB", image.size, "#F0EDF7")
        canvas.paste(image.resize((400, 400), Image.Resampling.LANCZOS), (56, 56))
        image = canvas
    return image.resize((size, size), Image.Resampling.LANCZOS)


if __name__ == "__main__":
    for size in (180, 192, 512):
        icon(size).save(ROOT / f"icon-{size}.png")
    icon(512, True).save(ROOT / "maskable-512.png")
