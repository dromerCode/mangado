import json
import sqlite3
from contextlib import closing

from tests.test_data import client
from tests.test_kavita import FIXTURE, preview, apply


def test_reading_roundtrip(tmp_path):
    with client(tmp_path / "source") as api:
        api.post("/api/series", json={"title": "Frieren", "numbers": "1,3", "published": 4})
        source = json.loads(FIXTURE.read_text())
        apply(api, source, preview(api, source))
        path = "/api/series/1/tomos/{}/lectura"
        for payload in [{"progress": "otro"}, {"progress": "leyendo", "finished_on": "2020-01-01"},
                        {"progress": "leido", "finished_on": "2999-01-01"}]:
            assert api.put(path.format(1), json=payload).status_code == 422
        assert api.put(path.format(4), json={"progress": "leyendo"}).status_code == 409
        assert api.put(path.format(1), json={"progress": "leido", "finished_on": "2020-01-01"}).is_success
        assert api.put(path.format(2), json={"progress": "leyendo"}).is_success
        backup = api.get("/api/exportar").json()
        assert backup["version"] == 2
    with client(tmp_path / "dest") as api:
        first = backup["series"][0]["volumes"][0]
        first["progress"] = "leyendo"
        assert api.post("/api/importar", json=backup).status_code == 422
        first["progress"] = "leido"
        assert api.post("/api/importar", json=backup).is_success
        assert api.get("/api/exportar").json()["series"] == backup["series"]
        series = api.get("/api/estado").json()["series"][0]
        assert series["summary"]["owned"] == [1, 3]
        assert series["summary"]["missing"] == [2, 4]
        assert [v["progress"] for v in series["volumes"]] == ["leido", "leyendo", "sin_leer"]
        assert api.put(path.format(1), json={"progress": "sin_leer"}).is_success
        assert api.get("/api/estado").json()["series"][0]["volumes"][0]["finished_on"] is None


def test_migration_and_old_json(tmp_path):
    folder = tmp_path / "old"
    with client(folder) as api:
        api.post("/api/series", json={"title": "Akira", "numbers": "1"})
        api.patch("/api/series/1/tomos/1", json={"price": 8})
        original = api.get("/api/exportar").json()
    with closing(sqlite3.connect(folder / "mangado.db")) as db, db:
        db.execute("DROP TABLE reading")
    with client(folder) as api:
        assert api.get("/api/exportar").json()["series"] == original["series"]
    original["version"] = 1
    v = original["series"][0]["volumes"][0]
    del v["progress"], v["finished_on"]
    with client(tmp_path / "dest") as api:
        assert api.post("/api/importar", json=original).is_success
        assert api.get("/api/estado").json()["series"][0]["volumes"][0]["progress"] == "sin_leer"
