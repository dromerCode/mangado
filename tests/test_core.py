from datetime import date

import pytest

from app import core

HOY = date(2026, 12, 22)


def tomo(number, owned=False, release=None, dismissed=False, price=None, acquired=None):
    return {"number": number, "owned": owned, "release_date": release, "dismissed": dismissed, "price": price, "acquired_on": acquired}


def serie(volumes, **extra):
    return {"id": 1, "title": "Prueba", "published": None, "status": "abierta", "follow": True, "publisher": "", "location": "",
            "volumes": volumes, **extra}


@pytest.mark.parametrize("text, numbers", [
    ("1-4, 7", [1, 2, 3, 4, 7]), ("3", [3]), ("1 – 3 5", [1, 2, 3, 5]), ("5,5,2", [2, 5]), ("0", [0]), ("", []),
])
def test_parse_numbers(text, numbers):
    assert core.parse_numbers(text) == numbers


@pytest.mark.parametrize("text", ["doce", "4-1", "1-", "1000", "-3", "1-2-3"])
def test_parse_numbers_rechaza(text):
    with pytest.raises(ValueError):
        core.parse_numbers(text)


def test_format_numbers_es_la_vuelta():
    assert core.format_numbers([1, 2, 3, 5, 9, 8]) == "1-3, 5, 8-9"
    assert core.parse_numbers(core.format_numbers([1, 2, 3, 5])) == [1, 2, 3, 5]


def test_faltan_los_huecos_y_la_cola():
    s = core.summarize(serie([tomo(1, True), tomo(3, True)], published=5), HOY)
    assert s["missing"] == [2, 4, 5]
    assert not s["up_to_date"]


def test_lo_anunciado_no_falta_todavia_y_el_dia_que_sale_si():
    volumes = [tomo(1, True), tomo(2, release="2026-12-22"), tomo(3, release="2026-12-23")]
    s = core.summarize(serie(volumes, published=1), HOY)
    assert (s["missing"], s["upcoming"], s["published"]) == ([2], [3], 2)


def test_publicados_nunca_por_debajo_de_lo_que_tienes():
    assert core.summarize(serie([tomo(9, True)], published=4), HOY)["published"] == 9


def test_completa_solo_si_la_serie_acabo_y_no_falta_nada():
    todos = [tomo(1, True), tomo(2, True)]
    assert core.summarize(serie(todos, published=2, status="completa"), HOY)["complete"]
    assert not core.summarize(serie(todos, published=2), HOY)["complete"]
    assert not core.summarize(serie(todos, published=3, status="completa"), HOY)["complete"]
    assert not core.summarize(serie([], status="completa"), HOY)["complete"]


def test_avisos():
    volumes = [tomo(1, True, "2026-01-01"), tomo(2, release="2026-12-01"), tomo(3, release="2026-12-22"),
               tomo(4, release="2027-01-01"), tomo(5, release="2026-11-01", dismissed=True)]
    assert [n["number"] for n in core.notices([serie(volumes)], HOY)] == [3, 2]
    assert core.notices([serie(volumes, follow=False)], HOY) == []


def test_estadisticas():
    a = serie([tomo(1, True, price=9.5, acquired="2026-12-02"), tomo(2, True), tomo(3)], publisher="Ivrea", published=3)
    b = serie([tomo(1, True, price=8, acquired="2020-01-01")], status="completa", published=1, location="Salón")
    s = core.stats([a, b], HOY)
    assert (s["volumes"], s["series"], s["complete"], s["missing"]) == (3, 2, 1, 1)
    assert (s["spent"], s["priced"], s["undated"]) == (17.5, 2, 1)
    assert s["by_publisher"] == [{"label": "Ivrea", "count": 2}, {"label": "Sin apuntar", "count": 1}]
    assert len(s["by_month"]) == 12 and s["by_month"][-1] == {"month": "2026-12", "count": 1}
    assert s["by_month"][0]["month"] == "2026-01"


@pytest.mark.parametrize("code, ok", [("9788467917599", False), ("978-0-306-40615-7", True), ("9780306406158", False), ("8412345678905", False), ("", False)])
def test_isbn(code, ok):
    assert core.valid_isbn(code) is ok
