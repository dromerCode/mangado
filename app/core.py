"""Reglas de la colección. Funciones puras: ni base de datos, ni web, ni reloj."""
from __future__ import annotations

import re
import unicodedata

MAX_NUMBER = 999


def squash(text: str) -> str:
    """Sin acentos, mayúsculas, espacios ni signos: para saber si dos títulos son el mismo."""
    plain = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]", "", plain)


def parse_numbers(text: str) -> list[int]:
    """«1-12, 14» → [1..12, 14]. Lanza ValueError con un mensaje que se puede enseñar tal cual."""
    found: set[int] = set()
    for part in re.split(r"[,;\s]+", re.sub(r"\s*[-–—]\s*", "-", text.strip())):
        if not part:
            continue
        match = re.fullmatch(r"(\d{1,3})(?:-(\d{1,3}))?", part)
        if not match:
            raise ValueError(f"No entiendo «{part}». Escribe algo como 1-12, 14")
        first = int(match[1])
        last = int(match[2]) if match[2] else first
        if last < first:
            raise ValueError(f"El rango «{part}» está al revés")
        found.update(range(first, last + 1))
    return sorted(found)


def valid_isbn(code: str) -> bool:
    digits = re.sub(r"[\s-]", "", code or "")
    if not re.fullmatch(r"97[89]\d{10}", digits):
        return False
    return sum(int(d) * (3 if i % 2 else 1) for i, d in enumerate(digits)) % 10 == 0


def summarize(series: dict) -> dict:
    """Qué tienes y qué quieres. Un hueco (tienes el 4 y no el 3) se quiere solo, salvo que lo hayas quitado o no completes la serie."""
    volumes = series["volumes"]
    owned = sorted(v["number"] for v in volumes if v["owned"])
    have, dropped = set(owned), {v["number"] for v in volumes if v["dismissed"]}
    gaps = [n for n in range(1, max(owned, default=0)) if n not in have and n not in dropped] if series["follow"] else []
    marked = {v["number"] for v in volumes if v["wanted"] and not v["owned"]}
    return {"owned": owned, "wanted": sorted(marked.union(gaps)), "gaps": gaps}
