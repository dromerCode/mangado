"""Las fotos que subes: qué se admite y cómo se abren sin que una enorme se coma la memoria."""
from __future__ import annotations

import io

from fastapi import HTTPException, UploadFile
from PIL import Image, ImageOps

from . import covers as cv
from .common import fail

MAX_PHOTO = 25 * 1024 * 1024
MAX_PIXELS = 110_000_000  # un móvil de 108 Mpx; más es una bomba de memoria
MAX_WHOLE = cv.MAX_PIXELS  # lo que no es JPEG hay que abrirlo entero, y una de 108 Mpx tira el contenedor
MAX_PROGRESSIVE = 50_000_000  # un JPEG progresivo reserva la imagen entera aunque se abra reducido


def open_photo(foto: UploadFile) -> Image.Image:
    mime = (foto.content_type or "").split(";")[0].strip().lower()
    if mime not in {"image/jpeg", "image/png", "image/webp", "application/octet-stream", ""}:
        fail("Tipo de foto no admitido", 415)
    raw = foto.file.read(MAX_PHOTO + 1)
    if len(raw) > MAX_PHOTO:
        fail("La foto pesa demasiado (máximo 25 MB)", 413)
    try:
        # Solo estos tres: Pillow sabe abrir docenas de formatos raros, y cada uno es una puerta más
        image = Image.open(io.BytesIO(raw), formats=("JPEG", "PNG", "WEBP"))
        # Muchos móviles guardan JPEG con una segunda imagen dentro (MPO). Vale la primera, que es la foto.
        kind = "JPEG" if image.format == "MPO" else image.format
        if mime.startswith("image/") and mime != Image.MIME[kind]:
            fail("El tipo indicado no coincide con la foto", 415)
        if image.format != "MPO" and getattr(image, "is_animated", False):
            fail("Elige una foto fija")
        most = MAX_WHOLE if image.mode == "CMYK" else MAX_PROGRESSIVE if image.info.get("progressive") else MAX_PIXELS
        fits = image.width * image.height <= most  # se mira antes de descomprimir
        image.draft("RGB", (max(cv.SIZE), max(cv.SIZE)))  # un JPEG grande se abre ya reducido; los demás formatos no saben
        fits = fits and image.width * image.height <= MAX_WHOLE  # lo que se va a descomprimir de verdad
        if fits:
            image = ImageOps.exif_transpose(image).convert("RGB")
    except HTTPException:
        raise
    except Exception:  # un archivo roto a propósito puede hacer saltar casi cualquier cosa
        fail("Eso no parece una foto que pueda abrir (JPG, PNG o WebP)")
    if not fits:
        fail("La foto es enorme. Prueba con una de menos de 20 megapíxeles", 413)
    image.info.clear()  # Pillow volvería a escribir el comentario del original; aquí solo se guardan píxeles
    return image
