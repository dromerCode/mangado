"""Ver las copias y volver a una. Se usa con ./restaurar.sh"""
from __future__ import annotations

import os
import sqlite3
import sys
from datetime import datetime

from .backups import KEEP, BackupError, Backups, _connect
from .main import data_folder


def main(args: list[str]) -> int:
    folder = data_folder()
    if not folder.is_dir():
        print(f"No existe la carpeta de datos {folder}")
        return 1
    keep = os.environ.get("MANGADO_COPIAS") or str(KEEP)
    if not keep.isdigit() or int(keep) < 1:
        print("MANGADO_COPIAS debe ser un entero positivo")
        return 1
    copies = Backups(folder, int(keep))
    print(f"Datos: {folder}")
    if not args:
        for path in copies.all():
            try:
                with _connect(path) as db:
                    series, = db.execute("SELECT count(*) FROM series WHERE deleted_at IS NULL").fetchone()
                    volumes, = db.execute("SELECT count(*) FROM volumes v JOIN series s ON s.id=v.series_id "
                                          "WHERE v.owned=1 AND s.deleted_at IS NULL").fetchone()
                what = f"{series} series, {volumes} tomos"
            except sqlite3.Error:
                what = "no se puede leer"
            print(f"  {path.name}   {datetime.fromtimestamp(path.stat().st_mtime):%d/%m/%Y %H:%M}   {what}")
        print("Para volver a una: ./restaurar.sh NOMBRE" if copies.all() else "Todavía no hay copias")
        return 0
    try:
        before = copies.restore(args[0])
    except (BackupError, OSError, sqlite3.Error) as error:
        print(f"No se ha restaurado nada. {error}")
        return 1
    print(f"Restaurada {args[0]}")
    if before:
        print(f"Lo que había está en {before}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
