import io
import json
from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.main import create_app
from app.match import Barcode, Line, Reading

BOX = (0.1, 0.1, 0.13, 0.6)


class FakeEyes:
    name, reads = "prueba", ["codigos", "texto"]
    reading = Reading()

    def read(self, image):
        return self.reading


@pytest.fixture
def eyes():
    return FakeEyes()


@pytest.fixture
def api(tmp_path, eyes):
    return TestClient(base_url="http://localhost", app=create_app(tmp_path, eyes, demo=False))


def photo(size=(300, 200), exif=None):
    out = io.BytesIO()
    Image.new("RGB", size, "white").save(out, "JPEG", **({"exif": exif} if exif else {}))
    return {"foto": ("f.jpg", out.getvalue(), "image/jpeg")}


def new(api, title="Akira", **extra):
    r = api.post("/api/series", json={"title": title, **extra})
    assert r.status_code == 201, r.text
    return r.json()["id"]


def only(api):
    return api.get("/api/estado").json()["series"][0]


def test_alta_manual_y_persistencia(tmp_path, api):
    new(api, numbers="1-3, 5", published=6, location="Salón")
    other = TestClient(base_url="http://localhost", app=create_app(tmp_path, demo=True))  # segundo arranque sobre los mismos datos
    s = other.get("/api/estado").json()["series"]
    assert len(s) == 1  # y el ejemplo no se cuela
    assert s[0]["summary"]["owned"] == [1, 2, 3, 5] and s[0]["summary"]["missing"] == [4, 6]
    assert s[0]["author"] == "Katsuhiro Otomo"  # del catálogo local


def test_no_duplica_series(api):
    new(api, "Una voz silenciosa")
    assert api.post("/api/series", json={"title": "UNA VOZ  SILENCIOSA"}).status_code == 409


def test_numeros_mal_escritos_no_dejan_nada_a_medias(api):
    assert api.post("/api/series", json={"title": "X", "numbers": "doce"}).status_code == 422
    assert api.get("/api/estado").json()["series"] == []


def test_marcar_quitar_y_no_pisar(api):
    sid = new(api, numbers="1")
    api.patch(f"/api/series/{sid}/tomos/1", json={"acquired_on": "2020-01-01", "price": 9.5})
    api.put(f"/api/series/{sid}/tomos", json={"numbers": "1-2"})
    v = only(api)["volumes"]
    assert (v[0]["acquired_on"], v[0]["price"]) == ("2020-01-01", 9.5)
    assert v[1]["acquired_on"] == date.today().isoformat()
    api.put(f"/api/series/{sid}/tomos", json={"numbers": "2", "owned": False})
    assert only(api)["summary"]["owned"] == [1]


def test_borrar_y_recuperar(api):
    sid = new(api, numbers="1-2")
    api.delete(f"/api/series/{sid}")
    assert api.get("/api/estado").json()["series"] == []
    assert api.put(f"/api/series/{sid}/tomos", json={"numbers": "3"}).status_code == 404
    api.post(f"/api/series/{sid}/recuperar")
    assert only(api)["summary"]["owned"] == [1, 2]


def test_aviso_se_va_al_comprarlo_o_descartarlo(api):
    sid = new(api, numbers="1")
    ayer = (date.today() - timedelta(days=1)).isoformat()
    for n in (2, 3):
        api.patch(f"/api/series/{sid}/tomos/{n}", json={"release_date": ayer})
    assert [a["number"] for a in api.get("/api/avisos").json()] == [2, 3]
    api.patch(f"/api/series/{sid}/tomos/2", json={"owned": True})
    api.patch(f"/api/series/{sid}/tomos/3", json={"dismissed": True})
    assert api.get("/api/avisos").json() == []


def test_deseo_se_cumple_al_tener_el_tomo(api):
    sid = new(api, numbers="1")
    wish = {"title": "Akira", "series_id": sid, "number": 2, "target_price": 8}
    assert api.post("/api/deseos", json=wish).status_code == 201
    assert api.post("/api/deseos", json=wish).status_code == 409
    api.put(f"/api/series/{sid}/tomos", json={"numbers": "2"})
    assert api.get("/api/estado").json()["wishes"] == []


def test_isbn(api):
    a, b = new(api, "Akira", numbers="1"), new(api, "Nana", numbers="1")
    assert api.patch(f"/api/series/{a}/tomos/1", json={"isbn": "978-0-306-40615-7"}).status_code == 200
    assert api.patch(f"/api/series/{a}/tomos/1", json={"isbn": "123"}).status_code == 422
    assert api.patch(f"/api/series/{b}/tomos/1", json={"isbn": "9780306406157"}).status_code == 409
    api.delete(f"/api/series/{a}")  # el de una serie borrada no bloquea
    assert api.patch(f"/api/series/{b}/tomos/1", json={"isbn": "9780306406157"}).status_code == 200


def test_foto_propone_y_solo_entra_al_confirmar(api, eyes, tmp_path):
    eyes.reading = Reading(lines=[Line("CHAINSAW MAN 4", 0.9, BOX)])
    p = api.post("/api/fotos", files=photo()).json()
    assert p["result"]["proposals"][0]["numbers"] == [4]
    estado = api.get("/api/estado").json()
    assert estado["series"] == [] and estado["photos"][0]["id"] == p["id"]
    assert api.get(f"/api/fotos/{p['id']}/imagen").headers["content-type"] == "image/jpeg"
    # Corrijo: eran el 4 y el 5
    r = api.post(f"/api/fotos/{p['id']}/confirmar", json={"items": [{"title": "Chainsaw Man", "numbers": "4-5", "location": "Salón"}]})
    assert r.json() == {"added": 2}
    assert only(api)["summary"]["owned"] == [4, 5]
    assert list((tmp_path / "fotos").iterdir()) == []
    assert api.get(f"/api/fotos/{p['id']}").status_code == 404


def test_foto_confirmacion_es_todo_o_nada(api):
    p = api.post("/api/fotos", files=photo()).json()
    bad = {"items": [{"title": "Akira", "numbers": "1"}, {"title": "", "numbers": "2"}]}
    assert api.post(f"/api/fotos/{p['id']}/confirmar", json=bad).status_code == 422
    assert api.get("/api/estado").json()["series"] == []
    assert api.get(f"/api/fotos/{p['id']}").status_code == 200


def test_codigo_nuevo_se_aprende(api, eyes):
    eyes.reading = Reading(barcodes=[Barcode("9780306406157", BOX)])
    p = api.post("/api/fotos", files=photo()).json()
    assert p["result"]["unknown_codes"][0]["isbn"] == "9780306406157" and p["result"]["proposals"] == []
    item = {"title": "Akira", "numbers": "2", "isbn": "9780306406157"}
    assert api.post(f"/api/fotos/{p['id']}/confirmar", json={"items": [item]}).status_code == 200
    again = api.post("/api/fotos", files=photo()).json()["result"]["proposals"][0]
    assert (again["title"], again["owned_already"]) == ("Akira", [2])


def test_archivos_raros(api):
    assert api.post("/api/fotos", files={"foto": ("x.jpg", b"no soy una foto", "image/jpeg")}).status_code == 422
    assert api.get("/api/fotos/..%2F..%2Fmangado.db/imagen").status_code == 404


def test_la_foto_guardada_no_lleva_exif(api, tmp_path):
    exif = Image.Exif()
    exif[0x010F] = "MarcaDelMovil"
    api.post("/api/fotos", files=photo(exif=exif.tobytes()))
    saved = next((tmp_path / "fotos").iterdir())
    assert b"MarcaDelMovil" not in saved.read_bytes()


def test_ejemplo_marcado_y_separable(tmp_path, eyes):
    api = TestClient(base_url="http://localhost", app=create_app(tmp_path, eyes, demo=True))
    estado = api.get("/api/estado").json()
    assert estado["demo"] and all(s["demo"] for s in estado["series"])
    # Lo mío se llama igual que una del ejemplo: no se mezclan
    new(api, "Akira", numbers="1-2")
    eyes.reading = Reading(lines=[Line("NANA 3", 0.9, BOX)])
    p = api.post("/api/fotos", files=photo()).json()
    assert p["result"]["proposals"][0]["numbers"] == [3]  # el ejemplo «tiene» el 3, yo no
    api.post(f"/api/fotos/{p['id']}/confirmar", json={"items": [{"title": "Nana", "numbers": "3"}]})
    api.delete("/api/ejemplo")
    estado = api.get("/api/estado").json()
    assert not estado["demo"] and estado["wishes"] == []
    assert {s["title"]: s["summary"]["owned"] for s in estado["series"]} == {"Akira": [1, 2], "Nana": [3]}


def test_otra_web_no_puede_escribir(api):
    assert api.post("/api/series", json={"title": "X"}, headers={"sec-fetch-site": "cross-site"}).status_code == 403


def test_exportar(api):
    new(api, numbers="1")
    assert json.loads(api.get("/api/exportar").content)["series"][0]["title"] == "Akira"


def test_tienda_isbn_sigue_disponible_al_quitar_tomo(api):
    sid = new(api, numbers="1-3", published=4)
    url = f"/api/series/{sid}/tomos/2"
    assert api.patch(url, json={"isbn": "978-0-306-40615-7"}).status_code == 200
    assert api.patch(url, json={"owned": False}).status_code == 200
    series = only(api)
    assert series["summary"]["missing"] == [2, 4]
    assert series["summary"]["owned"] == [1, 3]
    assert [(v["number"], v["isbn"]) for v in series["volumes"] if v["isbn"]] == [(2, "9780306406157")]
    assert api.patch(url, json={"owned": True}).status_code == 200
    assert only(api)["summary"]["missing"] == [4]


def test_editar_sin_sitio_ni_color_conserva_el_sitio_y_vuelve_al_color_de_la_portada(api):
    """Los sitios ya no salen en pantalla, pero lo que estuviera apuntado no se pierde al guardar."""
    sid = api.post("/api/series", json={"title": "Con sitio", "numbers": "1", "location": "Salón"}).json()["id"]
    api.patch(f"/api/series/{sid}", json={"look": {"color": 3, "motif": "luna", "font": 1}})
    assert api.patch(f"/api/series/{sid}", json={"title": "Otro título", "look": {"color": None, "motif": "luna", "font": 1}}).status_code == 200
    mine = next(s for s in api.get("/api/estado").json()["series"] if s["id"] == sid)
    assert (mine["title"], mine["location"]) == ("Otro título", "Salón")
    assert mine["look"].get("color") is None
