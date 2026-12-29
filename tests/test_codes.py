"""Del código de barras al tomo: Open Library, la Biblioteca Nacional y lo que ya sabe la app."""
import json

import pytest
from starlette.testclient import TestClient

from app import codes
from app.codes import Books, split_title
from app.covers import MangaDex, SourceError
from app.main import create_app
from tests.tools.fake_covers import FakeBooks, FakeSource, source_id

KILL, CALL, FRIEREN = "9788416604159", "9788419383587", "9788467940008"


@pytest.mark.parametrize("text, title, number", [
    ("Call of the Night 01", "Call of the Night", 1), ("Undead unluck  1", "Undead unluck", 1), ("Undead unluck n.7", "Undead unluck", 7),
    ("UNDEAD UNLUCK N.6", "UNDEAD UNLUCK", 6), ("Chainsaw Man, Vol. 4", "Chainsaw Man", 4), ("Hima-Ten! volumen 1", "Hima-Ten!", 1),
    ("ONE PIECE Nº 14", "ONE PIECE", 14), ("Kaiju nº 8 12", "Kaiju nº 8", 12), ("Nana", "Nana", None), ("Berserk (tomo 3)", "Berserk", 3),
    ("Kill la kill /", "Kill la kill", None), ("Mob Psycho 100", "Mob Psycho 100", None), ("7", "7", None), ("", "", None),
    ("Akira 2019", "Akira 2019", None), ("JoJo's Bizarre Adventure Parte 1", "JoJo's Bizarre Adventure Parte 1", None),
    ("JoJo's Bizarre Adventure Parte 1: Phantom Blood 2", "JoJo's Bizarre Adventure Parte 1: Phantom Blood", 2)])
def test_separa_titulo_y_tomo(text, title, number):
    assert split_title(text) == (title, number)


def marc(fields, count=1):
    rows = "".join(f'<datafield tag="{tag}">' + "".join(f'<subfield code="{c}">{v}</subfield>' for c, v in subs) + "</datafield>" for tag, subs in fields)
    record = f'<record xmlns="http://www.loc.gov/MARC21/slim">{rows}</record>' if count else ""
    return f'<r xmlns="http://www.loc.gov/zing/srw/"><numberOfRecords>{count}</numberOfRecords><records>{record}</records></r>'.encode()


NOTHING = marc([], 0)
KILL_MARC = marc([("020", [("a", "978-84-16604-14-2"), ("q", "obra completa")]), ("020", [("a", "978-84-16604-15-9"), ("q", "v. 1")]),
                  ("100", [("a", "Nakashima, Kazuki"), ("d", "1959-")]), ("245", [("a", "Kill la kill /"), ("c", "guion, Trigger")]), ("260", [("b", "Ivrea,")])])


def shop(title, *people, isbn="978-84-16604-15-9"):
    names = " / ".join(f'<a href="#" class="author" title="Vida y obra"> {name} </a>' for name in people)
    return f'<h1>TodosTusLibros</h1><h1 class="title">{title}</h1> <h2 class="author"> {names} </h2><dd>{isbn}</dd>'.encode()


def books(library=None, bne=NOTHING, shops=None):
    asked = []

    def get(url):
        asked.append(url)
        reply = bne if "bne.es" in url else shops if "todostuslibros" in url else library
        if isinstance(reply, Exception):
            raise reply
        return json.dumps(reply).encode() if isinstance(reply, dict) else reply
    source = Books(get, shops=True)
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


@pytest.mark.parametrize("title, people, found", [
    ("El pecado original de Takopi 1 (Shônen)", ["Taizan 5"], ("El pecado original de Takopi", 1, "Taizan 5")),
    ("KINDERGARTEN WARS 01. ED. PROMOCIONAL", ["YOU CHIBA"], ("Kindergarten Wars", 1, "You Chiba")),
    ("HIMA-TEN! VOL. 01", ["GENKI ONO"], ("Hima-ten!", 1, "Genki Ono")),
    ("Dragon Ball Super n&ordm; 24", ["Akira Toriyama", "TOYOTARO"], ("Dragon Ball Super", 24, "Akira Toriyama")),
    ("Jojo&#039;s Bizarre Adventure Parte 1: Phantom Blood 1", [], ("Jojo's Bizarre Adventure Parte 1: Phantom Blood", 1, "")),
    ("Solanin (integral)", ["Inio Asano"], ("Solanin", None, "Inio Asano"))])
def test_las_librerias_saben_lo_que_no_esta_en_los_catalogos(title, people, found):
    source = books(None, NOTHING, shop(title, *people))
    book = source.find(KILL)
    assert (book["title"], book["number"], book["author"]) == found
    assert len(source.asked) == 3


def test_a_las_librerias_solo_se_les_pregunta_si_hace_falta():
    source = books({"title": "Kill la Kill 1"}, NOTHING, shop("Otra cosa 5"))
    assert source.find(KILL)["title"] == "Kill la Kill" and len(source.asked) == 2
    found = books({"title": "Kill la Kill", "publishers": ["Ivrea"]}, NOTHING, shop("Kill la Kill 1", "Ryo Akizuki")).find(KILL)
    assert (found["number"], found["author"], found["publisher"]) == (1, "Ryo Akizuki", "Ivrea")  # nadie decía el tomo
    assert books({"title": "Kill la Kill"}, NOTHING, SourceError("x")).find(KILL)["title"] == "Kill la Kill"
    assert books(SourceError("x"), SourceError("x"), shop("Kill la Kill 1")).find(KILL)["number"] == 1
    for reply in (SourceError("x"), b"<html>", b"\xff\xff", shop("Otro libro 3", isbn="978-84-19412-44-7")):  # ni idea de si existe
        with pytest.raises(SourceError):
            books(None, NOTHING, reply).find(KILL)


def test_una_parte_no_es_un_tomo():
    jojo = {"title": "Jojo's Bizarre Adventure Parte 1", "subtitle": "Phantom Blood 2"}
    assert books(jojo).find(KILL)["title"] == "Jojo's Bizarre Adventure Parte 1: Phantom Blood"
    assert books(jojo).find(KILL)["number"] == 2
    assert books({"title": "Akira 1", "subtitle": "Tetsuo"}).find(KILL)["title"] == "Akira"


def test_a_las_librerias_no_se_les_pregunta_si_no_lo_pides(monkeypatch):
    """Es la web de unas tiendas, no un servicio abierto: que lo encienda quien quiera."""
    asked = []
    assert Books(lambda url: asked.append(url)).find(KILL) is None and len(asked) == 2
    assert codes.load("0", "1") is None
    for choice, names in (("0", ["Open Library", "Biblioteca Nacional de España"]), ("1", ["Open Library", "Biblioteca Nacional de España", "TodosTusLibros"])):
        assert [c["name"] for c in codes.load("1", choice).credits] == names
    with pytest.raises(SystemExit):
        codes.load("1", "si")


def test_se_dice_de_donde_sale_cada_cosa(tmp_path):
    """MangaDex lo exige para usar su API, y a los demás se lo debemos igual."""
    def credits(name, **sources):
        return TestClient(base_url="http://localhost", app=create_app(tmp_path / name, **sources)).get("/api/estado").json()["credits"]
    assert credits("sin") == {"covers": [], "codes": []}
    both = credits("con", covers=MangaDex(), books=Books())
    assert both["covers"] == [{"name": "MangaDex", "url": "https://mangadex.org"}]
    assert [c["url"] for c in both["codes"]] == ["https://openlibrary.org", "https://www.bne.es"]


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
    return TestClient(base_url="http://localhost", app=create_app(tmp_path, covers=web, books=lib))


def test_un_codigo_da_serie_tomo_y_portada(api, lib):
    r = api.get(f"/api/codigo/{FRIEREN}").json()
    assert (r["title"], r["number"], r["series_id"], r["owned"]) == ("Frieren", 3, None, False)
    assert r["cover"]["id"] == source_id("Frieren") and r["cover"]["file"] == "1.jpg" and r["author"]
    assert api.get(f"/api/codigo/{CALL}").json()["cover"] is None
    api.get(f"/api/codigo/{FRIEREN}")
    assert lib.calls == [FRIEREN, CALL]  # la segunda vez no sale a la red


def test_guardar_lo_escaneado(api):
    item = {"isbn": FRIEREN, "title": "Frieren", "numbers": "3", "cover": {"id": source_id("Frieren"), "original": "葬送", "lang": "ja"}}
    r = api.post("/api/apuntar", json={"items": [item, {"isbn": CALL, "title": "Call of the Night", "numbers": "1"}]})
    assert r.status_code == 201 and r.json()["added"] == 2
    one, two = sorted(api.get("/api/estado").json()["series"], key=lambda s: s["title"], reverse=True)
    assert (one["title"], one["original"], one["summary"]["owned"]) == ("Frieren", "葬送", [3])
    again = api.get(f"/api/codigo/{FRIEREN}").json()
    assert (again["series_id"], again["number"], again["owned"]) == (one["id"], 3, True)
    assert two["cover_state"] is None


def test_otro_tomo_va_a_la_serie_que_ya_tienes_sin_cambiarla(api, lib):
    sid = api.post("/api/apuntar", json={"items": [{"title": "frieren", "author": "Mía", "numbers": "1"}]}).json()["series"][0]
    assert api.get(f"/api/codigo/{FRIEREN}").json()["series_id"] == sid
    api.post("/api/apuntar", json={"items": [{"isbn": FRIEREN, "title": "Frieren", "numbers": "3", "cover": {"id": source_id("Akira")}}]})
    [s] = api.get("/api/estado").json()["series"]
    assert (s["author"], s["summary"]["owned"], s["cover_state"]) == ("Mía", [1, 3], None)


def test_dos_tomos_de_una_serie_nueva_en_la_misma_tanda(api):
    items = [{"isbn": FRIEREN, "title": "Luna", "numbers": "1"}, {"isbn": CALL, "title": "LUNA", "numbers": "2"}]
    assert api.post("/api/apuntar", json={"items": items}).json()["added"] == 2
    assert len(api.get("/api/estado").json()["series"]) == 1


def test_todo_o_nada(api):
    bad = api.post("/api/apuntar", json={"items": [{"isbn": FRIEREN, "title": "Luna", "numbers": "1"}, {"isbn": CALL, "title": "Luna", "numbers": "2-3"}]})
    assert bad.status_code == 422 and api.get("/api/estado").json()["series"] == []


def test_codigos_que_no_valen_o_no_se_conocen(tmp_path, api, lib):
    assert api.get("/api/codigo/9788467940001").status_code == 422
    assert api.get("/api/codigo/hola").status_code == 422
    r = api.get(f"/api/codigo/{KILL}")
    assert r.status_code == 200 and (r.json()["title"], r.json()["number"]) == ("", None)
    lib.down = True
    assert api.get("/api/codigo/9780306406157").status_code == 503
    off = TestClient(base_url="http://localhost", app=create_app(tmp_path / "off"))
    assert off.get(f"/api/codigo/{KILL}").json()["title"] == ""


def test_si_no_hay_portadas_el_codigo_sigue_valiendo(api, web):
    web.down = True
    r = api.get(f"/api/codigo/{FRIEREN}").json()
    assert (r["title"], r["cover"]) == ("Frieren", None)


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
    web.library["x"].pop()
    assert guess("El pecado original de Takopi", "")["id"].endswith("03")


def test_portada_de_una_parte_o_de_una_edicion(api, web):
    web.library["x"] = [option(5, "JoJo no Kimyou na Bouken: Part 7 - Steel Ball Run Color-ban", "Araki Hirohiko", "JoJo: Steel Ball Run"),
                        option(6, "JoJo: Steel Ball Run", "Araki Hirohiko"), option(7, "JoJo Parte 8", "Araki Hirohiko"), option(8, "Berserk", "Miura")]
    guess = api.app.state.covers.guess
    assert guess("Steel Ball Run", "")["id"].endswith(("05", "06"))
    assert guess("Reedición maximum berserk", "")["id"].endswith("08")
    assert guess("Otra cosa Parte", "Hirohiko Araki") is None  # «parte» no dice nada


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
    for junk in (shop("ed. " * 200_000 + "1"), shop("(" * 900_000), b'<h1 class="title">' * 40_000, b'<h2 class="author"><a ' * 40_000 + shop("Akira 1")):
        try:
            books(None, NOTHING, junk).find(KILL)
        except SourceError:
            pass
    assert time.perf_counter() - start < 1
