import json

import pytest

from app import covers
from app.covers import MangaDex, Option, language, matching

UUID = "00000000-0000-4000-8000-0000000000{:02d}"


def option(n=1, title="Akira", author="Katsuhiro Otomo", names=None, **extra):
    return Option(id=UUID.format(n), title=title, names=names or [title], original="", author=author, year=None, lang="ja", cover=None, **extra)


# --- elegir serie ---------------------------------------------------------------------------------------------------
def test_acepta_titulo_y_autor_y_rechaza_otro_autor():
    good, other = option(1), option(2, author="Otra Persona")
    assert matching([other, good], "Akira", [], "Katsuhiro Otomo") == [good]
    assert matching([other], "Akira", [], "Katsuhiro Otomo") == []


def test_casa_por_alias_y_sin_acentos():
    found = option(names=["Tongari Boushi no Atelier"], author="SHIRAHAMA Kamome")
    assert matching([found], "Átelier of Witch", ["Tongari Bôshi no Atelier", "tongari-boushi no atelier"], "Kamome Shirahama") == [found]
    assert matching([found], "Atelier", [], "Kamome Shirahama") == []


def test_casa_un_titulo_japones():
    found = option(names=["葬送のフリーレン"], author="Yamada Kanehito")
    assert matching([found], "葬送のフリーレン", [], "Yamada Kanehito") == [found]
    assert matching([found], "鬼滅の刃", [], "Yamada Kanehito") == []


def test_sin_autor_solo_vale_un_resultado():
    a, b = option(1), option(2, author="Otra Persona")
    assert matching([a, option(3, title="Akira Club")], "Akira", [], "") == [a]
    assert matching([a, b], "Akira", [], "") == []


def test_un_solo_idioma_por_serie():
    vols = {1: {"ja": "a.jpg", "es": "b.jpg"}, 2: {"ja": "c.jpg", "es": "d.jpg"}, 3: {"ja": "e.jpg"}}
    assert language(vols, [1, 2], "ja") == "es"
    assert language(vols, [1, 3], "ja") == "ja"
    assert language(vols, [], "ja") == "ja"


# --- hablar con MangaDex --------------------------------------------------------------------------------------------
class Web:
    """Contesta por orden y apunta lo que se le pide."""
    def __init__(self, *answers):
        self.answers, self.urls = list(answers), []

    def __call__(self, url):
        self.urls.append(url)
        answer = self.answers.pop(0)
        return answer if isinstance(answer, bytes) else json.dumps(answer).encode()


def dex(*answers):
    web = Web(*answers)
    return MangaDex(get=web, pause=0), web


def test_buscar_lee_titulos_autor_y_portada():
    source, web = dex({"data": [{"id": UUID.format(1), "attributes": {
        "title": {"en": "Akira"}, "altTitles": [{"ja": "アキラ"}, {"es": "Akira (color)"}], "year": 1982, "originalLanguage": "ja"},
        "relationships": [{"type": "author", "attributes": {"name": "Ootomo Katsuhiro"}}, {"type": "cover_art", "attributes": {"fileName": "x.jpg"}}]}]})
    [found] = source.search("Akira", [])
    assert (found.title, found.original, found.author, found.year, found.lang, found.cover) == ("Akira", "アキラ", "Ootomo Katsuhiro", 1982, "ja", "x.jpg")
    assert found.names == ["Akira", "アキラ", "Akira (color)"]
    assert "title=Akira" in web.urls[0]


def test_cuentan_todos_los_autores_y_el_dibujante():
    people = [{"type": kind, "attributes": {"name": name}} for kind, name in [("author", "Yamada Kanehito"), ("author", "Otra"), ("artist", "Abe Tsukasa")]]
    source, _ = dex({"data": [{"id": UUID.format(1), "attributes": {"title": {"en": "Frieren"}, "altTitles": []}, "relationships": people}]})
    assert matching(source.search("Frieren", []), "Frieren", [], "Tsukasa Abe")


def test_buscar_prueba_los_alias_y_no_repite():
    row = {"id": UUID.format(1), "attributes": {"title": {"en": "X"}, "altTitles": []}, "relationships": []}
    source, web = dex({"data": [row]}, {"data": [row]})
    assert len(source.search("Una cosa", ["Otra"])) == 1
    assert len(web.urls) == 2


def cover(volume, locale="ja", name="a.jpg"):
    return {"attributes": {"volume": volume, "locale": locale, "fileName": name}}


def test_tomos_con_portada_por_paginas():
    first = [cover("1"), cover("1", "es", "b.jpg"), cover("1", "ja", "otra.jpg"), cover("1.5"), cover(None)] + [cover("2")] * 95
    source, web = dex({"data": first, "total": 101}, {"data": [cover("3", name="c.jpg")], "total": 101})
    assert source.volumes(UUID.format(1)) == {1: {"ja": "a.jpg", "es": "b.jpg"}, 2: {"ja": "a.jpg"}, 3: {"ja": "c.jpg"}}
    assert "offset=100" in web.urls[1]


def test_no_pide_nada_con_un_id_o_un_archivo_raros():
    source, web = dex()
    for work in (lambda: source.volumes("../otra"), lambda: source.image(UUID.format(1), "../a.jpg"), lambda: source.image("x/y", "a.jpg")):
        with pytest.raises(ValueError):
            work()
    assert web.urls == []


def test_una_respuesta_sin_sentido_es_un_error_controlado():
    for junk in (b"<html>", [], {"data": 3}, {"data": [{"id": 1}]}):
        source, _ = dex(junk)
        with pytest.raises(covers.SourceError):
            source.search("Akira", [])
