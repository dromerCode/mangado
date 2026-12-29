import json
import sqlite3

import pytest
from fastapi.testclient import TestClient

from app.common import ROOT
from app.main import create_app

ISBN = "9780306406157"


@pytest.fixture
def api(tmp_path):
    return TestClient(base_url="http://localhost", app=create_app(tmp_path))


def note(api, title="Akira", numbers="1", state="tengo", **extra):
    return api.post("/api/apuntar", json={"state": state, "items": [{"title": title, "numbers": numbers, **extra}]})


def new(api, *args, **extra):
    r = note(api, *args, **extra)
    assert r.status_code == 201, r.text
    return r.json()["series"][0]


def only(api):
    [s] = api.get("/api/estado").json()["series"]
    return s


def lists(api):
    return {k: only(api)["summary"][k] for k in ("owned", "wanted")}


def mark(api, sid, number, state):
    return api.patch(f"/api/series/{sid}/tomos/{number}", json={"state": state})


def test_apuntar_y_que_siga_ahi(tmp_path, api):
    new(api, numbers="1-3, 5")
    other = TestClient(base_url="http://localhost", app=create_app(tmp_path))  # segundo arranque sobre los mismos datos
    assert lists(other) == {"owned": [1, 2, 3, 5], "wanted": []}
    assert only(other)["author"] == "Katsuhiro Otomo"  # del catálogo local


def test_el_mismo_titulo_es_la_misma_serie(api):
    a, b = new(api, "Una voz silenciosa"), new(api, "UNA VOZ  SILENCIOSA", "2")
    assert a == b and lists(api)["owned"] == [1, 2]


def test_cuenta_solo_lo_nuevo(api):
    new(api, numbers="1-3")
    assert note(api, numbers="2-5").json()["added"] == 2


def test_querer_y_luego_tener(api):
    sid = new(api, numbers="1", state="quiero")
    assert lists(api) == {"owned": [], "wanted": [1]}
    mark(api, sid, 1, "tengo")
    assert lists(api) == {"owned": [1], "wanted": []}
    assert note(api, numbers="1-2", state="quiero").json()["added"] == 1  # querer el que ya tienes no te lo quita
    assert lists(api) == {"owned": [1], "wanted": [2]}


def test_lo_que_falta_no_entra_solo_en_quiero(api):
    sid = new(api, numbers="1, 4")
    assert lists(api)["wanted"] == [] and only(api)["summary"]["missing"] == [2, 3]
    mark(api, sid, 2, "quiero")
    assert lists(api)["wanted"] == [2] and only(api)["summary"]["missing"] == [3]
    mark(api, sid, 2, "nada")  # dejar de quererlo no lo esconde
    mark(api, sid, 4, "nada")
    assert lists(api) == {"owned": [1], "wanted": []} and only(api)["summary"]["missing"] == []


def test_decir_cuantos_tomos_hay_y_volver_a_no_saberlo(api):
    sid = new(api, numbers="1")
    assert api.patch(f"/api/series/{sid}", json={"published": 3}).status_code == 200
    assert (only(api)["summary"]["missing"], only(api)["published"]) == ([2, 3], 3)
    api.patch(f"/api/series/{sid}", json={"title": "Akira"})  # lo que no se manda no se toca
    assert only(api)["published"] == 3
    api.patch(f"/api/series/{sid}", json={"published": 0})
    assert (only(api)["summary"]["missing"], only(api)["published"]) == ([], None)
    for bad in (-1, 1000, "x"):
        assert api.patch(f"/api/series/{sid}", json={"published": bad}).status_code == 422


def test_todo_o_nada(api):
    items = [{"title": "Akira", "numbers": "1"}, {"title": "Nana", "numbers": "doce"}]
    assert api.post("/api/apuntar", json={"items": items}).status_code == 422
    for bad in ({"numbers": ""}, {"numbers": "  ,"}, {"title": ""}, {"numbers": "1-2", "isbn": ISBN}, {"isbn": "123"}):
        assert note(api, **bad).status_code == 422, bad
    assert note(api, state="vendido").status_code == 422
    assert note(api, series_id=99).status_code == 404
    assert api.get("/api/estado").json()["series"] == []


def test_borrar_y_recuperar(api):
    sid = new(api, numbers="1-2")
    api.delete(f"/api/series/{sid}")
    assert api.get("/api/estado").json()["series"] == []
    assert mark(api, sid, 3, "tengo").status_code == 404
    api.post(f"/api/series/{sid}/recuperar")
    assert lists(api)["owned"] == [1, 2]


def test_no_se_puede_poner_el_nombre_de_otra(api):
    new(api)
    sid = new(api, "Nana")
    assert api.patch(f"/api/series/{sid}", json={"title": "AKIRA"}).status_code == 409


def test_el_codigo_se_queda_en_el_ultimo_que_digas(api):
    sid = new(api, numbers="1", isbn="978-0-306-40615-7")
    new(api, "Nana", numbers="4", isbn=ISBN)
    isbns = {(s["title"], v["number"]): v["isbn"] for s in api.get("/api/estado").json()["series"] for v in s["volumes"]}
    assert isbns == {("Akira", 1): None, ("Nana", 4): ISBN}
    api.delete(f"/api/series/{sid}")


def test_el_codigo_se_recuerda_al_quitar_el_tomo(api):
    sid = new(api, numbers="1", isbn=ISBN)
    mark(api, sid, 1, "nada")
    assert only(api)["volumes"][0]["isbn"] == ISBN
    r = api.get(f"/api/codigo/{ISBN}").json()
    assert (r["title"], r["number"], r["owned"]) == ("Akira", 1, False)


def test_numero_imposible(api):
    sid = new(api)
    assert mark(api, sid, 1000, "tengo").status_code == 422
    assert mark(api, sid, 0, "tengo").status_code == 200
    assert mark(api, 10**30, 1, "tengo").status_code == 404


def test_otra_web_no_puede_escribir(api):
    r = api.post("/api/apuntar", json={"items": [{"title": "X", "numbers": "1"}]}, headers={"sec-fetch-site": "cross-site"})
    assert r.status_code == 403


def test_exportar(api):
    new(api)
    assert json.loads(api.get("/api/exportar").content)["series"][0]["title"] == "Akira"


OLD = """
CREATE TABLE series (
  id INTEGER PRIMARY KEY, title TEXT NOT NULL, alt TEXT NOT NULL DEFAULT '[]', author TEXT NOT NULL DEFAULT '',
  publisher TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'abierta' CHECK (status IN ('abierta','completa','pausada')),
  published INTEGER, follow INTEGER NOT NULL DEFAULT 1, location TEXT NOT NULL DEFAULT '', look TEXT NOT NULL DEFAULT '{}',
  demo INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, deleted_at TEXT
);
CREATE TABLE volumes (
  series_id INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE, number INTEGER NOT NULL,
  owned INTEGER NOT NULL DEFAULT 0, isbn TEXT UNIQUE, price REAL, acquired_on TEXT, release_date TEXT,
  dismissed INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (series_id, number)
);
CREATE TABLE loans (
  series_id INTEGER NOT NULL, number INTEGER NOT NULL, borrower TEXT NOT NULL, lent_on TEXT NOT NULL,
  PRIMARY KEY (series_id, number), FOREIGN KEY (series_id, number) REFERENCES volumes(series_id, number) ON DELETE CASCADE
);
INSERT INTO series (id, title, publisher, published, location, created_at, demo) VALUES
  (1, 'Akira', 'Norma', 6, 'Salón', '2026-12-01', 0), (2, 'Ejemplo', '', 3, '', '2026-12-01', 1);
INSERT INTO volumes (series_id, number, owned, price) VALUES (1, 1, 1, 9.5), (1, 3, 1, NULL), (2, 1, 1, NULL);
INSERT INTO loans VALUES (1, 1, 'Ana', '2026-12-02');
"""


def test_una_base_de_la_version_anterior_se_abre(tmp_path):
    with sqlite3.connect(tmp_path / "mangado.db") as db:
        db.executescript(OLD)
    for _ in range(2):  # y volver a arrancar no cambia nada
        api = TestClient(base_url="http://localhost", app=create_app(tmp_path))
        assert only(api)["title"] == "Akira" and only(api)["summary"] == {"owned": [1, 3], "wanted": [], "missing": [2, 4, 5, 6]}  # decía que hay 6
    assert new(api, "Nana") and mark(api, 1, 2, "quiero").status_code == 200
    with sqlite3.connect(tmp_path / "mangado.db") as db:  # lo de antes no se borra
        assert db.execute("SELECT borrower FROM loans").fetchall() == [("Ana",)]
        assert db.execute("SELECT price FROM volumes WHERE series_id=1 AND number=1").fetchone() == (9.5,)


def test_dos_series_japonesas_con_el_mismo_numero_no_se_juntan(api):
    a, b = new(api, "東京 2020"), new(api, "大阪 2020", "2")
    assert a != b and [s["summary"]["owned"] for s in api.get("/api/estado").json()["series"]].count([1]) == 1
    assert new(api, "東京2020", "3") == a


def test_dice_cuantos_hay_solo_si_lo_sabe(api):
    sid = new(api, numbers="1-3")
    assert only(api)["total"] == 0
    api.patch(f"/api/series/{sid}", json={"published": 6})
    assert only(api)["total"] == 6


def test_la_salud_no_repasa_la_coleccion(tmp_path, api):
    """Docker la pregunta cada poco: basta con saber que la base de datos contesta."""
    new(api)
    assert api.get("/api/salud").json() == {"ok": True}
    assert "/api/salud" in (ROOT / "Dockerfile").read_text()
    (tmp_path / "mangado.db").write_bytes(b"esto no es una base de datos")
    assert api.get("/api/salud").status_code == 503


def test_el_estante_va_por_orden_alfabetico_tambien_con_tildes(api):
    for title in ("Verano", "Órbita", "Nana", "ángel", "¿Quién es?", "20th Century Boys", "ナナ"):
        new(api, title)
    assert [s["title"] for s in api.get("/api/estado").json()["series"]] == ["20th Century Boys", "ángel", "Nana", "Órbita", "¿Quién es?", "Verano", "ナナ"]
