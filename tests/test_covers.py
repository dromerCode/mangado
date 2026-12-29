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


def test_sin_autor_dos_ediciones_de_la_misma_persona_son_la_misma_serie():
    a, b = option(1), option(2, names=["Akira (color)", "Akira"])
    assert matching([a, b], "Akira", [], "") == [a, b]


def test_el_autor_se_reconoce_aunque_se_escriba_distinto():
    assert matching([option(author="Taizan5, Otra")], "Akira", [], "Taizan 5") and matching([option(author="Ono Genki")], "Akira", [], "Genki Ono")


ROAD = "JoJo no Kimyou na Bouken: Part 7 - Steel Ball Run"


def test_vale_el_nombre_de_la_parte():
    road = option(title=ROAD, author="Araki Hirohiko")
    assert matching([road], "Steel Ball Run", [], "") == [road]
    assert matching([road], "JoJo's Bizarre Adventure Parte 7: Steel Ball Run", [], "Hirohiko Araki") == [road]
    assert matching([road], "Otra carrera: Steel Ball Run", [], "") == []
    assert matching([road], "JoJo no Kimyou na Bouken", [], "") == []  # al revés no: un derivado no es la serie
    assert matching([option(1, "Steel Ball Run", "Otra"), road], "Steel Ball Run", [], "")[0].title == "Steel Ball Run"


@pytest.mark.parametrize("title, plain", [
    ("Reedición maximum berserk", "berserk"), ("Berserk (Maximum)", "Berserk"), ("Monster: Kanzenban", "Monster"), ("Akira", "Akira"),
    ("Dragon Ball. Edición de lujo", "Dragon Ball"), ("Nana (2 en 1)", "Nana"), ("Maximum", "Maximum"), ("Master Keaton", "Master Keaton")])
def test_la_edicion_no_es_parte_del_nombre(title, plain):
    assert covers.plain_title(title) == plain


def test_casa_quitando_la_edicion():
    berserk, other = option(1, "Berserk", "Miura Kentarou"), option(2, "Berserk Gaiden", "Miura Kentarou")
    assert matching([other, berserk], "Reedición maximum berserk", [], "") == [berserk]


def test_pistas_para_buscar_un_titulo_traducido():
    assert covers.clues("El pecado original de Takopi") == ["Takopi", "pecado"]
    assert covers.clues("Reedición maximum berserk") == ["berserk"]
    assert covers.clues("Komi-san no puede comunicarse") == ["comunicarse", "Komi-san"]
    assert covers.clues("Akira") == [] and covers.clues("JoJo Parte 7") == ["JoJo"]


def test_los_alias_del_catalogo_ayudan_a_encontrarla():
    assert covers.nicknames("Frieren", ["Mi alias"]) == ["Mi alias", "Sousou no Frieren", "Frieren: Beyond Journey's End"]
    assert covers.nicknames("frieren", ["Sousou no Frieren"]) == ["Sousou no Frieren", "Frieren: Beyond Journey's End"]
    assert covers.nicknames("No está en el catálogo", ["x"]) == ["x"]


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


# --- guardarlas y servirlas -----------------------------------------------------------------------------------------
import io  # noqa: E402

from fastapi.testclient import TestClient  # noqa: E402
from PIL import Image  # noqa: E402

from app.main import create_app  # noqa: E402
from tests.tools.fake_covers import FakeSource, picture, source_id  # noqa: E402


@pytest.fixture
def web():
    return FakeSource()


@pytest.fixture
def api(tmp_path, web):
    return TestClient(base_url="http://localhost", app=create_app(tmp_path, covers=web))


def add(api, title="Akira", author="Katsuhiro Otomo", numbers="1", state="tengo", **extra):
    r = api.post("/api/apuntar", json={"state": state, "items": [{"title": title, "author": author, "numbers": numbers, **extra}]})
    assert r.status_code == 201, r.text
    return r.json()["series"][0]


def upto(web, last, title="Akira"):
    """En Japón van estos tomos, y de todos hay portada."""
    web.covers[source_id(title)] = {n: {"ja": f"{n}.jpg"} for n in range(1, last + 1)}


def pull(api):
    return api.app.state.covers.round()


def only(api):
    return api.get("/api/estado").json()["series"][0]


def asked(web, what):
    return [c for c in web.calls if c[0] == what]


def test_baja_los_que_tienes_y_los_que_quieres(api, web):
    upto(web, 4)
    sid = add(api, numbers="1, 3")
    api.patch(f"/api/series/{sid}/tomos/4", json={"state": "quiero"})
    assert pull(api) == 4
    s = only(api)
    assert sorted(s["covers"]) == ["1", "2", "3", "4"]
    assert (s["original"], s["cover_state"]) == ("アキラ", "lista")
    one = s["covers"]["1"]
    assert .6 < one["ratio"] < .7 and one["color"].startswith("#") and one["own"] is False
    image = api.get(f"/api/portadas/{one['id']}")
    assert image.status_code == 200 and image.headers["content-type"] == "image/webp"
    assert "immutable" in image.headers["cache-control"]
    assert Image.open(io.BytesIO(image.content)).format == "WEBP"


def test_primero_lo_tuyo_de_todas_las_series_y_luego_lo_que_falta(api, web):
    upto(web, 5)
    add(api, numbers="2")
    add(api, "Nana", "Ai Yazawa", "1-2")
    assert pull(api) == 5 + 21
    order = [(c[1] == source_id("Nana"), c[2]) for c in asked(web, "image")]
    assert order[:3] == [(False, "2.jpg"), (True, "1.jpg"), (True, "2.jpg")]
    assert len(asked(web, "volumes")) == 2  # las dos vueltas, con una sola pregunta por serie


def test_lo_que_apuntas_se_adelanta_a_lo_que_falta_de_otra(api, web):
    upto(web, 9)
    add(api, numbers="1")
    image = web.image

    def slow(source, file, size=512):
        if file == "3.jpg" and len(asked(web, "image")) == 2:  # va por la segunda de las que faltan
            add(api, "Nana", "Ai Yazawa", "7")
        return image(source, file, size)
    web.image = slow
    assert pull(api) == 3
    web.calls.clear()
    assert pull(api) == 6 + 21
    assert asked(web, "image")[0][1:3] == (source_id("Nana"), "7.jpg")


def test_una_portada_rota_se_pide_una_vez(api, web):
    upto(web, 2)
    web.broken.add("1.jpg")
    add(api, numbers="1")
    assert pull(api) == 1
    assert [c[2] for c in asked(web, "image")] == ["1.jpg", "2.jpg"]


def test_no_vuelve_a_pedir_y_luego_solo_lo_nuevo(api, web):
    upto(web, 2)
    sid = add(api, numbers="1-2")
    pull(api)
    web.calls.clear()
    assert pull(api) == 0 and web.calls == []
    upto(web, 3)
    api.patch(f"/api/series/{sid}/tomos/3", json={"state": "tengo"})
    assert pull(api) == 1
    assert [c[2] for c in asked(web, "image")] == ["3.jpg"] and not asked(web, "search")


def test_lo_que_no_tiene_portada_no_se_pide_en_cada_vuelta(api, web):
    web.covers[source_id("Akira")] = {1: {"ja": "1.jpg"}}
    add(api, numbers="1-2")
    pull(api)
    web.calls.clear()
    pull(api)
    assert web.calls == [] and sorted(only(api)["covers"]) == ["1"]


def test_a_mangadex_solo_va_el_titulo(api, web):
    add(api, numbers="1", isbn="9780306406157")
    pull(api)
    assert asked(web, "search") == [("search", "Akira")]
    assert "9780306406157" not in str(web.calls) and "Otomo" not in str(web.calls)


def test_con_otro_autor_no_pone_ninguna(api, web):
    add(api, author="Otra Persona", numbers="1")
    assert pull(api) == 0
    assert only(api)["covers"] == {} and only(api)["cover_state"] == "dudosa"
    web.calls.clear()
    pull(api)
    assert web.calls == []


def shelf(web, *options):
    web.library["x"] = list(options)
    for o in options:
        web.covers[o.id] = {1: {"ja": "1.jpg"}}


def test_un_titulo_traducido_se_encuentra_por_la_palabra_que_lo_delata(api, web):
    shelf(web, option(1, "Takopii no Genzai", "Taizan5"))
    add(api, title="El pecado original de Takopi", author="")
    assert pull(api) == 1 and only(api)["cover_state"] == "lista"


def test_si_hay_dudas_no_se_elige_por_ti(api, web):
    shelf(web, option(1, "Takopii no Genzai", "Taizan5"), option(2, "Takopi Club", "Otra"))
    sid = add(api, title="El pecado original de Takopi", author="")
    assert pull(api) == 0 and only(api)["cover_state"] == "dudosa"
    assert {o["title"] for o in api.get(f"/api/series/{sid}/portadas").json()} == {"Takopii no Genzai", "Takopi Club"}  # pero se te enseñan


def test_lo_que_no_se_encuentra_se_vuelve_a_buscar_a_la_semana(tmp_path, api, web):
    import sqlite3
    upto(web, 1, "Mushishi")
    add(api, title="Mushishi", author="")
    assert pull(api) == 0
    web.library["Mushishi"] = [option(1, "Mushishi", "Yuki Urushibara")]
    web.covers[UUID.format(1)] = {1: {"ja": "1.jpg"}}
    web.calls.clear()
    assert pull(api) == 0 and web.calls == []
    with sqlite3.connect(tmp_path / "mangado.db") as db:  # las de antes de esta versión no tienen fecha
        db.execute("UPDATE cover_sources SET checked_at=NULL")
    assert pull(api) == 1


def test_buscar_portadas_con_otras_palabras(api, web):
    sid = add(api, title="Lo que sea", author="")
    assert api.get(f"/api/series/{sid}/portadas").json() == []
    assert [o["title"] for o in api.get(f"/api/series/{sid}/portadas", params={"q": " nana "}).json()] == ["Nana"]
    assert api.get(f"/api/series/{sid}/portadas", params={"q": "x" * 201}).status_code == 422


def test_entre_varias_validas_gana_la_que_tiene_mas_tomos(api, web):
    from dataclasses import replace
    color = replace(web.library["Akira"][0], id=source_id("a color"))
    web.library["Akira"].insert(0, color)
    web.covers[color.id] = {1: {"ja": "color.jpg"}}
    add(api, numbers="1-2")
    pull(api)
    assert {c[1] for c in asked(web, "image")} == {source_id("Akira")}


def test_cambiar_el_titulo_vuelve_a_buscar_salvo_si_la_elegiste_tu(api, web):
    sid = add(api, numbers="1")
    pull(api)
    before = only(api)["covers"]["1"]["id"]
    api.patch(f"/api/series/{sid}", json={"title": "Nana", "author": "Ai Yazawa"})
    pull(api)
    assert only(api)["covers"]["1"]["id"] != before
    assert api.put(f"/api/series/{sid}/portadas", json={"id": source_id("Akira"), "original": "アキラ", "lang": "ja"}).status_code == 200
    pull(api)
    assert only(api)["covers"]["1"]["id"] == before
    api.patch(f"/api/series/{sid}", json={"title": "Frieren"})
    pull(api)
    assert only(api)["covers"]["1"]["id"] == before


def test_ninguna_es_ninguna(api, web):
    sid = add(api, numbers="1")
    pull(api)
    api.put(f"/api/series/{sid}/portadas", json={"id": None})
    web.calls.clear()
    pull(api)
    assert web.calls == [] and only(api)["covers"] == {} and only(api)["cover_state"] == "ninguna"


def test_opciones_con_miniatura(api, web):
    sid = add(api, author="Otra Persona")
    r = api.get(f"/api/series/{sid}/portadas").json()
    assert [(o["title"], o["author"], o["id"]) for o in r] == [("Akira", "Katsuhiro Otomo", source_id("Akira"))]
    assert r[0]["thumb"].startswith("data:image/webp;base64,")
    web.down = True
    assert api.get(f"/api/series/{sid}/portadas").status_code == 503
    assert api.put(f"/api/series/{sid}/portadas", json={"id": "../x"}).status_code == 422
    assert api.get("/api/series/99/portadas").status_code == 404


def own(api, sid, n=1, body=None):
    return api.post("/api/portadas", data={"series_id": sid, "number": n}, files={"foto": ("f.jpg", body or picture("mía"), "image/jpeg")})


def test_la_tuya_manda_y_sobrevive(api, web):
    sid = add(api, numbers="1")
    pull(api)
    before = only(api)["covers"]["1"]["id"]
    assert own(api, sid).status_code == 201
    mine = only(api)["covers"]["1"]
    assert mine["own"] and mine["id"] != before
    api.put(f"/api/series/{sid}/portadas", json={"id": None})
    pull(api)
    assert only(api)["covers"]["1"] == mine
    assert api.get(f"/api/portadas/{mine['id']}").status_code == 200
    assert api.delete(f"/api/series/{sid}/tomos/1/portada").status_code == 200
    assert only(api)["covers"] == {}
    assert api.delete(f"/api/series/{sid}/tomos/1/portada").status_code == 404


def test_una_foto_apaisada_o_estrecha_se_recorta(api):
    sid = add(api, numbers="1-2")
    own(api, sid, 1, picture("ancha", (800, 200)))
    own(api, sid, 2, picture("fina", (200, 900)))
    covers_ = only(api)["covers"]
    assert covers_["1"]["ratio"] == .85 and covers_["2"]["ratio"] == .55


def test_foto_propia_rara(api):
    sid = add(api, numbers="1")
    assert own(api, sid, 1, b"nada").status_code == 422
    assert own(api, sid, 5000).status_code == 422
    assert own(api, 99).status_code == 404
    assert api.post("/api/portadas", json={"series_id": sid}).status_code == 415


def test_red_caida_no_estropea_nada_y_se_reintenta(api, web):
    upto(web, 1)
    web.down = True
    add(api, numbers="1")
    assert pull(api) == 0
    assert only(api)["covers"] == {} and only(api)["cover_state"] is None
    web.down = False
    assert pull(api) == 1


def test_una_imagen_rota_se_salta(api, web):
    upto(web, 2)
    web.broken = {"1.jpg"}
    add(api, numbers="1-2")
    assert pull(api) == 1
    assert sorted(only(api)["covers"]) == ["2"]


def test_mangadex_dice_cuantos_tomos_hay_y_salen_los_que_faltan(api, web):
    upto(web, 6)
    sid = add(api, numbers="1-2, 4")
    assert only(api)["last"] is None
    assert pull(api) == 6  # y se bajan sus portadas en la misma vuelta
    assert (only(api)["last"], only(api)["summary"]["missing"]) == (6, [3, 5, 6])
    web.calls.clear()
    assert pull(api) == 0 and web.calls == []
    api.put(f"/api/series/{sid}/portadas", json={"id": None})
    assert (only(api)["last"], only(api)["summary"]["missing"]) == (None, [3])


def test_los_que_no_tienes_salen_en_japones_si_no_hay_portada_espanola(api, web):
    web.covers[source_id("Akira")] = {1: {"ja": "1.jpg", "es": "1es.jpg"}, 2: {"ja": "2.jpg"}, 3: {"ja": "3.jpg", "es": "3es.jpg"}}
    sid = add(api, numbers="1")
    assert pull(api) == 3
    assert [c[2] for c in asked(web, "image")] == ["1es.jpg", "2.jpg", "3es.jpg"]
    web.calls.clear()
    api.patch(f"/api/series/{sid}/tomos/2", json={"state": "tengo"})  # ya no están todos en español: los tuyos no se mezclan
    pull(api)
    api.patch(f"/api/series/{sid}/tomos/3", json={"state": "nada"})
    assert pull(api) == 0


def test_a_la_semana_se_mira_si_hay_tomos_nuevos(tmp_path, api, web):
    import sqlite3
    web.covers[source_id("Akira")] = {1: {"ja": "1.jpg"}}
    add(api, numbers="1")
    pull(api)
    web.covers[source_id("Akira")][2] = {"ja": "2.jpg"}
    assert pull(api) == 0 and only(api)["last"] == 1
    with sqlite3.connect(tmp_path / "mangado.db") as db:
        db.execute("UPDATE cover_sources SET checked_at='2020-01-01T00:00:00'")
    assert pull(api) == 1 and only(api)["summary"]["missing"] == [2]


def test_una_base_sin_ese_dato_lo_pide_una_vez(tmp_path, api, web):
    import sqlite3
    upto(web, 2)
    add(api, numbers="1-2")
    pull(api)
    with sqlite3.connect(tmp_path / "mangado.db") as db:
        db.execute("ALTER TABLE cover_sources DROP COLUMN last")
        db.execute("ALTER TABLE series DROP COLUMN published")
    web.covers[source_id("Akira")][3] = {"ja": "3.jpg"}
    api = TestClient(base_url="http://localhost", app=create_app(tmp_path, covers=web))
    assert pull(api) == 1 and only(api)["last"] == 3
    web.calls.clear()
    assert pull(api) == 0 and web.calls == []


def test_no_entran_en_el_json(api, web):
    upto(web, 1)
    add(api)
    assert pull(api) == 1
    assert "covers" not in api.get("/api/exportar").json()["series"][0]


def test_apagado_no_pide_nada(tmp_path):
    api = TestClient(base_url="http://localhost", app=create_app(tmp_path))
    sid = add(api, numbers="1")
    assert pull(api) == 0
    assert api.get("/api/estado").json()["covers_busy"] is False
    assert only(api)["covers"] == {}
    assert api.get(f"/api/series/{sid}/portadas").status_code == 409
    assert own(api, sid).status_code == 201  # tu foto no necesita red


def test_un_archivo_perdido_se_vuelve_a_bajar(tmp_path, api, web):
    upto(web, 1)
    add(api, numbers="1")
    pull(api)
    for path in (tmp_path / "portadas").glob("*.webp"):
        path.unlink()
    assert only(api)["covers"] == {}
    assert pull(api) == 1 and sorted(only(api)["covers"]) == ["1"]


def test_portada_inexistente_o_con_truco(api):
    assert api.get("/api/portadas/0123456789abcdef").status_code == 404
    assert api.get("/api/portadas/..%2f..%2fmangado.db").status_code == 404


def test_una_base_antigua_se_abre_y_las_busca(tmp_path, web):
    upto(web, 1)
    import sqlite3
    first = TestClient(base_url="http://localhost", app=create_app(tmp_path))
    add(first, numbers="1")
    with sqlite3.connect(tmp_path / "mangado.db") as db:
        db.execute("DROP TABLE covers")
        db.execute("DROP TABLE cover_sources")
    api = TestClient(base_url="http://localhost", app=create_app(tmp_path, covers=web))
    assert pull(api) == 1


def test_el_hilo_trabaja_solo_y_se_para(tmp_path, web):
    import time
    with TestClient(base_url="http://localhost", app=create_app(tmp_path, covers=web)) as api:
        add(api, numbers="1")
        end = time.monotonic() + 5
        while time.monotonic() < end and (api.get("/api/estado").json()["covers_busy"] or not only(api)["covers"]):
            time.sleep(.02)
        assert only(api)["covers"]


def test_carpetas_privadas(tmp_path, api):
    add(api, numbers="1")
    pull(api)
    assert (tmp_path / "portadas").stat().st_mode & 0o077 == 0
    assert all(p.stat().st_mode & 0o077 == 0 for p in (tmp_path / "portadas").glob("*.webp"))


def test_cambiar_de_portadas_a_media_descarga_no_mezcla(api, web):
    upto(web, 3)
    upto(web, 3, "Nana")
    sid = add(api, numbers="1-3")
    real = web.image

    def switch(source, file, size=512):
        web.image = real
        api.put(f"/api/series/{sid}/portadas", json={"id": source_id("Nana")})
        return real(source, file, size)

    web.image = switch
    pull(api)
    assert only(api)["covers"] == {}
    pull(api)
    assert {c[1] for c in asked(web, "image")[-3:]} == {source_id("Nana")} and len(only(api)["covers"]) == 3


def test_a_la_semana_se_mira_si_ya_ha_salido_la_portada(tmp_path, api, web):
    import sqlite3
    web.covers[source_id("Akira")] = {1: {"ja": "1.jpg"}}
    add(api, numbers="1-2")
    pull(api)
    web.covers[source_id("Akira")][2] = {"ja": "2.jpg"}
    assert pull(api) == 0
    with sqlite3.connect(tmp_path / "mangado.db") as db:
        db.execute("UPDATE cover_sources SET checked_at='2020-01-01T00:00:00'")
    assert pull(api) == 1


# --- buscar para añadir ---------------------------------------------------------------------------------------------
def test_buscar_para_anadir_pone_delante_la_que_mas_se_parece():
    club, color, good = option(1, "Akira Club"), option(2, "Akira (Official Colored)"), option(3, "Akira")
    other = option(4, "Otra cosa")
    assert [o.id for o in covers.ranked([other, color, club, good], "akira")] == [good.id, club.id, color.id, other.id]


def test_el_titulo_para_apuntar_es_el_que_conoces():
    frieren = option(title="Sousou no Frieren", author="Yamada Kanehito", names=["Sousou no Frieren", "Frieren: Beyond Journey's End"])
    assert covers.friendly(frieren, "frier") == "Frieren"
    assert covers.friendly(option(title="Kusuri", names=["Kusuri", "The Apothecary"], spanish="La boticaria"), "apot") == "La boticaria"
    assert covers.friendly(option(title="Kusuri", names=["Kusuri", "The Apothecary"], spanish="La boticaria"), "the apothecary") == "The Apothecary"
    assert covers.friendly(option(title="Kusuri", names=["Kusuri"]), "kus") == "Kusuri"
    assert covers.friendly(frieren, "sousou no frieren") == "Sousou no Frieren"
    # Mismo nombre que una del catálogo, pero de otra persona: no es esa.
    assert covers.friendly(option(title="Sousou no Frieren", author="Otra Persona"), "sousou") == "Sousou no Frieren"


def test_buscar_en_mangadex_salta_los_fanzines():
    source, web = dex({"data": []})
    source.look("frieren")
    assert web.urls[0].count("excludedTags") == 2 and "title=frieren" in web.urls[0]


def test_buscar_para_anadir(api, web):
    r = api.get("/api/buscar", params={"q": " Akira "})
    assert r.json() == [{"id": source_id("Akira"), "title": "Akira", "original": "アキラ", "author": "Katsuhiro Otomo", "year": 2000,
                         "lang": "ja", "file": "1.jpg", "loose": False, "series_id": None}]
    assert web.calls == [("look", "Akira")]
    assert api.get("/api/buscar", params={"q": "zzz"}).json() == []


def test_buscar_para_anadir_un_titulo_traducido(api, web):
    shelf(web, option(1, "Takopii no Genzai", "Taizan5"))
    [r] = api.get("/api/buscar", params={"q": "El pecado original de Takopi"}).json()
    assert (r["title"], r["loose"]) == ("Takopii no Genzai", True)


def test_buscar_dice_cual_tienes_ya(api, web):
    by_name = add(api)
    by_source = add(api, title="La mía", author="", cover={"id": source_id("Nana"), "original": "ナナ", "lang": "ja"})
    assert api.get("/api/buscar", params={"q": "akira"}).json()[0]["series_id"] == by_name
    assert api.get("/api/buscar", params={"q": "nana"}).json()[0]["series_id"] == by_source
    api.delete(f"/api/series/{by_source}")
    assert api.get("/api/buscar", params={"q": "nana"}).json()[0]["series_id"] is None


def test_buscar_con_fallos(tmp_path, api, web):
    assert api.get("/api/buscar", params={"q": ""}).status_code == 422
    assert api.get("/api/buscar", params={"q": "  "}).status_code == 422
    assert api.get("/api/buscar", params={"q": "x" * 201}).status_code == 422
    web.down = True
    assert api.get("/api/buscar", params={"q": "akira"}).status_code == 503
    assert api.get(f"/api/buscar/{source_id('Akira')}/1.jpg").status_code == 503
    off = TestClient(base_url="http://localhost", app=create_app(tmp_path / "off"))
    assert off.get("/api/buscar", params={"q": "akira"}).status_code == 409
    assert off.get(f"/api/buscar/{source_id('Akira')}/1.jpg").status_code == 409


def test_miniatura_de_la_busqueda(api, web):
    r = api.get(f"/api/buscar/{source_id('Akira')}/1.jpg")
    assert r.status_code == 200 and r.headers["content-type"] == "image/webp" and "max-age" in r.headers["cache-control"]
    assert web.calls == [("image", source_id("Akira"), "1.jpg", 256)]
    web.broken.add("2.jpg")
    assert api.get(f"/api/buscar/{source_id('Akira')}/2.jpg").status_code == 404
    web.calls.clear()
    for bad in ("no-es-un-id/1.jpg", f"{source_id('Akira')}/1.svg", f"{source_id('Akira')}/..%2f1.jpg", f"{source_id('Akira')}/a?b.jpg"):
        assert api.get(f"/api/buscar/{bad}").status_code in (404, 422)
    assert web.calls == []


def test_apuntar_con_la_portada_elegida(api, web):
    upto(web, 2)
    sid = add(api, title="Mi Akira", author="Quien sea", numbers="1-2", cover={"id": source_id("Akira"), "original": "アキラ", "lang": "ja"})
    assert pull(api) == 2
    s = only(api)
    assert (s["id"], s["original"], s["cover_state"], sorted(s["covers"])) == (sid, "アキラ", "lista", ["1", "2"])
    assert not asked(web, "search")
    assert api.post("/api/apuntar", json={"items": [{"title": "Otra", "numbers": "1", "cover": {"id": "../x"}}]}).status_code == 422
