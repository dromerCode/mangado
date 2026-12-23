"""De texto suelto leído en una foto a propuestas «serie + tomos». Puro: recibe lo leído, no sabe quién lo leyó."""
from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass, field, replace

from rapidfuzz import fuzz

MIN_SCORE = 80

Box = tuple[float, float, float, float]  # x0, y0, x1, y1 en proporción de la foto (0-1)


@dataclass
class Line:
    """Un trozo de texto leído en la foto."""
    text: str
    confidence: float
    box: Box
    lean: float = 0.0  # cuánto se tuerce el lomo: lo que se mueve el eje corto por cada unidad del largo


@dataclass
class Barcode:
    isbn: str
    box: Box


@dataclass
class Guess:
    """Lo que daría un modelo de visión: la serie y el tomo directamente, sin pasar por texto suelto."""
    title: str
    number: int | None
    confidence: float
    box: Box


@dataclass
class Reading:
    lines: list[Line] = field(default_factory=list)
    barcodes: list[Barcode] = field(default_factory=list)
    guesses: list[Guess] = field(default_factory=list)


def squash(text: str) -> str:
    """Sin acentos, mayúsculas, espacios ni signos: el OCR los pierde todos."""
    plain = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]", "", plain)


def _score(text: str, name: str) -> float:
    if not text or not name:
        return 0
    if len(name) <= 4 or len(text) <= 4:  # «Nana» o «Dr» casan con cualquier cosa si se es flexible
        return 100 if text == name else 0
    score = fuzz.ratio(text, name)
    if len(name) >= 6 and len(text) > len(name):
        score = max(score, fuzz.partial_ratio(name, text) * 0.95)
    elif len(text) >= 8 and len(text) >= 0.75 * len(name):  # más corto se parece a cualquiera: «Takopi» no es «Wotakoi»
        score = max(score, fuzz.partial_ratio(text, name) * 0.9)
    return score


def split_number(text: str) -> tuple[str, int | None]:
    match = re.fullmatch(r"(.*?\D)\W*(\d{1,3})\W*", text.strip())
    return (match[1], int(match[2])) if match else (text, None)


def find_title(text: str, catalog: list[dict]) -> tuple[dict, int | None, float] | None:
    """La mejor entrada del catálogo para ese texto, con el número si va pegado al final («Kaiju No. 8» no es el tomo 8)."""
    head, number = split_number(text)
    options = [(squash(text), None)] + ([(squash(head), number)] if number is not None else [])
    best = None
    for entry in catalog:
        for name in [entry["title"], *entry.get("alt", [])]:
            target = squash(name)
            for candidate, n in options:
                score = _score(candidate, target)
                key = (score, len(target))
                if score >= MIN_SCORE and (best is None or key > best[0]):
                    best = (key, entry, n, score)
    return (best[1], best[2], best[3]) if best else None


def _center(box: Box) -> tuple[float, float]:
    return (box[0] + box[2]) / 2, (box[1] + box[3]) / 2


def only_number(text: str) -> int | None:
    match = re.fullmatch(r"\W*(\d{1,3})\W*", text)
    return int(match[1]) if match else None


def same_spine(title: Line, other: Box, axis: int) -> bool:
    """¿Comparten lomo? Se sigue la inclinación del título hasta la altura del otro y se mira si caen uno dentro del otro."""
    long = 1 - axis
    middle = _center(title.box)
    shift = title.lean * (_center(other)[long] - middle[long])
    # La caja de un título torcido es más ancha que el propio título: se descuenta lo que añade la inclinación.
    half = max(0.004, (title.box[axis + 2] - title.box[axis] - abs(title.lean) * (title.box[long + 2] - title.box[long])) / 2)
    a = [0.0, 0.0, 0.0, 0.0]
    a[axis], a[axis + 2] = middle[axis] + shift - half, middle[axis] + shift + half
    b = other
    ca, cb = middle[axis] + shift, _center(b)[axis]
    margin = 0.15 * max(a[axis + 2] - a[axis], b[axis + 2] - b[axis])
    return a[axis] - margin <= cb <= a[axis + 2] + margin or b[axis] - margin <= ca <= b[axis + 2] + margin


def _gap(a: Box, b: Box, axis: int) -> float:
    long = 1 - axis
    return max(0.0, max(a[long], b[long]) - min(a[long + 2], b[long + 2]))


def _spines(lines: list[Line], catalog: list[dict]):
    """Empareja cada título con el número más cercano de su mismo lomo. Devuelve (aciertos, texto sin reconocer)."""
    words = [ln for ln in lines if only_number(ln.text) is None and len(squash(ln.text)) >= 2]
    digits = [ln for ln in lines if only_number(ln.text) is not None]
    tall = sum(1 for ln in words if ln.box[3] - ln.box[1] > ln.box[2] - ln.box[0])
    axis = 0 if tall * 2 >= len(words) else 1  # 0: libros de pie; 1: apilados, o la portada de frente

    hits, loose = [], []
    for line in words:
        found = find_title(line.text, catalog)
        (hits.append([line, *found]) if found else loose.append(line))

    # Títulos partidos en dos trozos («CHAINSAW» / «MAN»)
    rest = list(loose)
    for a in loose:
        for b in loose:
            if a is b or a not in rest or b not in rest or not same_spine(a, b.box, axis):
                continue
            found = find_title(f"{a.text} {b.text}", catalog)
            if found:
                box = (min(a.box[0], b.box[0]), min(a.box[1], b.box[1]), max(a.box[2], b.box[2]), max(a.box[3], b.box[3]))
                lean = a.lean or b.lean
                hits.append([Line(f"{a.text} {b.text}", min(a.confidence, b.confidence), box, lean), *found])
                rest.remove(a)
                rest.remove(b)

    pairs = sorted(
        (_gap(h[0].box, d.box, axis), i, j)
        for i, h in enumerate(hits) if h[2] is None
        for j, d in enumerate(digits) if same_spine(h[0], d.box, axis)
    )
    used: set[int] = set()
    for _, i, j in pairs:
        if hits[i][2] is None and j not in used:
            hits[i][2] = only_number(digits[j].text)
            # Una cifra dudosa no hereda la confianza de un título nítido.
            title = hits[i][0]
            hits[i][0] = replace(title, confidence=min(title.confidence, digits[j].confidence))
            used.add(j)
    return hits, rest


def build_proposals(reading: Reading, library: list[dict], catalog: list[dict]) -> dict:
    """`library`: tus series (id, title, alt, owned, isbns={isbn: tomo}). Manda sobre el catálogo general."""
    mine = {squash(s["title"]) for s in library}
    names = library + [c for c in catalog if squash(c["title"]) not in mine]
    groups: dict[str, dict] = {}

    def add(entry: dict, number: int | None, confidence: float, text: str, box: Box, source: str, isbn: str | None = None):
        group = groups.setdefault(squash(entry["title"]), {
            "series_id": entry.get("id"), "title": entry["title"], "author": entry.get("author") or "",
            "numbers": [], "owned_already": [], "unnumbered": 0, "isbns": {}, "evidence": [], "confidence": 0.0,
        })
        if number is None:
            group["unnumbered"] += 1
        elif number in entry.get("owned", []):
            if number not in group["owned_already"]:
                group["owned_already"].append(number)
        elif number not in group["numbers"]:
            group["numbers"].append(number)
        if isbn and number is not None:
            group["isbns"][isbn] = number
        group["evidence"].append({"text": text, "number": number, "confidence": round(confidence, 2), "box": box, "source": source})

    unknown_codes = []
    for code in reading.barcodes:
        owner = next((s for s in library if code.isbn in s.get("isbns", {})), None)
        if owner:
            add(owner, owner["isbns"][code.isbn], 1.0, code.isbn, code.box, "codigo", code.isbn)
        else:
            unknown_codes.append({"isbn": code.isbn, "box": code.box})

    for guess in reading.guesses:
        found = find_title(guess.title, names)
        entry = found[0] if found else {"title": guess.title}
        add(entry, guess.number, guess.confidence, guess.title, guess.box, "vision")

    hits, rest = _spines(reading.lines, names)
    for line, entry, number, score in hits:
        add(entry, number, line.confidence * score / 100, line.text, line.box, "ocr")

    for group in groups.values():
        group["numbers"].sort()
        group["owned_already"].sort()
        group["confidence"] = round(sum(e["confidence"] for e in group["evidence"]) / len(group["evidence"]), 2)
    return {
        "proposals": sorted(groups.values(), key=lambda g: -g["confidence"]),
        "unknown_codes": unknown_codes,
        "unknown_text": [
            {"text": ln.text, "confidence": round(ln.confidence, 2), "box": ln.box}
            for ln in rest if len(squash(ln.text)) >= 4 and ln.confidence >= 0.6
        ],
    }
