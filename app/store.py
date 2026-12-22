"""SQLite. Un archivo en data/, sin servidor. Lo borrado se marca (deleted_at) para poder deshacer."""
from __future__ import annotations

import json
import random
import sqlite3
from contextlib import contextmanager
from datetime import date, datetime, timedelta
from pathlib import Path

from .storage_paths import database, directory, private_file

SCHEMA = """
CREATE TABLE IF NOT EXISTS series (
  id INTEGER PRIMARY KEY, title TEXT NOT NULL, alt TEXT NOT NULL DEFAULT '[]', author TEXT NOT NULL DEFAULT '',
  publisher TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'abierta' CHECK (status IN ('abierta','completa','pausada')),
  published INTEGER, follow INTEGER NOT NULL DEFAULT 1, location TEXT NOT NULL DEFAULT '', look TEXT NOT NULL DEFAULT '{}',
  demo INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, deleted_at TEXT
);
CREATE TABLE IF NOT EXISTS volumes (
  series_id INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE, number INTEGER NOT NULL,
  owned INTEGER NOT NULL DEFAULT 0, isbn TEXT UNIQUE, price REAL, acquired_on TEXT, release_date TEXT,
  dismissed INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (series_id, number)
);
CREATE TABLE IF NOT EXISTS reading (
  series_id INTEGER NOT NULL, number INTEGER NOT NULL,
  progress TEXT NOT NULL CHECK (progress IN ('leyendo','leido')),
  finished_on TEXT CHECK (finished_on IS NULL OR progress='leido'),
  PRIMARY KEY (series_id, number),
  FOREIGN KEY (series_id, number) REFERENCES volumes(series_id, number) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS kavita (
  series_id INTEGER PRIMARY KEY REFERENCES series(id) ON DELETE CASCADE,
  source_id INTEGER NOT NULL, numbers TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS loans (
  series_id INTEGER NOT NULL, number INTEGER NOT NULL, borrower TEXT NOT NULL, lent_on TEXT NOT NULL,
  PRIMARY KEY (series_id, number),
  FOREIGN KEY (series_id, number) REFERENCES volumes(series_id, number) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS wishes (
  id INTEGER PRIMARY KEY, title TEXT NOT NULL, series_id INTEGER REFERENCES series(id) ON DELETE SET NULL, number INTEGER,
  target_price REAL, seen_price REAL, seen_where TEXT NOT NULL DEFAULT '', demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL, deleted_at TEXT
);
CREATE TABLE IF NOT EXISTS photos (
  id TEXT PRIMARY KEY, created_at TEXT NOT NULL, recognizer TEXT NOT NULL, result TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS cover_sources (
  series_id INTEGER PRIMARY KEY REFERENCES series(id) ON DELETE CASCADE, source_id TEXT, original TEXT NOT NULL DEFAULT '',
  origin_lang TEXT NOT NULL DEFAULT 'ja', lang TEXT, state TEXT NOT NULL CHECK (state IN ('lista','dudosa','ninguna')),
  manual INTEGER NOT NULL DEFAULT 0, query TEXT NOT NULL DEFAULT '', absent TEXT NOT NULL DEFAULT '[]', checked_at TEXT
);
CREATE TABLE IF NOT EXISTS covers (
  series_id INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE, number INTEGER NOT NULL, own INTEGER NOT NULL,
  image TEXT NOT NULL, ratio REAL NOT NULL, color TEXT NOT NULL, PRIMARY KEY (series_id, number, own)
);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
"""


def now() -> str:
    return datetime.now().isoformat(timespec="seconds")


class ActiveLoan(Exception):
    pass


class Store:
    def __init__(self, folder: Path):
        self.folder = Path(folder)
        self.photos = self.folder / "fotos"
        directory(self.folder, create=True)
        if self.folder.stat().st_mode & 0o077:
            raise OSError("Usa una carpeta de datos privada con permisos 0700")
        directory(self.photos, create=True)
        directory(self.folder / "copias")
        for folder in (self.photos, self.folder / "copias"):
            if folder.exists():
                if folder.stat().st_mode & 0o077:
                    folder.chmod(0o700)
                for path in folder.glob("*.jpg" if folder == self.photos else "*.db"):
                    private_file(path)
        self.path = self.folder / "mangado.db"
        database(self.path)
        if not (self.path.exists() and self.path.stat().st_size) and any((self.folder / "copias").glob("mangado-*.db")):
            # Seguir crearía una colección vacía encima de una que se ha perdido
            raise SystemExit(f"Falta {self.path}, pero hay copias. Mira cuáles con ./restaurar.sh")
        private_file(self.path, create=True)
        with self.open() as db:
            db.executescript(SCHEMA)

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
    digital = {sid: {"id": source, "numbers": json.loads(nums)}
               for sid, source, nums in db.execute("SELECT * FROM kavita")}
    volumes: dict[int, list] = {}
    for row in db.execute(
        "SELECT v.*, borrower, lent_on, COALESCE(progress, 'sin_leer') AS progress, finished_on "
        "FROM volumes v LEFT JOIN loans USING(series_id, number) "
        "LEFT JOIN reading USING(series_id, number) ORDER BY number"
    ):
        volumes.setdefault(row["series_id"], []).append(dict(row))
    out = []
    for row in db.execute("SELECT * FROM series WHERE deleted_at IS NULL ORDER BY title COLLATE NOCASE"):
        item = dict(row)
        item["alt"], item["look"] = json.loads(item["alt"]), json.loads(item["look"])
        if row["id"] in digital:
            item["kavita"] = digital[row["id"]]
        item["volumes"] = volumes.get(row["id"], [])
        out.append(item)
    return out


def wishes(db) -> list[dict]:
    return [dict(r) for r in db.execute("SELECT * FROM wishes WHERE deleted_at IS NULL ORDER BY created_at DESC, id DESC")]


def set_owned(db, series_id: int, numbers, owned: bool, acquired_on: str | None = None) -> None:
    """Marca tomos. No pisa la fecha ni el precio de uno que ya tenías. Al tenerlo, su deseo se cumple."""
    for n in numbers:
        if owned:
            db.execute(
                "INSERT INTO volumes (series_id, number, owned, acquired_on) VALUES (?,?,1,?) ON CONFLICT(series_id, number) "
                "DO UPDATE SET owned=1, acquired_on=CASE WHEN owned=1 THEN acquired_on ELSE excluded.acquired_on END",
                (series_id, n, acquired_on))
            db.execute("UPDATE wishes SET deleted_at=? WHERE series_id=? AND number=? AND deleted_at IS NULL", (now(), series_id, n))
        else:
            if db.execute("SELECT 1 FROM loans WHERE series_id=? AND number=?", (series_id, n)).fetchone():
                raise ActiveLoan()
            db.execute("UPDATE volumes SET owned=0 WHERE series_id=? AND number=?", (series_id, n))


def add_series(db, title: str, *, author="", publisher="", location="", published=None, status="abierta", follow=True,
               alt=(), look=None, demo=False) -> int:
    return db.execute(
        "INSERT INTO series (title, alt, author, publisher, location, published, status, follow, look, demo, created_at) "
        "VALUES (?,?,?,?,?,?,?,?,?,?,?)",
        (title, json.dumps(list(alt), ensure_ascii=False), author, publisher, location, published, status, int(follow),
         json.dumps(look or {}), int(demo), now())).lastrowid


def clear_demo(db) -> None:
    for table in ("series", "wishes"):
        db.execute(f"UPDATE {table} SET deleted_at=? WHERE demo=1 AND deleted_at IS NULL", (now(),))


# Datos inventados para enseñar la app. Los tomos publicados, fechas, precios y editoriales NO son datos reales.
DEMO = [
    # título, autor, sello, sitio, publicados, estado, tengo, look
    ("Frieren", "Kanehito Yamada y Tsukasa Abe", "Sello A", "Salón", 11, "abierta", "1-8, 10", {"color": 7, "motif": "luna", "font": 1}),
    ("Chainsaw Man", "Tatsuki Fujimoto", "Sello A", "Salón", 17, "abierta", "1-12, 14-16", {"color": 1, "motif": "rayos", "font": 0}),
    ("Witch Hat Atelier", "Kamome Shirahama", "Sello B", "Salón", 12, "abierta", "1-12", {"color": 5, "motif": "olas", "font": 3}),
    ("Akira", "Katsuhiro Otomo", "Sello A", "Salón", 6, "completa", "1-6", {"color": 0, "motif": "sol", "font": 0}),
    ("Yotsuba", "Kiyohiko Azuma", "Sello C", "Salón", 15, "pausada", "1-9, 13", {"color": 3, "motif": "nubes", "font": 2}),
    ("Vinland Saga", "Makoto Yukimura", "Sello C", "Cuarto", 26, "abierta", "1-19", {"color": 8, "motif": "montes", "font": 1}),
    ("Dandadan", "Yukinobu Tatsu", "Sello C", "Cuarto", 14, "abierta", "1-7, 9", {"color": 2, "motif": "puntos", "font": 4}),
    ("Nana", "Ai Yazawa", "Sello A", "Cuarto", 21, "pausada", "1-21", {"color": 9, "motif": "petalos", "font": 3}),
    ("Slam Dunk", "Takehiko Inoue", "Sello D", "Caja del trastero", 20, "completa", "1-20", {"color": 11, "motif": "sol", "font": 4}),
    ("Mushishi", "Yuki Urushibara", "Sello B", "Caja del trastero", 10, "completa", "1-4", {"color": 4, "motif": "olas", "font": 5}),
]


def seed_demo(db, today: date) -> None:
    from .core import parse_numbers
    rnd = random.Random(7)
    ids = {}
    for title, author, publisher, location, published, status, numbers, look in DEMO:
        sid = ids[title] = add_series(db, title, author=author, publisher=publisher, location=location, published=published,
                                      status=status, look=look, demo=True)
        for n in parse_numbers(numbers):
            set_owned(db, sid, [n], True, (today - timedelta(days=rnd.randrange(5, 500))).isoformat())
            if rnd.random() < 0.7:
                db.execute("UPDATE volumes SET price=? WHERE series_id=? AND number=?", (rnd.choice([8.5, 9, 9.95, 12]), sid, n))
    for title, number, days in [("Frieren", 12, 24), ("Chainsaw Man", 18, 51), ("Witch Hat Atelier", 13, 9),
                                ("Vinland Saga", 27, 80), ("Dandadan", 14, -4), ("Chainsaw Man", 17, -12)]:
        db.execute("INSERT INTO volumes (series_id, number, release_date) VALUES (?,?,?)",
                   (ids[title], number, (today + timedelta(days=days)).isoformat()))
    for title, series, number, target, seen, where in [
        ("Akira, edición de coleccionista", None, None, 120, 149, "Librería de ejemplo"),
        ("Frieren", "Frieren", 9, 8, 7.5, "Segunda mano"),
        ("Dandadan", "Dandadan", 8, 9, None, ""),
    ]:
        db.execute("INSERT INTO wishes (title, series_id, number, target_price, seen_price, seen_where, demo, created_at) VALUES (?,?,?,?,?,?,1,?)",
                   (title, ids.get(series), number, target, seen, where, now()))
