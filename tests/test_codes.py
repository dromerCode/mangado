"""Del código de barras al tomo: Open Library, la Biblioteca Nacional y lo que ya sabe la app."""
import json

import pytest
from starlette.testclient import TestClient

from app import codes
from app.codes import Books, split_title
from app.covers import SourceError
from app.main import create_app
from tests.tools.fake_covers import FakeBooks, FakeSource, source_id

KILL, CALL, FRIEREN = "9788416604159", "9788419383587", "9788467940008"


@pytest.mark.parametrize("text, title, number", [
    ("Call of the Night 01", "Call of the Night", 1), ("Undead unluck  1", "Undead unluck", 1), ("Undead unluck n.7", "Undead unluck", 7),
    ("UNDEAD UNLUCK N.6", "UNDEAD UNLUCK", 6), ("Chainsaw Man, Vol. 4", "Chainsaw Man", 4), ("Hima-Ten! volumen 1", "Hima-Ten!", 1),
    ("ONE PIECE Nº 14", "ONE PIECE", 14), ("Kaiju nº 8 12", "Kaiju nº 8", 12), ("Nana", "Nana", None), ("Berserk (tomo 3)", "Berserk", 3),
    ("Kill la kill /", "Kill la kill", None), ("Mob Psycho 100", "Mob Psycho 100", None), ("7", "7", None), ("", "", None),
    ("Akira 2019", "Akira 2019", None)])
def test_separa_titulo_y_tomo(text, title, number):
    assert split_title(text) == (title, number)


def marc(fields, count=1):
    rows = "".join(f'<datafield tag="{tag}">' + "".join(f'<subfield code="{c}">{v}</subfield>' for c, v in subs) + "</datafield>" for tag, subs in fields)
    record = f'<record xmlns="http://www.loc.gov/MARC21/slim">{rows}</record>' if count else ""
    return f'<r xmlns="http://www.loc.gov/zing/srw/"><numberOfRecords>{count}</numberOfRecords><records>{record}</records></r>'.encode()


NOTHING = marc([], 0)
KILL_MARC = marc([("020", [("a", "978-84-16604-14-2"), ("q", "obra completa")]), ("020", [("a", "978-84-16604-15-9"), ("q", "v. 1")]),
                  ("100", [("a", "Nakashima, Kazuki"), ("d", "1959-")]), ("245", [("a", "Kill la kill /"), ("c", "guion, Trigger")]), ("260", [("b", "Ivrea,")])])


def books(library=None, bne=NOTHING):
    asked = []

    def get(url):
        asked.append(url)
        reply = bne if "bne.es" in url else library
        if isinstance(reply, Exception):
            raise reply
        return json.dumps(reply).encode() if isinstance(reply, dict) else reply
    source = Books(get)
    source.asked = asked
    return source


def test_open_library():
    source = books({"title": "Call of the Night 01", "publishers": ["Editorial Ivrea"]})
    assert source.find(CALL) == {"title": "Call of the Night", "number": 1, "author": "", "publisher": "Editorial Ivrea"}
    assert all(CALL in url for url in source.asked) and len(source.asked) == 2


def test_biblioteca_nacional_da_el_tomo_de_ese_codigo_y_el_autor():
    assert books(None, KILL_MARC).find(KILL) == {"title": "Kill la kill", "number": 1, "author": "Kazuki Nakashima", "publisher": "Ivrea"}


def test_se_completan_entre_las_dos():
    found = books({"title": "Kill la Kill", "publishers": []}, KILL_MARC).find(KILL)
    assert found == {"title": "Kill la kill", "number": 1, "author": "Kazuki Nakashima", "publisher": "Ivrea"}
    found = books({"title": "Kill la Kill 1", "publishers": []}, KILL_MARC).find(KILL)
    assert found == {"title": "Kill la Kill", "number": 1, "author": "Kazuki Nakashima", "publisher": "Ivrea"}


def test_si_falla_una_vale_la_otra_y_si_fallan_las_dos_se_dice():
    assert books(SourceError("x"), KILL_MARC).find(KILL)["number"] == 1
    assert books(None, NOTHING).find(KILL) is None
    with pytest.raises(SourceError):
        books(SourceError("x"), SourceError("x")).find(KILL)
    with pytest.raises(SourceError):  # no se puede decir «no existe» si una no ha contestado
        books(None, SourceError("x")).find(KILL)


@pytest.mark.parametrize("junk", [b"<html>", b"[]", b"{", b"\xff\xff", b'{"title": 5}', b'{"title": null, "publishers": 3}'])
def test_respuestas_raras(junk):
    with pytest.raises(SourceError):
        books(junk, junk).find(KILL)


@pytest.fixture
def web():
    return FakeSource()


@pytest.fixture
def lib():
    return FakeBooks({FRIEREN: ("Frieren", 3), CALL: ("Call of the Night", 1)})


@pytest.fixture
def api(tmp_path, web, lib):
    return TestClient(base_url="http://localhost", app=create_app(tmp_path, demo=False, covers=web, books=lib))


def test_un_codigo_da_serie_tomo_y_portada(api, lib):
    r = api.get(f"/api/codigo/{FRIEREN}").json()
    assert (r["title"], r["number"], r["series_id"], r["owned"]) == ("Frieren", 3, None, False)
    assert r["cover"]["id"] == source_id("Frieren") and r["cover"]["file"] == "1.jpg" and r["author"]
    assert api.get(f"/api/codigo/{CALL}").json()["cover"] is None
    api.get(f"/api/codigo/{FRIEREN}")
    assert lib.calls == [FRIEREN, CALL]  # la segunda vez no sale a la red


def test_guardar_lo_escaneado(api):
    item = {"isbn": FRIEREN, "title": "Frieren", "numbers": "3", "publisher": "Norma", "cover": {"id": source_id("Frieren"), "original": "葬送", "lang": "ja"}}
    r = api.post("/api/escaneo", json={"items": [item, {"isbn": CALL, "title": "Call of the Night", "numbers": "1"}]})
    assert r.status_code == 201 and r.json() == {"added": 2}
    one, two = sorted(api.get("/api/estado").json()["series"], key=lambda s: s["title"], reverse=True)
    assert (one["title"], one["publisher"], one["original"], one["summary"]["owned"]) == ("Frieren", "Norma", "葬送", [3])
    again = api.get(f"/api/codigo/{FRIEREN}").json()
    assert (again["series_id"], again["number"], again["owned"]) == (one["id"], 3, True)
    assert two["cover_state"] is None


def test_otro_tomo_va_a_la_serie_que_ya_tienes_sin_cambiarla(api, lib):
    sid = api.post("/api/series", json={"title": "frieren", "publisher": "Mía", "numbers": "1"}).json()["id"]
    assert api.get(f"/api/codigo/{FRIEREN}").json()["series_id"] == sid
    api.post("/api/escaneo", json={"items": [{"isbn": FRIEREN, "title": "Frieren", "numbers": "3", "publisher": "Norma", "cover": {"id": source_id("Akira")}}]})
    [s] = api.get("/api/estado").json()["series"]
    assert (s["publisher"], s["summary"]["owned"], s["cover_state"]) == ("Mía", [1, 3], None)


def test_dos_tomos_de_una_serie_nueva_en_la_misma_tanda(api):
    items = [{"isbn": FRIEREN, "title": "Luna", "numbers": "1"}, {"isbn": CALL, "title": "LUNA", "numbers": "2"}]
    assert api.post("/api/escaneo", json={"items": items}).json() == {"added": 2}
    assert len(api.get("/api/estado").json()["series"]) == 1


def test_todo_o_nada(api):
    bad = api.post("/api/escaneo", json={"items": [{"isbn": FRIEREN, "title": "Luna", "numbers": "1"}, {"isbn": CALL, "title": "Luna", "numbers": "2-3"}]})
    assert bad.status_code == 422 and api.get("/api/estado").json()["series"] == []


def test_codigos_que_no_valen_o_no_se_conocen(tmp_path, api, lib):
    assert api.get("/api/codigo/9788467940001").status_code == 422
    assert api.get("/api/codigo/hola").status_code == 422
    r = api.get(f"/api/codigo/{KILL}")
    assert r.status_code == 200 and (r.json()["title"], r.json()["number"]) == ("", None)
    lib.down = True
    assert api.get("/api/codigo/9780306406157").status_code == 503
    off = TestClient(base_url="http://localhost", app=create_app(tmp_path / "off", demo=False))
    assert off.get(f"/api/codigo/{KILL}").json()["title"] == ""


def test_si_no_hay_portadas_el_codigo_sigue_valiendo(api, web):
    web.down = True
    r = api.get(f"/api/codigo/{FRIEREN}").json()
    assert (r["title"], r["cover"]) == ("Frieren", None)


def test_el_ejemplo_no_cuenta(tmp_path, web, lib):
    api = TestClient(base_url="http://localhost", app=create_app(tmp_path, demo=True, covers=web, books=lib))
    assert api.get(f"/api/codigo/{FRIEREN}").json()["series_id"] is None


def test_la_camara_solo_para_la_propia_app(api):
    assert "camera=(self)" in api.get("/").headers["permissions-policy"]


def test_eleccion_de_fuente():
    assert isinstance(codes.load("1"), Books) and codes.load("0") is None
    with pytest.raises(SystemExit):
        codes.load("x")


def test_manda_la_fuente_que_sabe_el_tomo():
    one_piece = marc([("020", [("a", "9788491539445"), ("z", KILL)]), ("245", [("a", "One Piece nº 014 :"), ("b", "Instinto")])])
    found = books({"title": "Instinto", "publishers": ["Planeta"]}, one_piece).find(KILL)
    assert (found["title"], found["number"], found["publisher"]) == ("One Piece", 14, "Planeta")


def option(n, title, author, *names):
    from app.covers import Option
    return Option(f"00000000-0000-4000-8000-0000000000{n:02d}", title, "", author, 2000, "ja", None, [title, *names])


def test_portada_de_la_serie_y_no_de_una_derivada(api, web):
    web.library["x"] = [option(1, "DARLING in the FRANXX!", "mato"), option(2, "DARLING in the FRANXX", "Yabuki Kentarou")]
    guess = api.app.state.covers.guess
    assert guess("Darling in the Franxx", "")["id"].endswith("02")
    assert guess("Darling in the Franxx!", "Kentaro Yabuki")["id"].endswith("02")


def test_portada_por_autor_si_mangadex_la_llama_de_otra_forma(api, web):
    web.library["x"] = [option(3, "Takopii no Genzai", "Taizan5"), option(4, "Takopi club", "Otra")]
    guess = api.app.state.covers.guess
    assert guess("El pecado original de Takopi", "Taizan 5")["id"].endswith("03")
    assert guess("El pecado original de Takopi", "") is None


@pytest.mark.parametrize("edition, other, result", [
    ("Undead unluck", "Undead Unluck", "Undead Unluck"), ("ONE PIECE", "One Piece", "One Piece"), ("Oshi no Ko", "【Oshi no Ko】", "Oshi no Ko"),
    ("Darling in the Franxx", "DARLING in the FRANXX", "Darling in the Franxx"), ("El pecado original de Takopi", "Takopii no Genzai", "El pecado original de Takopi"),
    ("Kill la kill", "KILL la KILL", "Kill la kill"), ("Hima-Ten!", "Himaten!", "Hima-Ten!")])
def test_titulo_bien_escrito(edition, other, result):
    assert codes.tidy(edition, other) == result


def test_un_titulo_enorme_no_atasca():
    import time
    start = time.perf_counter()
    for junk in ("/ " * 400_000 + "x", "a, " * 300_000, "n. " * 300_000 + "1", "(" * 900_000):
        assert len(split_title(junk)[0]) <= 300
    assert time.perf_counter() - start < 1
