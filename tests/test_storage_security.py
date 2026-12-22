"""Pruebas locales. Todos los ficheros, incluidos los de control, se crean en tmp_path."""
import io
from pathlib import Path
from stat import S_IMODE

import pytest
from fastapi.testclient import TestClient
from PIL import Image, PngImagePlugin

from app import main
from app.backups import Backups, BackupError
from tests.test_api import photo
from tests.test_data import client


def test_private_modes_and_name(tmp_path):
    folder = tmp_path / "data"
    with client(folder) as api:
        raw = photo()["foto"][1]
        r = api.post("/api/fotos", files={"foto": ("../otro.jpg", raw, "image/jpeg")})
        assert r.status_code == 201
        saved = folder / "fotos" / (r.json()["id"] + ".jpg")
        assert saved.exists() and not (folder / "otro.jpg").exists()
        assert api.post("/api/copias").is_success
        for path in [folder, folder / "fotos", folder / "copias"]:
            assert S_IMODE(path.stat().st_mode) == 0o700
        files = [saved, folder / "mangado.db", folder / ".en-uso", *Backups(folder).daily()]
        assert len(files) > 3
        for path in files:
            assert S_IMODE(path.stat().st_mode) == 0o600
    for path in files:
        path.chmod(0o644)
    with client(folder):
        assert all(S_IMODE(path.stat().st_mode) == 0o600 for path in files)


def test_photo_types_limits(tmp_path, monkeypatch):
    jpeg = photo()["foto"][1]
    with client(tmp_path) as api:
        assert api.post("/api/fotos", content=jpeg).status_code == 415
        for mime in ["text/plain", "image/png"]:
            assert api.post("/api/fotos", files={"foto": ("a.jpg", jpeg, mime)}).status_code == 415
        monkeypatch.setattr(main, "MAX_PIXELS", 100)
        r = api.post("/api/fotos", files=photo())
        assert r.status_code == 413 and "megapíxeles" in r.text
        monkeypatch.setattr(main, "MAX_PHOTO", 100)
        assert api.post("/api/fotos", files=photo()).status_code == 413
        assert not list((tmp_path / "fotos").iterdir())


def test_photo_metadata_removed(tmp_path):
    exif = Image.Exif()
    exif[0x010F] = "MARCA-EXIF"
    exif[0x0112] = 6  # girada: se endereza y la etiqueta sobra
    exif.get_ifd(0x8825)[1] = "N"
    text = PngImagePlugin.PngInfo()
    text.add_text("Comment", "MARCA-TEXTO")
    extras = {"JPEG": {"comment": b"MARCA-TEXTO", "xmp": b"MARCA-XMP", "icc_profile": b"MARCA-ICC"},
              "PNG": {"pnginfo": text}, "WEBP": {"xmp": b"MARCA-XMP"}}
    with client(tmp_path) as api:
        for kind, extra in extras.items():
            raw = io.BytesIO()
            Image.new("RGB", (300, 200), "white").save(raw, kind, exif=exif, **extra)
            assert b"MARCA" in raw.getvalue()
            r = api.post("/api/fotos", files={"foto": ("a", raw.getvalue(), Image.MIME[kind])})
            saved = api.get(f"/api/fotos/{r.json()['id']}/imagen").content
            image = Image.open(io.BytesIO(saved))
            assert image.size == (200, 300) and not image.getexif() and b"MARCA" not in saved


def test_phone_jpeg_with_second_image(tmp_path):
    raw = io.BytesIO()
    Image.new("RGB", (300, 200), "white").save(raw, "MPO", save_all=True, append_images=[Image.new("RGB", (100, 60), "red")])
    with client(tmp_path) as api:
        r = api.post("/api/fotos", files={"foto": ("a.jpg", raw.getvalue(), "image/jpeg")})
        assert r.status_code == 201
        image = Image.open(io.BytesIO(api.get(f"/api/fotos/{r.json()['id']}/imagen").content))
        assert (image.format, image.size) == ("JPEG", (300, 200))


def test_failed_photo_leaves_nothing(tmp_path, monkeypatch):
    raw = photo()["foto"][1]

    def full(self, target, *args, **kwargs):
        target.write(b"x")
        raise OSError(28, "No space left on device")
    with client(tmp_path) as api:
        monkeypatch.setattr(Image.Image, "save", full)
        assert api.post("/api/fotos", files={"foto": ("a.jpg", raw, "image/jpeg")}).status_code == 503
        assert not list((tmp_path / "fotos").iterdir()) and not api.get("/api/estado").json()["photos"]


def test_tailscale_serve_origin(tmp_path):
    """Lo que llega por Serve: host de Tailscale con puerto y X-Forwarded-Proto, que uvicorn pasa a scheme."""
    name = "casa.example.ts.net"
    app = main.create_app(tmp_path / "data", demo=False, hosts=[name])
    with TestClient(app, base_url=f"https://{name}:9443") as api:
        def wish(origin, site):
            return api.post("/api/deseos", json={"title": "x"}, headers={"Origin": origin, "Sec-Fetch-Site": site}).status_code
        assert wish(f"https://{name}:9443", "same-origin") == 201
        assert wish(f"https://{name}:8443", "same-site") == 403  # otra app de la misma máquina
        assert wish(f"https://{name}:8443", "none") == 403
        assert wish("https://otra.example", "cross-site") == 403


def test_deploy_stays_local():
    """El despliegue solo escucha en localhost y lleva la hora de casa: las fechas de hoy dependen de ella."""
    folder = main.ROOT / "despliegue"
    compose, docker = (folder / "docker-compose.yml").read_text(), (folder / "Dockerfile").read_text()
    assert '"--host","127.0.0.1"' in docker and "0.0.0.0" not in docker + compose
    assert "TZ: Europe/Madrid" in compose and "privileged: true" not in compose
    assert "MANGADO_DATA=/DATA/AppData/mangado/data\n" in (main.ROOT / "mangado.env.ejemplo").read_text()


def test_json_and_headers(tmp_path, monkeypatch):
    monkeypatch.setattr(main, "MAX_IMPORT", 128)
    with client(tmp_path) as api:
        for path in ["/api/importar", "/api/inicio", "/api/kavita/preview", "/api/kavita/apply"]:
            r = api.post(path, content=b"{}", headers={"Content-Type": "text/plain"})
            assert r.status_code == 415
            assert r.headers["x-content-type-options"] == "nosniff"
            assert "set-cookie" not in r.headers
        for body in [b" " * 129, iter([b" " * 64, b" " * 65])]:
            r = api.post("/api/importar", content=body, headers={"Content-Type": "application/json"})
            assert r.status_code == 413
        for version in [True, "3", 3, 0]:
            assert api.post("/api/importar", json={"version":version, "series":[], "wishes":[]}).status_code == 422
        assert api.get("/", headers={"host":"localhost:99999"}).status_code == 421
        assert api.get("/", headers={"host":"otra@localhost"}).status_code == 421
        assert api.get("/", headers={"content-length":"mal"}).status_code == 400
        r = api.post("/api/importar", json=[str(tmp_path)])
        assert r.status_code == 422 and str(tmp_path) not in r.text
        assert not api.get("/api/estado").json()["series"]


@pytest.mark.parametrize("name", ["fotos", "copias", "mangado.db", "mangado.db-wal", ".en-uso"])
def test_storage_links(tmp_path, name):
    folder = tmp_path / "data"
    folder.mkdir(mode=0o700)
    target = tmp_path / "control"
    target.write_bytes(b"control")
    (folder / name).symlink_to(target)
    with pytest.raises(OSError):
        with client(folder):
            pass
    assert target.read_bytes() == b"control"


def test_reject_public_or_shared_folder(tmp_path):
    with pytest.raises(ValueError):
        main.create_app(main.ROOT / "web" / "data")
    shared = tmp_path / "shared"
    shared.mkdir()
    shared.chmod(0o755)
    with pytest.raises(OSError):
        main.create_app(shared)
    assert not list(shared.iterdir())


def test_photo_and_backup_isolation(tmp_path):
    folder = tmp_path / "data"
    control = tmp_path / "control"
    control.write_bytes(b"control")
    with client(folder) as api:
        pid = api.post("/api/fotos", files=photo()).json()["id"]
        path = folder / "fotos" / (pid + ".jpg")
        path.rename(tmp_path / "original.jpg")
        path.symlink_to(control)
        r = api.get(f"/api/fotos/{pid}/imagen")
        assert r.status_code == 503 and str(tmp_path) not in r.text
        assert api.delete(f"/api/fotos/{pid}").status_code == 503
        orphan = folder / "fotos" / ("a" * 16 + ".jpg")
        orphan.write_bytes(b"control")
        assert api.delete("/api/fotos/" + orphan.stem).status_code == 404
        assert api.get("/api/fotos/" + orphan.stem + "/imagen").status_code == 404
        assert orphan.exists()
        copies = Backups(folder)
        linked = copies.dir / "mangado-2000-01-01.db"
        linked.symlink_to(control)
        assert linked not in copies.all()
        with pytest.raises(BackupError):
            copies.safety("../control")
    assert control.read_bytes() == b"control"


def test_private_backup_error(tmp_path, monkeypatch):
    def failed(*args):
        raise OSError(str(tmp_path / "mangado.db"))
    monkeypatch.setattr(Backups, "today", failed)
    with client(tmp_path) as api:
        r = api.get("/api/estado")
        assert r.json()["backup"]["error"] and str(tmp_path) not in r.text
        assert "frame-ancestors 'none'" in r.headers["content-security-policy"]
        assert api.post("/api/copias").status_code == 503
