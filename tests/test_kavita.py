import json
from pathlib import Path

from app.backups import Backups, BackupError
from tests.test_data import client

FIXTURE = Path(__file__).parent / "fixtures/kavita.json"


def preview(api, source):
    response = api.post("/api/kavita/preview", json=source)
    assert response.status_code == 200, response.text
    return response.json()


def apply(api, source, rows):
    return api.post("/api/kavita/apply", json={"snapshot": source, "rows": rows})


def test_kavita_digital(tmp_path):
    source = json.loads(FIXTURE.read_text())
    folder = tmp_path / "source"
    with client(folder) as api:
        api.post("/api/series", json={"title": "FRIÉREN", "numbers": "1,3", "location": "Casa", "published": 4})
        url = "/api/series/1/tomos/1"
        api.patch(url, json={"price": 7, "isbn": "9780306406157"})
        api.post(url + "/prestamo", json={"borrower": "Ana", "lent_on": "2020-01-01"})
        before = api.get("/api/estado").json()
        rows = preview(api, source)
        assert [r["add"] for r in rows] == [[1, 2], [3, 4]]
        assert rows[0]["ignored"] == 2 and rows[0]["target"] == 1
        assert api.get("/api/estado").json()["series"] == before["series"]
        assert apply(api, source, rows).json() == {"added": 4}
        assert list((folder / "copias").glob("*antes-de-kavita.db"))
        assert apply(api, source, rows).status_code == 409
        assert apply(api, source, preview(api, source)).json() == {"added": 0}
        manual, digital = api.get("/api/estado").json()["series"]
        assert manual.pop("kavita") == {"id": 71, "numbers": [1, 2]}
        assert manual == before["series"][0]
        assert digital["summary"]["owned"] == [] and not digital["follow"]
        api.patch("/api/series/1", json={"title": "Mi Frieren"})
        source["series"][0]["volumes"] = [{"number": "5"}]
        assert apply(api, source, preview(api, source)).json() == {"added": 1}
        backup = api.get("/api/exportar").json()
    with client(tmp_path / "dest") as dest:
        assert dest.post("/api/importar", json=backup).status_code == 201
        series = dest.get("/api/estado").json()["series"]
        assert len(series) == 2 and series[0]["title"] == "Mi Frieren"
        assert series[0]["kavita"]["numbers"] == [1, 2, 5]
        assert apply(dest, source, preview(dest, source)).json() == {"added": 0}


def test_conflictos_y_fallo_copia(tmp_path, monkeypatch):
    source = json.loads(FIXTURE.read_text())
    with client(tmp_path) as api:
        old = preview(api, source)
        api.post("/api/series", json={"title": "Frieren"})
        assert apply(api, source, old).status_code == 409
        def fail(*args):
            raise BackupError("fallo")
        monkeypatch.setattr(Backups, "safety", fail)
        assert apply(api, source, preview(api, source)).status_code == 503
        assert len(api.get("/api/estado").json()["series"]) == 1
        source["series"][1]["name"] = "FRIEREN"
        assert all(r["reason"] and not r["add"] for r in preview(api, source))
        source["series"] = [{"id": 4, "name": "X", "volumes": [
            {"minNumber": 1, "maxNumber": 3}, {"number": 0}, {"number": 3.5},
            {"number": True}, {"number": 5, "isSpecial": True}, {"chapters": [{"number": 1}]}]}]
        assert preview(api, source)[0]["ignored"] == 6
        assert api.post("/api/kavita/preview", json={"series": [{}]}).status_code == 422


def test_recuperar_no_duplica_vinculo(tmp_path):
    source = json.loads(FIXTURE.read_text())
    with client(tmp_path) as api:
        assert apply(api, source, preview(api, source)).json()["added"] == 4
        api.patch("/api/series/1", json={"title": "Otro nombre"})
        assert api.delete("/api/series/1").status_code == 200
        assert apply(api, source, preview(api, source)).json()["added"] == 2
        assert api.post("/api/series/1/recuperar").status_code == 409
