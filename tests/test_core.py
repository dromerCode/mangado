import pytest

from app import core


def tomo(number, state=""):
    return {"number": number, "owned": state == "tengo", "wanted": state == "quiero"}


def summary(*volumes, **extra):
    return core.summarize({"title": "Akira", "volumes": list(volumes), **extra})


@pytest.mark.parametrize("text, numbers", [
    ("1-4, 7", [1, 2, 3, 4, 7]), ("3", [3]), ("1 – 3 5", [1, 2, 3, 5]), ("5,5,2", [2, 5]), ("0", [0]), ("", []),
])
def test_parse_numbers(text, numbers):
    assert core.parse_numbers(text) == numbers


@pytest.mark.parametrize("text", ["doce", "4-1", "1-", "1000", "-3", "1-2-3"])
def test_parse_numbers_rechaza(text):
    with pytest.raises(ValueError):
        core.parse_numbers(text)


def test_lo_que_falta_se_dice_pero_no_se_quiere_solo():
    s = summary(tomo(1, "tengo"), tomo(3, "tengo"), tomo(4))
    assert s == {"owned": [1, 3], "wanted": [], "missing": [2]}


def test_quiero_es_solo_lo_marcado():
    s = summary(tomo(1, "tengo"), tomo(2, "quiero"), tomo(4, "tengo"), tomo(9, "quiero"))
    assert (s["wanted"], s["missing"]) == ([2, 9], [3])


def test_sabiendo_cuantos_hay_tambien_faltan_los_de_despues():
    volumes = tomo(1, "tengo"), tomo(3, "tengo"), tomo(5, "quiero")
    assert summary(*volumes, last=6)["missing"] == [2, 4, 6]
    assert summary(*volumes, last=2)["missing"] == [2]  # tienes más de los que dicen que hay
    assert summary(tomo(2, "quiero"), last=6)["missing"] == []  # si no la has empezado, no te falta nada


def test_manda_cuantos_dices_tu():
    assert summary(tomo(1, "tengo"), last=6, published=3)["missing"] == [2, 3]
    assert summary(tomo(1, "tengo"), published=2)["missing"] == [2]


@pytest.mark.parametrize("title, other", [
    ("Berserk (Maximum)", True), ("Reedición maximum berserk", True), ("Dragon Ball Ultimate Edition", True), ("Monster Kanzenban", True),
    ("Berserk", False), ("Master Keaton", False), ("Ultimate Muscle", False), ("Dragon Ball (nueva edición)", False)])
def test_las_ediciones_con_varios_tomos_en_uno_no_cuentan_como_las_japonesas(title, other):
    assert core.regrouped(title) is other
    assert summary(tomo(1, "tengo"), title=title, last=3)["missing"] == ([] if other else [2, 3])
    assert summary(tomo(1, "tengo"), title=title, last=9, published=3)["missing"] == [2, 3]


def test_serie_vacia_y_tomo_cero():
    assert summary() == {"owned": [], "wanted": [], "missing": []}
    assert summary(tomo(0, "tengo"))["missing"] == []


@pytest.mark.parametrize("code, ok", [("9788467917599", False), ("978-0-306-40615-7", True), ("9780306406158", False), ("8412345678905", False), ("", False)])
def test_isbn(code, ok):
    assert core.valid_isbn(code) is ok


@pytest.mark.parametrize("a, b, same", [
    ("Pokémon", "POKEMON!", True), ("Una voz  silenciosa", "una vozsilenciosa", True), ("東京 喰種", "東京喰種", True),
    ("東京 2020", "大阪 2020", False), ("ガ", "カ", False), ("나 혼자만 레벨업", "나 혼자만", False), ("Akira", "Akira 2", False)])
def test_dos_titulos_son_el_mismo_en_cualquier_alfabeto(a, b, same):
    assert (core.squash(a) == core.squash(b)) is same
    assert core.squash(a)
