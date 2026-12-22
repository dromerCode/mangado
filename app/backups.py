"""Copias de la base de datos dentro de la carpeta de datos (copias/) y vuelta atrás.

Una por día, la del último cambio de ese día. Si nada ha cambiado no se hace otra: así las N que se guardan son N días
distintos y una colección quieta no va empujando fuera las buenas. Las fotos sin confirmar no entran.
"""
from __future__ import annotations

import fcntl
import logging
import os
import re
import shutil
import sqlite3
import threading
from contextlib import closing
from datetime import datetime
from pathlib import Path

from .storage_paths import database, directory, private_file, regular

log = logging.getLogger("uvicorn.error")
KEEP = 14
EVERY = 3600  # segundos entre comprobaciones mientras está arrancada
DAILY = re.compile(r"mangado-\d{4}-\d{2}-\d{2}\.db")
SAFETY = re.compile(r"mangado-\d{8}-\d{6}-\d{6}-[a-z-]+\.db")  # la de antes de importar o restaurar


class BackupError(Exception):
    """Con un mensaje que se puede enseñar tal cual."""


def _connect(path: Path):
    database(path)
    return closing(sqlite3.connect(f"{path.resolve().as_uri()}?mode=ro", uri=True, timeout=10))


def check(path: Path) -> None:
    """Que se abra, esté sana y sea de MangaDõ."""
    try:
        with _connect(path) as db:
            if db.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                raise BackupError(f"{path.name} está dañada")
            if db.execute("PRAGMA foreign_key_check").fetchone() is not None:
                raise BackupError(f"{path.name} tiene referencias a datos que faltan")
            tables = {r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    except sqlite3.Error as error:
        raise BackupError(f"{path.name} no se puede leer: {error}") from error
    if not {"series", "volumes", "wishes", "meta", "photos"} <= tables:
        raise BackupError(f"{path.name} no es una base de datos de MangaDõ")


def _same(a: Path, b: Path) -> bool:
    try:
        with _connect(a) as x, _connect(b) as y:
            return list(x.iterdump()) == list(y.iterdump())
    except sqlite3.Error:
        return False


class Backups:
    def __init__(self, folder: Path, keep: int = KEEP):
        self.folder = Path(folder)
        self.db = self.folder / "mangado.db"
        self.dir = self.folder / "copias"
        self.keep = max(1, keep)
        self.error: str | None = None
        self._lock = threading.Lock()

    def _list(self, pattern) -> list[Path]:
        directory(self.folder)
        directory(self.dir)
        return sorted(p for p in self.dir.glob("mangado-*.db")
                      if pattern.fullmatch(p.name) and not p.is_symlink() and p.is_file())

    def daily(self) -> list[Path]:
        return self._list(DAILY)

    def all(self) -> list[Path]:
        return sorted(self.daily() + self._list(SAFETY), key=lambda p: p.stat().st_mtime, reverse=True)

    def _write(self, source: Path, target: Path) -> None:
        """Copia coherente aunque alguien esté escribiendo; solo ocupa su sitio cuando está entera y comprobada."""
        database(source)
        database(target)
        partial = target.with_name(f".{target.name}.a-medias")
        database(partial)
        partial.unlink(missing_ok=True)
        private_file(partial, create=True)
        try:
            with _connect(source) as src, closing(sqlite3.connect(partial)) as dst:
                src.backup(dst)
            check(partial)
            partial.chmod(0o600)
            with open(partial, "rb") as f:
                os.fsync(f.fileno())
            os.replace(partial, target)
        finally:
            partial.unlink(missing_ok=True)

    def _rotate(self, pattern) -> None:
        for old in self._list(pattern)[:-self.keep]:
            old.unlink()

    def today(self) -> Path | None:
        """La copia del día. None si no había nada nuevo. Si falla, las que había se quedan como estaban."""
        with self._lock:
            directory(self.folder)
            directory(self.dir, create=True)
            last = self.daily()[-1:]
            if last and _same(self.db, last[0]):
                return None
            target = self.dir / f"mangado-{datetime.now():%Y-%m-%d}.db"
            self._write(self.db, target)
            self._rotate(DAILY)
            return target

    def safety(self, reason: str) -> Path:
        """Una aparte, con hora y motivo, antes de algo que cambia mucho. Rota por su cuenta."""
        if not re.fullmatch(r"[a-z-]+", reason):
            raise BackupError("Motivo de copia no válido")
        with self._lock:
            directory(self.folder)
            directory(self.dir, create=True)
            target = self.dir / f"mangado-{datetime.now():%Y%m%d-%H%M%S-%f}-{reason}.db"
            self._write(self.db, target)
            self._rotate(SAFETY)
            return target

    def attempt(self) -> None:
        """La automática: un fallo (disco lleno, permisos) se cuenta en la pantalla de Datos, pero no tumba la app."""
        try:
            made = self.today()
            self.error = None
            if made:
                log.info("Copia de seguridad: %s", made)
        except (OSError, sqlite3.Error, BackupError) as error:
            self.error = "No se pudo completar la copia local. Revisa el almacenamiento."
            log.error("La copia de seguridad ha fallado: %s", error)

    def status(self) -> dict:
        daily = self.daily()
        at = datetime.fromtimestamp(daily[-1].stat().st_mtime).isoformat(timespec="seconds") if daily else None
        return {"last": at, "count": len(daily), "keep": self.keep, "error": self.error}

    # --- mientras la app está en marcha ---------------------------------------------------------------------------
    def in_use(self, exclusive: bool = False):
        """La app lo toma compartido y restaurar lo pide en exclusiva: nadie cambia la base con la app encendida."""
        directory(self.folder)
        lock = self.folder / ".en-uso"
        private_file(lock, create=True)
        handle = open(lock, "rb")
        try:
            fcntl.flock(handle, (fcntl.LOCK_EX if exclusive else fcntl.LOCK_SH) | fcntl.LOCK_NB)
        except OSError as error:
            handle.close()
            raise BackupError("MangaDõ está arrancada con estos datos. Apágala antes" if exclusive
                              else "Se está restaurando una copia. Prueba en un momento") from error
        return handle

    def loop(self, stop: threading.Event) -> None:
        while not stop.wait(EVERY):
            self.attempt()

    # --- volver atrás ---------------------------------------------------------------------------------------------
    def restore(self, name: str) -> Path | None:
        """Pone una copia en el sitio de la base. Antes guarda la actual (también si está rota) y devuelve dónde."""
        source = next((p for p in self.all() if p.name == name), None)
        if not source:
            raise BackupError(f"No hay ninguna copia llamada {name}")
        with self.in_use(exclusive=True):
            database(self.db)
            directory(self.folder / "fotos")
            check(source)
            fresh = self.folder / ".mangado.db.restaurando"
            self._write(source, fresh)  # primero esta: guardar la actual puede rotar justo la que se ha pedido
            try:
                before = None
                if self.db.exists():
                    try:
                        before = self.safety("antes-de-restaurar")
                    except (sqlite3.Error, BackupError):
                        before = self.dir / f"danada-{datetime.now():%Y%m%d-%H%M%S-%f}.db"  # no rota: por si se puede rescatar algo
                        with self.db.open("rb") as src, before.open("xb") as dst:
                            os.fchmod(dst.fileno(), 0o600)
                            shutil.copyfileobj(src, dst)
                with closing(sqlite3.connect(fresh)) as db, db:  # fotos sin confirmar que ya no tienen archivo
                    for (photo,) in db.execute("SELECT id FROM photos").fetchall():
                        if not re.fullmatch(r"[0-9a-f]{16}", photo):
                            raise BackupError("Identificador de foto no válido")
                        image = self.folder / "fotos" / f"{photo}.jpg"
                        regular(image)
                        if not image.exists():
                            db.execute("DELETE FROM photos WHERE id=?", (photo,))
                for tail in ("-journal", "-wal", "-shm"):  # restos de la base anterior: se aplicarían a la nueva
                    self.db.with_name(self.db.name + tail).unlink(missing_ok=True)
                os.replace(fresh, self.db)
            finally:
                fresh.unlink(missing_ok=True)
        return before
