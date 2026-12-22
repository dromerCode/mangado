"""Quién mira la foto. Un reconocedor es cualquier clase con `name`, `reads` y `read(imagen) -> Reading`.

Se elige con MANGADO_RECOGNIZER:
  local    (por defecto) códigos de barras con zxing-cpp + texto con RapidOCR. Todo en este equipo, sin red.
  codigos  solo códigos de barras (arranca más ligero, sin cargar el OCR).
  manual   no mira nada: subes la foto y escribes tú.
  modulo:Clase   el tuyo; p. ej. un modelo de visión que devuelva Reading(guesses=[Guess(...)]).
"""
from __future__ import annotations

import importlib
import logging
import threading

from PIL import Image

from .core import valid_isbn
from .match import Barcode, Line, Reading, only_number, same_spine, split_number

log = logging.getLogger("mangado")
OCR_SIDE = 2600
MAX_CLOSEUPS = 40


def _box(points, width: int, height: int):
    xs, ys = [p[0] for p in points], [p[1] for p in points]
    return tuple(round(min(1.0, max(0.0, v)), 4) for v in (min(xs) / width, min(ys) / height, max(xs) / width, max(ys) / height))


def _lean(points, size) -> float:
    """Inclinación del texto en proporción de la foto, sacada de sus dos lados largos."""
    p = [(x / size[0], y / size[1]) for x, y in points]
    across = ((p[1][0] + p[2][0] - p[0][0] - p[3][0]) / 2, (p[1][1] + p[2][1] - p[0][1] - p[3][1]) / 2)
    down = ((p[2][0] + p[3][0] - p[0][0] - p[1][0]) / 2, (p[2][1] + p[3][1] - p[0][1] - p[1][1]) / 2)
    dx, dy = max(across, down, key=lambda v: (v[0] * size[0]) ** 2 + (v[1] * size[1]) ** 2)
    short, long = (dx, dy) if abs(dy * size[1]) > abs(dx * size[0]) else (dy, dx)
    return round(short / long, 4) if long else 0.0


def _borrow_lean(lines: list[Line], size) -> None:
    """En un título corto la inclinación se mide fatal; se usa la del título largo que tenga más cerca."""
    def long_side(ln):
        return max((ln.box[2] - ln.box[0]) * size[0], (ln.box[3] - ln.box[1]) * size[1])

    def upright(ln):
        return (ln.box[3] - ln.box[1]) * size[1] > (ln.box[2] - ln.box[0]) * size[0]

    longest = max(map(long_side, lines), default=0)
    good = [ln for ln in lines if long_side(ln) >= 0.6 * longest]
    for ln in lines:
        same = [g for g in good if upright(g) == upright(ln)]
        if ln not in good and same:
            axis = 0 if upright(ln) else 1
            ln.lean = min(same, key=lambda g: abs(g.box[axis] - ln.box[axis])).lean


def _quarter_turn(line: Line, clockwise: bool) -> Line:
    x0, y0, x1, y1 = line.box
    box = (1 - y1, x0, 1 - y0, x1) if clockwise else (y0, 1 - x1, y1, 1 - x0)
    return Line(line.text, line.confidence, box, -line.lean)


class ManualRecognizer:
    name = "manual"
    reads: list[str] = []

    def read(self, image: Image.Image) -> Reading:
        return Reading()


class BarcodeRecognizer:
    name = "codigos"
    reads = ["codigos"]

    def __init__(self):
        import zxingcpp
        self._zxing = zxingcpp

    def read(self, image: Image.Image) -> Reading:
        found = {}
        for code in self._zxing.read_barcodes(image.convert("L")):
            if valid_isbn(code.text):
                p = code.position
                corners = [(c.x, c.y) for c in (p.top_left, p.top_right, p.bottom_right, p.bottom_left)]
                found[code.text] = Barcode(code.text, _box(corners, image.width, image.height))
        return Reading(barcodes=list(found.values()))


def _improve_contrast(image, np):
    """Estira la luminancia sin dejar que un reflejo marque el blanco."""
    gray = image.convert("L")
    low, middle, high = np.percentile(np.asarray(gray)[::4, ::4], [1, 50, 99])
    if middle < 40 and high > 200:
        import cv2
        enhanced = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(12, 12)).apply(np.asarray(gray))
        return Image.fromarray(enhanced).convert("RGB")
    if middle < 40 or not 20 <= high - low < 90:
        return image
    white = min(high, middle + 55)
    gain = min(4, 225 / (white - low))
    return gray.point([max(0, min(255, round(12 + gain * (i - low)))) for i in range(256)]).convert("RGB")


class LocalRecognizer(BarcodeRecognizer):
    name = "local"
    reads = ["codigos", "texto"]

    def __init__(self):
        super().__init__()
        from rapidocr_onnxruntime import RapidOCR
        self._make = lambda: RapidOCR(intra_op_num_threads=4, max_side_len=OCR_SIDE)
        self._ocr = None
        self._lock = threading.Lock()

    def read(self, image: Image.Image) -> Reading:
        import numpy as np
        reading = super().read(image)
        small = image.convert("RGB")
        small.thumbnail((OCR_SIDE, OCR_SIDE))
        with self._lock:  # una foto cada vez: el OCR se come varios núcleos
            self._ocr = self._ocr or self._make()
            small = _improve_contrast(small, np)
            result, _ = self._ocr(np.asarray(small)[:, :, ::-1])
            for points, text, confidence in result or []:
                reading.lines.append(Line(text, float(confidence), _box(points, small.width, small.height), _lean(points, small.size)))
            _borrow_lean(reading.lines, small.size)
            words = [ln for ln in reading.lines if sum(c.isalpha() for c in ln.text) >= 3]
            horizontal = sum(ln.box[2] - ln.box[0] > ln.box[3] - ln.box[1] for ln in words)
            if horizontal * 2 > len(words):
                # Gira solo para la lupa. Las evidencias deben seguir sobre la foto original.
                # Si los títulos se agrupan a la derecha, el pie suele quedar a la izquierda.
                clockwise = sum(ln.box[0] + ln.box[2] for ln in words) <= len(words)
                turn = Image.Transpose.ROTATE_270 if clockwise else Image.Transpose.ROTATE_90
                rotated = Reading(lines=[_quarter_turn(ln, clockwise) for ln in reading.lines])
                self._find_numbers(small.transpose(turn), rotated, np)
                for ln in rotated.lines[len(reading.lines):]:
                    reading.lines.append(_quarter_turn(ln, not clockwise))
            else:
                self._find_numbers(small, reading, np)
        return reading

    def _find_numbers(self, image: Image.Image, reading: Reading, np) -> None:
        """Segunda pasada con lupa: el OCR se salta las cifras sueltas, así que se recorta y endereza cada lomo sin número."""
        titles = [ln for ln in reading.lines if ln.box[3] - ln.box[1] > ln.box[2] - ln.box[0]
                  and sum(c.isalpha() for c in ln.text) >= 3 and split_number(ln.text)[1] is None]
        width, height = image.size
        for title in titles[:MAX_CLOSEUPS]:
            if any(only_number(ln.text) is not None and same_spine(title, ln.box, 0) for ln in reading.lines):
                continue
            x0, y0, x1, y1 = title.box
            cx, cy = (x0 + x1) / 2 * width, (y0 + y1) / 2 * height
            lean = title.lean * width / height
            thick = max(12.0, (x1 - x0) * width - abs(lean) * (y1 - y0) * height)
            half = thick * 0.95
            # En títulos cortos la distancia al número depende más del ancho del lomo.
            reach = max((y1 - y0) * height * 1.2, height * 0.25, min(10 * thick, height * 0.55))
            for top, bottom in ((y1 * height, min(height, y1 * height + reach)), (max(0, y0 * height - reach), y0 * height)):
                if bottom - top < thick * 0.5:
                    continue
                zoom = 120 / (2 * half)
                size = (120, max(40, int((bottom - top) * zoom)))
                left = cx + lean * (top - cy) - half
                strip = image.transform(size, Image.Transform.AFFINE, (1 / zoom, lean / zoom, left, 0, 1 / zoom, top), Image.Resampling.BICUBIC)
                pad = Image.new("RGB", (size[0] + 200, size[1] + 80), strip.resize((1, 1)).getpixel((0, 0)))
                pad.paste(strip, (100, 40))
                found, _ = self._ocr(np.asarray(pad)[:, :, ::-1], use_cls=False)
                digits = [(points, text, float(c)) for points, text, c in found or [] if only_number(text) is not None and c >= 0.6]
                if digits:
                    points, text, confidence = min(digits, key=lambda d: abs(min(p[1] for p in d[0]) - (40 if top >= cy else size[1] + 40)))
                    real = [((p[0] - 100) / zoom + left + lean * (p[1] - 40) / zoom, (p[1] - 40) / zoom + top) for p in points]
                    reading.lines.append(Line(text, confidence, _box(real, width, height)))
                    break


BUILTIN = {"local": LocalRecognizer, "codigos": BarcodeRecognizer, "manual": ManualRecognizer}


def load(choice: str):
    """Carga el reconocedor pedido. Si le falta una librería baja un escalón y lo deja dicho; nunca finge."""
    if ":" in choice:
        module, _, cls = choice.partition(":")
        return getattr(importlib.import_module(module), cls)()
    if choice not in BUILTIN:
        raise SystemExit(f"MANGADO_RECOGNIZER={choice}: usa local, codigos, manual o modulo:Clase")
    order = list(BUILTIN)
    for name in order[order.index(choice):]:
        try:
            return BUILTIN[name]()
        except ImportError as error:
            log.warning("Reconocedor «%s» no disponible (%s)", name, error)
    return ManualRecognizer()
