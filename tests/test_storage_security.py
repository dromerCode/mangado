"""Pruebas locales. Todos los ficheros, incluidos los de control, se crean en tmp_path."""
import os
import io
import time
from concurrent.futures import ThreadPoolExecutor
from stat import S_IMODE

import pytest
from fastapi.testclient import TestClient
from PIL import Image, PngImagePlugin

from app import covers, main, photos
from app.backups import Backups, BackupError
from tests.test_data import client, note


def photo(size=(300, 200)):
    out = io.BytesIO()
    Image.new("RGB", size, "white").save(out, "JPEG")
    return {"foto": ("f.jpg", out.getvalue(), "image/jpeg")}


def send(api, files):
    """Una foto tuya como portada del tomo 1 de la primera serie."""
    return api.post("/api/portadas", data={"series_id": 1, "number": 1}, files=files)


def saved_cover(api):
    cover = api.get("/api/estado").json()["series"][0]["covers"]["1"]
    return Image.open(io.BytesIO(api.get(f"/api/portadas/{cover['id']}").content))


def test_private_modes_and_name(tmp_path):
    folder = tmp_path / "data"
    with client(folder) as api:
        note(api, "Akira")
        assert send(api, {"foto": ("../otro.jpg", photo()["foto"][1], "image/jpeg")}).status_code == 201
        [saved] = (folder / "portadas" / "propias").iterdir()
        assert not (folder / "otro.jpg").exists()
        assert api.post("/api/copias").is_success
        for path in [folder, folder / "portadas", folder / "copias"]:
            assert S_IMODE(path.stat().st_mode) == 0o700
        files = [saved, folder / "mangado.db", folder / ".en-uso", *Backups(folder).daily()]
        assert len(files) > 3
        for path in files:
            assert S_IMODE(path.stat().st_mode) == 0o600
    for path in files[1:]:
        path.chmod(0o644)
    with client(folder):
        assert all(S_IMODE(path.stat().st_mode) == 0o600 for path in files)


def test_photo_types_limits(tmp_path, monkeypatch):
    jpeg = photo()["foto"][1]
    with client(tmp_path) as api:
        note(api, "Akira")
        assert api.post("/api/portadas", content=jpeg).status_code == 415
        for mime in ["text/plain", "image/png"]:
            assert send(api, {"foto": ("a.jpg", jpeg, mime)}).status_code == 415
        assert send(api, {"foto": ("a.jpg", b"no soy una foto", "image/jpeg")}).status_code == 422
        monkeypatch.setattr(photos, "MAX_PIXELS", 100)
        r = send(api, photo())
        assert r.status_code == 413 and "megapíxeles" in r.text
        monkeypatch.setattr(photos, "MAX_PHOTO", 100)
        assert send(api, photo()).status_code == 413
        assert not api.get("/api/estado").json()["series"][0]["covers"]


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
        note(api, "Akira")
        for kind, extra in extras.items():
            raw = io.BytesIO()
            Image.new("RGB", (300, 200), "white").save(raw, kind, exif=exif, **extra)
            assert b"MARCA" in raw.getvalue()
            assert send(api, {"foto": ("a", raw.getvalue(), Image.MIME[kind])}).status_code == 201
            image = saved_cover(api)
            assert image.width / image.height < .7 and not image.getexif()  # sin enderezar saldría más ancha
            assert all(b"MARCA" not in path.read_bytes() for path in (tmp_path / "portadas" / "propias").iterdir())


def test_big_photo_is_not_unpacked_whole(tmp_path, monkeypatch):
    """Una de 108 Mpx descomprimida entera se lleva más de 1 GB, y solo hace falta una miniatura."""
    seen = []
    prepare = covers.prepare
    monkeypatch.setattr(covers, "prepare", lambda image: seen.append(image.size) or prepare(image))
    exif = Image.Exif()
    exif[0x0112] = 6
    raw = io.BytesIO()
    Image.new("RGB", (6000, 4000), "white").save(raw, "JPEG", exif=exif)
    with client(tmp_path) as api:
        note(api, "Akira")
        assert send(api, {"foto": ("a.jpg", raw.getvalue(), "image/jpeg")}).status_code == 201
        (width, height), = seen
        assert 512 <= width < 1100 and 800 <= height < 1700  # de sobra para la miniatura, y ya derecha


def test_only_jpeg_can_be_enormous(tmp_path, monkeypatch):
    """PNG y WebP no se saben abrir reducidos: una de 108 Mpx se come la memoria y tira la app."""
    monkeypatch.setattr(photos, "MAX_WHOLE", 1_000_000)
    with client(tmp_path) as api:
        note(api, "Akira")
        for kind, code in (("JPEG", 201), ("PNG", 413), ("WEBP", 413)):
            raw = io.BytesIO()
            Image.new("RGB", (2400, 1600), "white").save(raw, kind)
            assert send(api, {"foto": ("a", raw.getvalue(), Image.MIME[kind])}).status_code == code


def test_jpeg_that_cannot_be_shrunk_is_like_the_rest(tmp_path, monkeypatch):
    """Una tira larga y estrecha no se abre reducida: cuenta lo que se va a descomprimir, no el formato."""
    monkeypatch.setattr(photos, "MAX_WHOLE", 1_000_000)
    raw = io.BytesIO()
    Image.new("RGB", (9000, 900), "white").save(raw, "JPEG")
    with client(tmp_path) as api:
        note(api, "Akira")
        r = send(api, {"foto": ("a.jpg", raw.getvalue(), "image/jpeg")})
        assert r.status_code == 413 and "enorme" in r.text


def test_progressive_jpeg_has_its_own_limit(tmp_path, monkeypatch):
    """Aunque se abra reducido, uno progresivo guarda en memoria la imagen entera hasta el final."""
    monkeypatch.setattr(photos, "MAX_PROGRESSIVE", 2400 * 1600 - 1)
    with client(tmp_path) as api:
        note(api, "Akira")
        for progressive, code in ((False, 201), (True, 413)):
            raw = io.BytesIO()
            Image.new("RGB", (2400, 1600), "white").save(raw, "JPEG", progressive=progressive)
            assert send(api, {"foto": ("a.jpg", raw.getvalue(), "image/jpeg")}).status_code == code


def test_print_jpeg_has_the_low_limit(tmp_path, monkeypatch):
    """Uno en CMYK, de imprenta, ocupa un tercio más y ningún móvil los hace."""
    monkeypatch.setattr(photos, "MAX_WHOLE", 1_000_000)
    with client(tmp_path) as api:
        note(api, "Akira")
        for mode, code in (("RGB", 201), ("CMYK", 413)):
            raw = io.BytesIO()
            Image.new(mode, (2400, 1600)).save(raw, "JPEG")
            assert send(api, {"foto": ("a.jpg", raw.getvalue(), "image/jpeg")}).status_code == code


def test_photos_one_at_a_time(tmp_path, monkeypatch):
    """Varias grandes a la vez sumarían más memoria de la que tiene el contenedor."""
    busy, most, prepare = [], [], covers.prepare

    def slow(image):
        busy.append(1)
        most.append(len(busy))
        time.sleep(.05)
        busy.pop()
        return prepare(image)
    monkeypatch.setattr(covers, "prepare", slow)
    with client(tmp_path) as api:
        note(api, "Akira")
        with ThreadPoolExecutor(4) as pool:
            assert {r.status_code for r in pool.map(lambda _: send(api, photo()), range(4))} == {201}
    assert max(most) == 1


def test_phone_jpeg_with_second_image(tmp_path):
    raw = io.BytesIO()
    Image.new("RGB", (300, 200), "white").save(raw, "MPO", save_all=True, append_images=[Image.new("RGB", (100, 60), "red")])
    with client(tmp_path) as api:
        note(api, "Akira")
        assert send(api, {"foto": ("a.jpg", raw.getvalue(), "image/jpeg")}).status_code == 201
        image = saved_cover(api)
        assert min(image.convert("RGB").getpixel((5, 5))) > 240


def test_tailscale_serve_origin(tmp_path):
    """Lo que llega por Serve: host de Tailscale con puerto y X-Forwarded-Proto, que uvicorn pasa a scheme."""
    name = "casa.example.ts.net"
    app = main.create_app(tmp_path / "data", hosts=[name])
    with TestClient(app, base_url=f"https://{name}:9443") as api:
        def wish(origin, site):
            return api.post("/api/apuntar", json={"items": [{"title": "x", "numbers": "1"}]}, headers={"Origin": origin, "Sec-Fetch-Site": site}).status_code
        assert wish(f"https://{name}:9443", "same-origin") == 201
        assert wish(f"https://{name}:8443", "same-site") == 403  # otra app de la misma máquina
        assert wish(f"https://{name}:8443", "none") == 403
        assert wish("https://otra.example", "cross-site") == 403


def test_container_is_local_until_told_otherwise():
    """No hay contraseña: ni la imagen ni el compose la abren a la red si quien la monta no lo pide."""
    docker, compose = ((main.ROOT / name).read_text() for name in ("Dockerfile", "docker-compose.yml"))
    assert "${MANGADO_HOST:-127.0.0.1}" in docker and "0.0.0.0" not in docker
    assert '- "127.0.0.1:9480:9480"' in compose
    assert "network_mode" not in compose and "privileged: true" not in compose


def test_example_settings_work_as_they_are():
    """Copiar mangado.env.ejemplo sin tocarlo no manda los datos a una carpeta que solo existe en otro equipo."""
    lines = (main.ROOT / "mangado.env.ejemplo").read_text().splitlines()
    settings = dict(line.split("=", 1) for line in lines if line and not line.startswith("#"))
    assert "MANGADO_DATA" not in settings and settings["MANGADO_COPIAS"] == "14"


def test_json_and_headers(tmp_path, monkeypatch):
    monkeypatch.setattr(main, "MAX_IMPORT", 128)
    with client(tmp_path) as api:
        for path in ["/api/importar", "/api/apuntar"]:
            r = api.post(path, content=b"{}", headers={"Content-Type": "text/plain"})
            assert r.status_code == 415
            assert r.headers["x-content-type-options"] == "nosniff"
            assert "set-cookie" not in r.headers
        for body in [b" " * 129, iter([b" " * 64, b" " * 65])]:
            r = api.post("/api/importar", content=body, headers={"Content-Type": "application/json"})
            assert r.status_code == 413
        for version in [True, "3", 2, 0, 4]:
            assert api.post("/api/importar", json={"app": "mangado", "version": version, "series": []}).status_code == 422
        assert api.get("/", headers={"host":"localhost:99999"}).status_code == 421
        assert api.get("/", headers={"host":"otra@localhost"}).status_code == 421
        assert api.get("/", headers={"content-length":"mal"}).status_code == 400
        r = api.post("/api/importar", json=[str(tmp_path)])
        assert r.status_code == 422 and str(tmp_path) not in r.text
        assert not api.get("/api/estado").json()["series"]


def test_folder_made_by_hand(tmp_path):
    """La carpeta que hace cualquiera con mkdir: se cierra sola en vez de no arrancar."""
    folder = tmp_path / "data"
    folder.mkdir()
    folder.chmod(0o755)
    with client(folder) as api:
        assert api.get("/api/estado").is_success
    assert S_IMODE(folder.stat().st_mode) == 0o700


def test_folder_with_other_things(tmp_path):
    """Cerrar una carpeta con más cosas dentro dejaría fuera a quien la use."""
    folder = tmp_path / "comun"
    folder.mkdir()
    folder.chmod(0o755)
    (folder / "notas.txt").write_text("hola")
    with pytest.raises(SystemExit, match="solo para MangaDõ"):
        with client(folder):
            pass
    assert S_IMODE(folder.stat().st_mode) == 0o755 and [p.name for p in folder.iterdir()] == ["notas.txt"]


def test_folder_that_cannot_be_closed(tmp_path, monkeypatch, caplog):
    """Hay discos (de Windows, de red) que no guardan permisos: se avisa y se sigue."""
    folder = tmp_path / "data"
    folder.mkdir()
    folder.chmod(0o755)
    real = type(folder).chmod
    monkeypatch.setattr(type(folder), "chmod", lambda self, mode, **k: None if self == folder else real(self, mode, **k))
    with client(folder) as api:
        assert api.get("/api/estado").is_success
    assert "puede abrirla más gente" in caplog.text


@pytest.mark.skipif(os.geteuid() == 0, reason="el administrador puede con cualquier carpeta")
def test_folder_of_another_user(tmp_path, monkeypatch):
    """Ni si no deja escribir ni si deja: su dueño podría cambiarla."""
    folder = tmp_path / "data"
    folder.mkdir()
    folder.chmod(0o500)
    with pytest.raises(SystemExit, match="Tiene que ser tuya"):
        with client(folder):
            pass
    folder.chmod(0o777)

    def denied(self, mode, **_):
        raise PermissionError
    monkeypatch.setattr(type(folder), "chmod", denied)
    with pytest.raises(SystemExit, match="Tiene que ser tuya"):
        with client(folder):
            pass
    assert not list(folder.iterdir())


@pytest.mark.parametrize("name", ["portadas", "copias", "mangado.db", "mangado.db-wal", ".en-uso"])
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


def test_reject_public_folder():
    with pytest.raises(ValueError):
        main.create_app(main.ROOT / "web" / "data")


def test_cover_and_backup_isolation(tmp_path):
    folder = tmp_path / "data"
    control = tmp_path / "control"
    control.write_bytes(b"control")
    with client(folder) as api:
        note(api, "Akira")
        send(api, photo())
        cover = api.get("/api/estado").json()["series"][0]["covers"]["1"]["id"]
        [path] = (folder / "portadas" / "propias").iterdir()
        path.rename(tmp_path / "original")
        path.symlink_to(control)
        r = api.get(f"/api/portadas/{cover}")
        assert r.status_code in (404, 503) and str(tmp_path) not in r.text and "control" not in r.text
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
