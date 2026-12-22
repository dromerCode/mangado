"""Comprobaciones comunes para los archivos privados de MangaDõ."""
import os
import stat
from pathlib import Path


def directory(path: Path, *, create=False):
    if path.is_symlink():
        raise OSError("La carpeta de datos no admite enlaces")
    if create:
        path.mkdir(mode=0o700, parents=True, exist_ok=True)
    if path.exists() and not path.is_dir():
        raise OSError("Se esperaba una carpeta de datos")


def regular(path: Path):
    try:
        info = path.lstat()
    except FileNotFoundError:
        return
    if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
        raise OSError("Se esperaba un archivo privado sin enlaces")


def private_file(path: Path, *, create=False):
    regular(path)
    flags = os.O_RDONLY | os.O_NOFOLLOW
    fd = os.open(path, flags | (os.O_CREAT if create else 0), 0o600)
    try:
        if stat.S_IMODE(os.fstat(fd).st_mode) != 0o600:
            os.fchmod(fd, 0o600)
    finally:
        os.close(fd)


def database(path: Path):
    directory(path.parent)
    for suffix in ("", "-journal", "-wal", "-shm"):
        regular(path.with_name(path.name + suffix))
