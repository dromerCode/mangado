import json
from pathlib import Path

import pytest

from app.match import Barcode, Guess, Line, Reading, build_proposals, find_title

CATALOG = [{"title": t, "alt": a, "author": w} for t, a, w in json.loads((Path(__file__).parent.parent / "app/catalog.json").read_text())]


def lomo(x, title, number, conf=0.95):
    """Un lomo de pie: título en vertical y número debajo."""
    lines = [Line(title, conf, (x, 0.1, x + 0.03, 0.6))]
    return lines + ([Line(str(number), conf, (x + 0.005, 0.8, x + 0.025, 0.83))] if number is not None else [])


@pytest.mark.parametrize("text, title, number", [
    ("CHAINSAW MAN", "Chainsaw Man", None), ("CHAINSAWMAN12", "Chainsaw Man", 12), ("Kaiju No. 8", "Kaiju No. 8", None),
    ("KAIJU No.8 11", "Kaiju No. 8", 11), ("MOB PSYCHO 100", "Mob Psycho 100", None), ("Una voz silenciosa 3", "Una voz silenciosa", 3),
    ("Tokyo Ghoul:re 4", "Tokyo Ghoul:re", 4), ("Tokyo Ghoul 4", "Tokyo Ghoul", 4), ("CHA1NSAW MAN", "Chainsaw Man", None),
    ("Shingeki no Kyojin", "Ataque a los titanes", None), ("NANA 7", "Nana", 7), ("20th Century Boys", "20th Century Boys", None),
])
def test_encuentra(text, title, number):
    entry, n, _ = find_title(text, CATALOG)
    assert (entry["title"], n) == (title, number)


@pytest.mark.parametrize("text", ["PLANETA COMIC", "norma editorial", "Tatsuki Fujimoto", "IVREA", "Banana", "12", "Shonen", "MANGA", "Boku", "milky way ediciones", "TAKOPI"])
def test_no_se_inventa_series(text):
    assert find_title(text, CATALOG) is None


def test_todo_el_catalogo_se_encuentra_a_si_mismo():
    assert [c["title"] for c in CATALOG if find_title(c["title"].upper(), CATALOG)[0] is not c] == []


def test_cada_numero_va_a_su_lomo():
    lines = lomo(0.10, "CHAINSAW MAN", 3) + lomo(0.15, "CHAINSAW MAN", 4) + lomo(0.20, "AKIRA", 1) + lomo(0.25, "AKIRA", None)
    got = build_proposals(Reading(lines=lines), [], CATALOG)["proposals"]
    by = {p["title"]: p for p in got}
    assert by["Chainsaw Man"]["numbers"] == [3, 4] and by["Chainsaw Man"]["unnumbered"] == 0
    assert by["Akira"]["numbers"] == [1] and by["Akira"]["unnumbered"] == 1


def test_libros_apilados():
    lines = [Line("DEATH NOTE", 0.9, (0.1, 0.2, 0.5, 0.24)), Line("5", 0.9, (0.7, 0.205, 0.72, 0.235)),
             Line("DEATH NOTE", 0.9, (0.1, 0.3, 0.5, 0.34)), Line("6", 0.9, (0.7, 0.305, 0.72, 0.335))]
    assert build_proposals(Reading(lines=lines), [], CATALOG)["proposals"][0]["numbers"] == [5, 6]


def test_titulo_partido():
    lines = [Line("VINLAND", 0.9, (0.1, 0.1, 0.13, 0.3)), Line("SAGA", 0.9, (0.1, 0.32, 0.13, 0.45)), Line("2", 0.9, (0.105, 0.8, 0.125, 0.83))]
    got = build_proposals(Reading(lines=lines), [], CATALOG)
    assert [(p["title"], p["numbers"]) for p in got["proposals"]] == [("Vinland Saga", [2])]
    assert got["unknown_text"] == []


def test_lo_que_ya_tienes_se_aparta_y_tu_nombre_manda():
    mia = {"id": 5, "title": "Guardianes de la noche", "alt": ["Demon Slayer"], "owned": [1], "isbns": {}}
    lines = lomo(0.1, "DEMON SLAYER", 1) + lomo(0.2, "GUARDIANES DE LA NOCHE", 2)
    got = {p["title"]: p for p in build_proposals(Reading(lines=lines), [mia], CATALOG)["proposals"]}
    assert got["Guardianes de la noche"]["series_id"] == 5
    assert 2 in got["Guardianes de la noche"]["numbers"]
    assert got["Guardianes de la noche"]["owned_already"] == [1]


def test_lo_desconocido_sale_como_desconocido():
    got = build_proposals(Reading(lines=lomo(0.1, "Serie que no conoce nadie", 1)), [], CATALOG)
    assert got["proposals"] == []
    assert got["unknown_text"][0]["text"] == "Serie que no conoce nadie"


def test_codigos():
    mia = {"id": 5, "title": "Akira", "alt": [], "owned": [], "isbns": {"9780306406157": 2}}
    box = (0, 0, 1, 1)
    got = build_proposals(Reading(barcodes=[Barcode("9780306406157", box), Barcode("9791234567896", box)]), [mia], CATALOG)
    assert (got["proposals"][0]["series_id"], got["proposals"][0]["numbers"]) == (5, [2])
    assert [c["isbn"] for c in got["unknown_codes"]] == ["9791234567896"]


def test_un_modelo_de_vision_puede_proponer_series_fuera_del_catalogo():
    got = build_proposals(Reading(guesses=[Guess("Rarísima", 3, 0.8, (0, 0, 1, 1))]), [], CATALOG)["proposals"][0]
    assert (got["title"], got["numbers"], got["series_id"]) == ("Rarísima", [3], None)


def test_cifra_dudosa_no_hereda_confianza_del_titulo():
    lines = lomo(.1, "Akira", 3)
    lines[1].confidence = .64
    group = build_proposals(Reading(lines=lines), [], CATALOG)["proposals"][0]
    assert group["evidence"][0]["confidence"] == .64
    assert group["numbers"] == [3]
    assert lines[0].confidence == .95
