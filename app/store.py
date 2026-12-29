"""SQLite. Un archivo en data/, sin servidor. Lo borrado se marca (deleted_at) para poder deshacer."""
from __future__ import annotations

import json
import logging
import os
import sqlite3
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path

from . import core
from .storage_paths import database, directory, private_file

log = logging.getLogger("uvicorn.error")
SCHEMA = """
CREATE TABLE IF NOT EXISTS series (
  id INTEGER PRIMARY KEY, title TEXT NOT NULL, alt TEXT NOT NULL DEFAULT '[]', author TEXT NOT NULL DEFAULT '',
  published INTEGER, created_at TEXT NOT NULL, deleted_at TEXT
);
CREATE TABLE IF NOT EXISTS volumes (
  series_id INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE, number INTEGER NOT NULL,
  owned INTEGER NOT NULL DEFAULT 0, wanted INTEGER NOT NULL DEFAULT 0,
  isbn TEXT UNIQUE, PRIMARY KEY (series_id, number)
);
CREATE TABLE IF NOT EXISTS cover_sources (
  series_id INTEGER PRIMARY KEY REFERENCES series(id) ON DELETE CASCADE, source_id TEXT, original TEXT NOT NULL DEFAULT '',
  origin_lang TEXT NOT NULL DEFAULT 'ja', lang TEXT, state TEXT NOT NULL CHECK (state IN ('lista','dudosa','ninguna')),
  manual INTEGER NOT NULL DEFAULT 0, query TEXT NOT NULL DEFAULT '', absent TEXT NOT NULL DEFAULT '[]', checked_at TEXT, last INTEGER
);
CREATE TABLE IF NOT EXISTS covers (
  series_id INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE, number INTEGER NOT NULL, own INTEGER NOT NULL,
  image TEXT NOT NULL, ratio REAL NOT NULL, color TEXT NOT NULL, PRIMARY KEY (series_id, number, own)
);
"""


def now() -> str:
    return datetime.now().isoformat(timespec="seconds")


class Store:
    def __init__(self, folder: Path):
        self.folder = Path(folder)
        directory(self.folder, create=True)
        self._close()
        copies = self.folder / "copias"
        directory(copies)
        if copies.exists():
            if copies.stat().st_mode & 0o077:
                copies.chmod(0o700)
            for path in copies.glob("*.db"):
                private_file(path)
        self.path = self.folder / "mangado.db"
        database(self.path)
        if not (self.path.exists() and self.path.stat().st_size) and any((self.folder / "copias").glob("mangado-*.db")):
            # Seguir crearía una colección vacía encima de una que se ha perdido
            raise SystemExit(f"Falta {self.path}, pero hay copias. Mira cuáles con ./restaurar.sh")
        private_file(self.path, create=True)
        with self.open() as db:
            db.executescript(SCHEMA)
            for table, column in (("series", "published"), ("cover_sources", "last")):  # cuántos tomos dices que hay y cuántos van en Japón
                if column not in {row["name"] for row in db.execute(f"PRAGMA table_info({table})")}:
                    db.execute(f"ALTER TABLE {table} ADD COLUMN {column} INTEGER")
            # Las bases de antes de la versión simple traen más columnas y tablas: se quedan, pero no se miran.
            if "wanted" not in {row["name"] for row in db.execute("PRAGMA table_info(volumes)")}:
                db.execute("ALTER TABLE volumes ADD COLUMN wanted INTEGER NOT NULL DEFAULT 0")
                if "demo" in {row["name"] for row in db.execute("PRAGMA table_info(series)")}:
                    db.execute("UPDATE series SET deleted_at=? WHERE demo=1 AND deleted_at IS NULL", (now(),))  # el ejemplo no es tuyo

    def _close(self) -> None:
        """La carpeta de la colección es solo de quien la arranca. Si la has hecho tú con mkdir, se cierra aquí."""
        foreign = f"No puedo usar {self.folder}. Tiene que ser tuya: sudo chown {os.getuid()} {self.folder}"
        if not os.access(self.folder, os.R_OK | os.W_OK | os.X_OK):
            raise SystemExit(foreign)
        if not self.folder.stat().st_mode & 0o077:
            return
        if any(self.folder.iterdir()) and not (self.folder / "mangado.db").exists():  # cerrarla dejaría fuera a quien la use
            raise SystemExit(f"{self.folder} ya tiene otras cosas dentro. Usa una carpeta solo para MangaDõ")
        try:
            self.folder.chmod(0o700)
        except PermissionError:
            raise SystemExit(foreign) from None
        if self.folder.stat().st_mode & 0o077:  # discos de Windows o de red: dicen que sí, pero no guardan permisos
            log.warning("%s puede abrirla más gente de este equipo", self.folder)

    @contextmanager
    def open(self):
        """Una transacción por petición: o entra todo o no entra nada."""
        database(self.path)
        db = sqlite3.connect(self.path, timeout=10)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys=ON")
        try:
            with db:
                yield db
        finally:
            db.close()


def collection(db) -> list[dict]:
    volumes: dict[int, list] = {}
    for row in db.execute("SELECT series_id, number, owned, wanted, isbn FROM volumes ORDER BY number"):
        volumes.setdefault(row["series_id"], []).append({k: row[k] for k in row.keys() if k != "series_id"})
    rows = db.execute(
        "SELECT s.id, s.title, s.alt, s.author, s.published, s.created_at, c.last FROM series s "
        "LEFT JOIN cover_sources c ON c.series_id = s.id WHERE s.deleted_at IS NULL ORDER BY s.id")
    return [{**dict(row), "alt": json.loads(row["alt"]), "volumes": volumes.get(row["id"], [])} for row in sorted(rows, key=lambda r: core.shelf_order(r["title"]))]


# estado: owned, wanted
STATES = {"tengo": (1, 0), "quiero": (0, 1), "nada": (0, 0)}


def mark(db, series_id: int, numbers, state: str) -> None:
    """Un tomo se tiene, se quiere o nada."""
    db.executemany("INSERT INTO volumes (series_id, number, owned, wanted) VALUES (?,?,?,?) ON CONFLICT(series_id, number) "
                   "DO UPDATE SET owned=excluded.owned, wanted=excluded.wanted",
                   [(series_id, n, *STATES[state]) for n in numbers])


def add_series(db, title: str, *, author="", alt=(), published=None, created_at=None) -> int:
    return db.execute("INSERT INTO series (title, alt, author, published, created_at) VALUES (?,?,?,?,?)",
                      (title, json.dumps(list(alt), ensure_ascii=False), author, published, created_at or now())).lastrowid
