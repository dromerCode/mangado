"""Reglas de la colección. Funciones puras: ni base de datos, ni web, ni reloj (la fecha siempre entra como argumento)."""
from __future__ import annotations

import re
from collections import Counter
from datetime import date

MAX_NUMBER = 999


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


def format_numbers(numbers) -> str:
    """[1, 2, 3, 5] → «1-3, 5»."""
    runs: list[list[int]] = []
    for n in sorted(set(numbers)):
        if runs and n == runs[-1][1] + 1:
            runs[-1][1] = n
        else:
            runs.append([n, n])
    return ", ".join(str(a) if a == b else f"{a}-{b}" for a, b in runs)


def valid_isbn(code: str) -> bool:
    digits = re.sub(r"[\s-]", "", code or "")
    if not re.fullmatch(r"97[89]\d{10}", digits):
        return False
    return sum(int(d) * (3 if i % 2 else 1) for i, d in enumerate(digits)) % 10 == 0


def summarize(series: dict, today: date) -> dict:
    """Qué tienes, qué te falta y qué viene. `series["volumes"]`: number, owned, release_date (ISO o None)."""
    iso = today.isoformat()
    volumes = series["volumes"]
    owned = sorted(v["number"] for v in volumes if v["owned"])
    pending = [v for v in volumes if not v["owned"] and v["release_date"]]
    upcoming = sorted((v for v in pending if v["release_date"] > iso), key=lambda v: (v["release_date"], v["number"]))
    released = [v["number"] for v in pending if v["release_date"] <= iso]
    # Lo publicado avanza solo: si tienes el 9 o ya pasó la fecha del 9, hay al menos 9.
    published = max([series["published"] or 0, *owned, *released])
    ahead = {v["number"] for v in upcoming}
    have = set(owned)
    missing = [n for n in range(1, published + 1) if n not in have and n not in ahead]
    return {
        "owned": owned,
        "missing": missing,
        "upcoming": [v["number"] for v in upcoming],
        "published": published,
        "up_to_date": bool(owned) and not missing,
        "complete": bool(owned) and not missing and not upcoming and series["status"] == "completa",
    }


def notices(collection: list[dict], today: date) -> list[dict]:
    """Tomos de series que sigues que ya han salido, no tienes y no has descartado."""
    iso = today.isoformat()
    out = [
        {"series_id": s["id"], "title": s["title"], "number": v["number"], "release_date": v["release_date"]}
        for s in collection if s["follow"]
        for v in s["volumes"]
        if not v["owned"] and not v["dismissed"] and v["release_date"] and v["release_date"] <= iso
    ]
    return sorted(out, key=lambda n: (n["release_date"], n["title"]), reverse=True)


def stats(collection: list[dict], today: date) -> dict:
    """Totales. El gasto sale solo de los tomos con precio apuntado, y se dice de cuántos."""
    owned = [(s, v) for s in collection for v in s["volumes"] if v["owned"]]
    prices = [v["price"] for _, v in owned if v["price"] is not None]
    summaries = [summarize(s, today) for s in collection]
    months: list[str] = []
    year, month = today.year, today.month
    for _ in range(12):
        months.append(f"{year}-{month:02d}")
        year, month = (year, month - 1) if month > 1 else (year - 1, 12)
    by_month = Counter(v["acquired_on"][:7] for _, v in owned if v["acquired_on"])

    def ranking(key: str) -> list[dict]:
        counts = Counter(s[key] or "Sin apuntar" for s, _ in owned)
        return [{"label": k, "count": n} for k, n in sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))]

    return {
        "volumes": len(owned),
        "series": len(collection),
        "complete": sum(x["complete"] for x in summaries),
        "missing": sum(len(x["missing"]) for x in summaries),
        "spent": round(sum(prices), 2),
        "priced": len(prices),
        "by_publisher": ranking("publisher"),
        "by_location": ranking("location"),
        "by_month": [{"month": m, "count": by_month.get(m, 0)} for m in reversed(months)],
        "undated": sum(1 for _, v in owned if not v["acquired_on"]),
    }
