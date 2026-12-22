from app.backups import Backups, BackupError, check
from tests.test_data import client
from tests.test_api import photo


def test_photo_review_backup_undo(tmp_path):
    with client(tmp_path) as api:
        pid = api.post("/api/fotos", files=photo()).json()["id"]
        payload = {"photo_id": pid, "items": [{"title": "Akira", "numbers": "1,3"}]}
        plan = api.post("/api/inicio", json=payload).json()
        assert plan["rows"][0]["missing"] == "2"
        assert not api.get("/api/estado").json()["series"]
        payload["review"] = plan["review"]
        assert api.post("/api/inicio", json=dict(payload, items=[{"title":"Otro","numbers":"1"}])).status_code == 409
        result = api.post("/api/inicio", json=payload).json()
        assert not result["error"]
        check(tmp_path / "copias" / result["before"])
        assert api.post("/api/inicio", json=payload).status_code == 409
        assert api.get("/api/estado").json()["can_undo_start"]
        assert not api.get("/api/estado").json()["photos"]
        check(Backups(tmp_path).daily()[-1])
        assert api.post("/api/inicio/deshacer").is_success
        state = api.get("/api/estado").json()
        assert not state["series"] and state["photos"][0]["id"] == pid
        assert api.get(f"/api/fotos/{pid}/imagen").is_success
        assert api.post("/api/inicio/deshacer").status_code == 409


def test_import_conflicts(tmp_path, monkeypatch):
    with client(tmp_path / "source") as source:
        source.post("/api/series", json={"title": "Luna", "numbers": "1,3"})
        backup = source.get("/api/exportar").json()
    with client(tmp_path / "dest") as api:
        payload = {"backup": backup}
        plan = api.post("/api/inicio", json=payload).json()
        payload["review"] = plan["review"]
        def fail(*args):
            raise BackupError("fallo")
        with monkeypatch.context() as m:
            m.setattr(Backups, "safety", fail)
            assert api.post("/api/inicio", json=payload).status_code == 503
        assert not api.get("/api/estado").json()["series"]
        with monkeypatch.context() as m:
            m.setattr(Backups, "today", fail)
            assert api.post("/api/inicio", json=payload).json()["error"]
        assert api.post("/api/copias").is_success
        assert api.get("/api/exportar").json()["series"] == backup["series"]
        api.patch("/api/series/1", json={"location": "Casa"})
        assert api.post("/api/inicio/deshacer").status_code == 409
        assert api.get("/api/estado").json()["series"][0]["location"] == "Casa"
