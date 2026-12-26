import pytest
from fastapi.testclient import TestClient

from app.backups import BackupError, Backups
from app.main import create_app


def client(folder, **kwargs):
    return TestClient(create_app(folder, **kwargs), base_url="http://localhost")


def note(api, title, numbers="1", state="tengo", **extra):
    return api.post("/api/apuntar", json={"state": state, "items": [{"title": title, "numbers": numbers, **extra}]})


def test_round_trip(tmp_path):
    with client(tmp_path / "source") as api:
        note(api, "Akira", "1", isbn="9780306406157")
        note(api, "Akira", "4")
        note(api, "Akira", "8", "quiero")
        api.patch("/api/series/1/tomos/2", json={"state": "nada"})
        note(api, "Nana", "1, 3")
        api.patch("/api/series/1", json={"published": 5})
        api.patch("/api/series/2", json={"follow": False})
        original = api.get("/api/exportar").json()
        assert original["series"][0]["volumes"][0]["isbn"] == "9780306406157"
    folder = tmp_path / "target"
    with client(folder) as api:
        bad = dict(original, series=original["series"] * 2)
        assert api.post("/api/importar", json=bad).status_code == 422
        assert api.post("/api/importar", json=original).json() == {"series": 2, "volumes": 4}
        assert list((folder / "copias").glob("*antes-de-importar.db"))
        assert api.post("/api/importar", json=original).status_code == 409
        assert [s["summary"]["wanted"] for s in api.get("/api/estado").json()["series"]] == [[3, 5, 8], []]
    with client(folder) as api:
        assert api.get("/api/exportar").json()["series"] == original["series"]


def test_lo_que_no_es_nuestro_no_entra(tmp_path):
    good = {"app": "mangado", "version": 3, "series": [{"id": 1, "title": "Akira", "volumes": [{"number": 1, "owned": True}]}]}
    twice = {"number": 1, "isbn": "9780306406157"}
    with client(tmp_path) as api:
        for bad in ({**good, "app": "otra"}, {**good, "version": 2}, {**good, "series": 5}, {"series": []}, [],
                    {**good, "series": [{"id": 1, "title": ""}]}, {**good, "series": [{"id": 1, "title": "A", "volumes": [{"number": 1000}]}]},
                    {**good, "series": [{"id": 1, "title": "A", "volumes": [{"number": 1}, {"number": 1}]}]},
                    {**good, "series": [{"id": 1, "title": "A", "volumes": [twice]}, {"id": 2, "title": "B", "volumes": [twice]}]}):
            assert api.post("/api/importar", json=bad).status_code == 422, bad
        assert api.get("/api/estado").json()["series"] == []
        assert api.post("/api/importar", json=good).status_code == 201


def test_rotation_restore(tmp_path):
    copies = Backups(tmp_path, keep=2)
    with client(tmp_path, keep=2) as api:
        assert copies.today() is None
        copies.daily()[0].rename(copies.dir / "mangado-2000-01-01.db")
        for day in (2, 3):
            note(api, str(day))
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
        assert api.delete("/api/series/1", headers={"origin": "https://otra.test"}).status_code == 403
        assert api.delete("/api/series/1", headers={"sec-fetch-site": "cross-site"}).status_code == 403
        assert api.post("/api/apuntar", content=b"x" * 1048577).status_code == 413
        assert api.get("/api/exportar").headers["cache-control"] == "no-store"


def test_import_requires_backup(tmp_path, monkeypatch):
    def failed(*args):
        raise OSError("disco lleno")

    with client(tmp_path) as api:
        monkeypatch.setattr(Backups, "safety", failed)
        payload = {"app": "mangado", "version": 3, "series": [{"id": 8, "title": "Sol"}]}
        assert api.post("/api/importar", json=payload).status_code == 503
        assert api.get("/api/exportar").json()["series"] == []
