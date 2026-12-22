"""Instantánea simulada de una sola instancia. No hay cliente de red."""
from collections import Counter, defaultdict
import json
import re
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field

from . import core, store
from .match import squash

Identifier = Annotated[int, Field(strict=True, gt=0, le=2**31 - 1)]
Number = Annotated[int, Field(strict=True, ge=1, le=core.MAX_NUMBER)]


class Digital(BaseModel):
    id: Identifier
    numbers: list[Number] = Field(min_length=1, max_length=core.MAX_NUMBER)


class SourceSeries(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    id: Identifier
    name: str = Field(min_length=1, max_length=200)
    volumes: list[dict] = Field(max_length=5000)


class Snapshot(BaseModel):
    series: list[SourceSeries] = Field(min_length=1, max_length=5000)


def number(volume):
    if volume.get("isSpecial"):
        return None
    values = [volume[k] for k in ("number", "minNumber", "maxNumber") if k in volume]
    if not values or ("minNumber" in volume) != ("maxNumber" in volume):
        return None
    parsed = set()
    for value in values:
        text = str(value).strip()
        if not re.fullmatch(r"[0-9]{1,6}(?:\.0+)?", text):
            return None
        parsed.add(int(text.split(".")[0]))
    if len(parsed) == 1 and 1 <= min(parsed) <= core.MAX_NUMBER:
        return parsed.pop()
    return None


def key(name):
    return squash(name) or name.lower()


def preview(db, snapshot):
    names = defaultdict(set)
    local, linked = {}, {}
    for item in store.collection(db):
        sid = item["id"]
        local[sid] = item
        for title in [item["title"], *item["alt"]]:
            names[key(title)].add(sid)
        if item.get("kavita"):
            linked[item["kavita"]["id"]] = sid

    ids = Counter(s.id for s in snapshot.series)
    titles = Counter(key(s.name) for s in snapshot.series)
    targets = [names[key(s.name)] | ({linked[s.id]} if s.id in linked else set()) for s in snapshot.series]
    counts = Counter(sid for group in targets for sid in group)
    rows = []
    for source, matches in zip(snapshot.series, targets):
        sid = next(iter(matches)) if len(matches) == 1 else None
        item = local.get(sid, {})
        digital = item.get("kavita") or {}
        values = [number(v) for v in source.volumes]
        valid = set(values) - {None}
        known = set(digital.get("numbers", []))
        reason = ""
        if ids[source.id] > 1 or titles[key(source.name)] > 1 or len(matches) > 1 or counts[sid] > 1:
            reason = "Identificador o título ambiguo"
        elif item.get("demo"):
            reason = "Coincide con una serie de ejemplo"
        elif digital and digital["id"] != source.id:
            reason = "La serie ya tiene otro identificador de Kavita"
        elif not valid:
            reason = "Sin tomos enteros reconocibles"
        rows.append(dict(id=source.id, name=source.name, target=sid, title=item.get("title"),
                         add=[] if reason else sorted(valid - known), existing=sorted(valid & known),
                         ignored=len(values) - len(valid), reason=reason))
    return rows


def apply(db, rows):
    added = 0
    for row in rows:
        if not row["add"]:
            continue
        sid = row["target"] or store.add_series(db, row["name"], follow=False)
        old = db.execute("SELECT numbers FROM kavita WHERE series_id=?", (sid,)).fetchone()
        numbers = sorted(set(json.loads(old[0]) if old else []) | set(row["add"]))
        db.execute("INSERT INTO kavita VALUES (?,?,?) ON CONFLICT(series_id) DO UPDATE SET numbers=excluded.numbers",
                   (sid, row["id"], json.dumps(numbers)))
        added += len(row["add"])
    return {"added": added}
