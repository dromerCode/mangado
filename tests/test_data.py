import pytest
from fastapi.testclient import TestClient

from app.backups import BackupError, Backups
from app.main import create_app


def client(folder, **kwargs):
    return TestClient(create_app(folder, demo=False, **kwargs), base_url="http://localhost")


def test_round_trip(tmp_path):
    with client(tmp_path / "source") as api:
        api.post("/api/series", json={"title": "Akira", "numbers": "1,3", "location": "Salón"})
        api.patch("/api/series/1/tomos/1", json={"price": 7.95, "isbn": "9780306406157",
                                                "acquired_on": "2026-01-02"})
        api.post("/api/deseos", json={"title": "Akira 2", "series_id": 1, "number": 2, "target_price": 8})
        original = api.get("/api/exportar").json()
        assert original["series"][0]["volumes"][0]["isbn"] == "9780306406157"
    folder = tmp_path / "target"
    with client(folder) as api:
        bad = dict(original, series=original["series"] * 2)
        assert api.post("/api/importar", json=bad).status_code == 422
        assert api.post("/api/importar", json=original).json() == {"series": 1, "volumes": 2, "wishes": 1}
        assert list((folder / "copias").glob("*antes-de-importar.db"))
        assert api.post("/api/importar", json=original).status_code == 409
    with client(folder) as api:
        after = api.get("/api/exportar").json()
        for key in ("series", "wishes"):
            assert original[key] == after[key]


def test_rotation_restore(tmp_path):
    copies = Backups(tmp_path, keep=2)
    with client(tmp_path, keep=2) as api:
        assert copies.today() is None
        copies.daily()[0].rename(copies.dir / "mangado-2000-01-01.db")
        for day in (2, 3):
            api.post("/api/series", json={"title": str(day)})
            copies.today().rename(copies.dir / f"mangado-2000-01-0{day}.db")
        assert len(copies.daily()) == 2
        name = copies.daily()[0].name
        with pytest.raises(BackupError):
            copies.restore(name)
    before = copies.restore(name)
    with client(tmp_path) as api:
        assert len(api.get("/api/exportar").json()["series"]) == 1
    copies.restore(before.name)
    with client(tmp_path) as api:
        assert len(api.get("/api/exportar").json()["series"]) == 2


def test_guard(tmp_path):
    with client(tmp_path, hosts=["lector.test"]) as api:
        assert api.get("/", headers={"host": "otra.test"}).status_code == 421
        assert api.get("https://lector.test/").status_code == 200
        assert api.delete("/api/ejemplo", headers={"origin": "https://otra.test"}).status_code == 403
        assert api.delete("/api/ejemplo", headers={"sec-fetch-site": "cross-site"}).status_code == 403
        assert api.post("/api/series", content=b"x" * 1048577).status_code == 413
        assert api.get("/api/exportar").headers["cache-control"] == "no-store"


def test_import_requires_backup(tmp_path, monkeypatch):
    def failed(*args):
        raise OSError("disco lleno")

    with client(tmp_path) as api:
        monkeypatch.setattr(Backups, "safety", failed)
        payload = {"series": [{"id": 8, "title": "Sol"}], "wishes": []}
        assert api.post("/api/importar", json=payload).status_code == 503
        assert api.get("/api/exportar").json()["series"] == []


def test_prestamo_y_copias(tmp_path):
    folder = tmp_path / "source"
    url = "/api/series/1/tomos/1/prestamo"
    loan = {"borrower": "Ana", "lent_on": "2020-05-04"}
    with client(folder) as api:
        api.post("/api/series", json={"title": "Akira", "numbers": "1-2"})
        assert api.post(url, json=loan).status_code == 201
        assert api.post(url, json=dict(loan, borrower="Otro")).status_code == 409
        assert api.delete("/api/series/1").status_code == 409
        assert api.patch(url.rsplit("/", 1)[0], json={"owned": False}).status_code == 409
        assert api.put("/api/series/1/tomos", json={"numbers": "1-2", "owned": False}).status_code == 409
        original = api.get("/api/exportar").json()
        assert api.get("/api/estado").json()["stats"]["volumes"] == 2
        copies = Backups(folder)
        saved = copies.safety("antes-de-importar")
        assert api.delete(url).status_code == 200
        assert api.delete(url).status_code == 404
        assert api.get("/api/estado").json()["series"][0]["volumes"][0]["borrower"] is None
    copies.restore(saved.name)
    with client(folder) as restored, client(tmp_path / "import") as dest:
        assert dest.post("/api/importar", json=original).status_code == 201
        for c in (restored, dest):
            volume = c.get("/api/estado").json()["series"][0]["volumes"][0]
            assert loan.items() <= volume.items()
            assert volume["owned"]


def test_prestamo_invalido_y_json_antiguo(tmp_path):
    with client(tmp_path / "src") as api, client(tmp_path / "dest") as dest:
        api.post("/api/series", json={"title": "Akira", "numbers": "1"})
        loan = {"borrower": "Ana", "lent_on": "2020-01-01"}
        assert api.post("/api/series/1/tomos/2/prestamo", json=loan).status_code == 409
        for invalid in [dict(loan, borrower="  "), dict(loan, lent_on="2999-01-01")]:
            assert api.post("/api/series/1/tomos/1/prestamo", json=invalid).status_code == 422
        backup = api.get("/api/exportar").json()
        volume = backup["series"][0]["volumes"][0]
        volume.pop("lent_on")
        volume["borrower"] = "Ana"
        assert dest.post("/api/importar", json=backup).status_code == 422
        volume.pop("borrower")
        assert dest.post("/api/importar", json=backup).status_code == 201
