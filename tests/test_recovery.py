"""Simulacro destructivo solo sobre una colección creada dentro de tmp_path."""
import json
import os
import sqlite3
import subprocess
import sys
from contextlib import closing
from datetime import datetime
from pathlib import Path

import pytest

from app import backups
from tests.test_data import client
from tests.test_kavita import FIXTURE, apply, preview


def test_perdida_y_recuperacion(tmp_path, monkeypatch):
    folder = tmp_path / "ensayo"
    copies = backups.Backups(folder)

    class Clock(datetime):
        day_number = 1

        @classmethod
        def now(cls):
            return cls(2025, 1, cls.day_number, 12)

    # Solo avanza el reloj del rotador. La base, las copias y el restaurador son reales.
    monkeypatch.setattr(backups, "datetime", Clock)
    with client(folder) as api:
        assert api.post("/api/series", json={"title": "Frieren", "numbers": "1,3"}).status_code == 201
        url = "/api/series/1/tomos/1"
        assert api.patch(url, json={"price": 7.95, "isbn": "9780306406157"}).is_success
        assert api.post(url + "/prestamo", json={"borrower": "Ana", "lent_on": "2020-01-01"}).is_success
        assert api.put(url + "/lectura", json={"progress": "leido", "finished_on": "2020-01-02"}).is_success
        source = json.loads(FIXTURE.read_text())
        assert apply(api, source, preview(api, source)).json() == {"added": 4}
        for day in range(1, 17):
            Clock.day_number = day
            assert api.patch("/api/series/1", json={"location": f"Balda {day}"}).is_success
            assert copies.today()
            if day == 3:
                expected = api.get("/api/exportar").json()
        assert api.delete(url + "/prestamo").is_success
        assert api.get("/api/estado").json()["series"][0]["location"] == "Balda 16"

    assert [p.name for p in copies.daily()] == [f"mangado-2025-01-{i:02}.db" for i in range(3, 17)]
    selected = copies.daily()[0]
    original = selected.read_bytes()
    copies.db.unlink()
    assert not copies.db.exists()
    with pytest.raises(SystemExit, match="Falta"):
        client(folder)
    assert not copies.db.exists()

    result = subprocess.run([sys.executable, "-m", "app.restaurar", selected.name],
                            cwd=Path(__file__).resolve().parents[1], check=True, capture_output=True, text=True,
                            env={**os.environ, "MANGADO_DATA": str(folder), "MANGADO_COPIAS": "14"})
    assert f"Restaurada {selected.name}" in result.stdout
    assert selected.read_bytes() == original
    assert copies.db.is_file()
    with closing(sqlite3.connect(copies.db)) as db:
        assert db.execute("PRAGMA integrity_check").fetchall() == [("ok",)]
        assert db.execute("PRAGMA foreign_key_check").fetchall() == []
    with client(folder) as api:
        actual = api.get("/api/exportar").json()
        for data in (actual, expected):
            data.pop("exported_at")
        assert actual == expected
        a, b = api.get("/api/estado").json()["series"]
        assert a["location"] == "Balda 3" and a["summary"]["owned"] == [1, 3]
        assert a["volumes"][0]["finished_on"] == "2020-01-02"
        assert a["volumes"][0]["progress"] == "leido"
        assert a["volumes"][0]["borrower"] == "Ana"
        assert a["volumes"][0]["lent_on"] == "2020-01-01"
        assert a["kavita"]["numbers"] == [1, 2] and b["kavita"]["numbers"] == [3, 4]
        assert b["summary"]["owned"] == []
    print(f"16 días, 14 copias, {selected.name} restaurada sin base activa, integridad y exportación correctas")


def test_rechaza_prestamo_huerfano(tmp_path):
    with client(tmp_path) as api:
        api.post("/api/series", json={"title": "Frieren", "numbers": "1"})
    copies = backups.Backups(tmp_path)
    source = copies.daily()[0]
    with closing(sqlite3.connect(source)) as db, db:
        db.execute("PRAGMA foreign_keys=OFF")
        db.execute("INSERT INTO loans VALUES (1, 99, 'Ana', '2020-01-01')")
        assert db.execute("PRAGMA integrity_check").fetchone() == ("ok",)
    original = copies.db.read_bytes()
    with pytest.raises(backups.BackupError, match="referencias"):
        copies.restore(source.name)
    assert copies.db.read_bytes() == original
