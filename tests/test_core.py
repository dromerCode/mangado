import pytest

from app import core


def tomo(number, state=""):
    return {"number": number, "owned": state == "tengo", "wanted": state == "quiero", "dismissed": state == "nada"}


def summary(*volumes, follow=True):
    return core.summarize({"follow": follow, "volumes": list(volumes)})


@pytest.mark.parametrize("text, numbers", [
    ("1-4, 7", [1, 2, 3, 4, 7]), ("3", [3]), ("1 – 3 5", [1, 2, 3, 5]), ("5,5,2", [2, 5]), ("0", [0]), ("", []),
])
def test_parse_numbers(text, numbers):
    assert core.parse_numbers(text) == numbers


@pytest.mark.parametrize("text", ["doce", "4-1", "1-", "1000", "-3", "1-2-3"])
def test_parse_numbers_rechaza(text):
    with pytest.raises(ValueError):
        core.parse_numbers(text)


def test_los_huecos_se_quieren_solos_y_la_cola_no():
    s = summary(tomo(1, "tengo"), tomo(3, "tengo"), tomo(4))
    assert s == {"owned": [1, 3], "wanted": [2], "gaps": [2]}


def test_lo_marcado_se_junta_con_los_huecos():
    s = summary(tomo(1, "tengo"), tomo(2, "quiero"), tomo(4, "tengo"), tomo(9, "quiero"))
    assert (s["wanted"], s["gaps"]) == ([2, 3, 9], [2, 3])


def test_lo_quitado_no_es_un_hueco():
    assert summary(tomo(2, "nada"), tomo(3, "tengo"))["wanted"] == [1]


def test_sin_completar_solo_cuenta_lo_marcado():
    s = summary(tomo(3, "tengo"), tomo(5, "quiero"), follow=False)
    assert (s["wanted"], s["gaps"]) == ([5], [])


def test_serie_vacia_y_tomo_cero():
    assert summary() == {"owned": [], "wanted": [], "gaps": []}
    assert summary(tomo(0, "tengo"))["wanted"] == []


@pytest.mark.parametrize("code, ok", [("9788467917599", False), ("978-0-306-40615-7", True), ("9780306406158", False), ("8412345678905", False), ("", False)])
def test_isbn(code, ok):
    assert core.valid_isbn(code) is ok
