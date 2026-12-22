"""El lector de verdad (zxing + RapidOCR) contra estanterías sintéticas. Tarda unos segundos."""
import pytest

pytest.importorskip("rapidocr_onnxruntime")
import zxingcpp  # noqa: E402
from PIL import Image  # noqa: E402

from app.main import CATALOG  # noqa: E402
from app.match import build_proposals  # noqa: E402
from app.recognizers import BarcodeRecognizer, LocalRecognizer  # noqa: E402
from tests.tools.shelf_photo import SHELF, TRUTH, photo  # noqa: E402


@pytest.fixture(scope="module")
def eyes():
    return LocalRecognizer()


@pytest.mark.parametrize("kind", [{}, {"angle": 4, "blur": 1.6, "noise": 12, "seed": 3}, {"angle": -3, "seed": 5}])
def test_lee_una_estanteria(eyes, kind):
    result = build_proposals(eyes.read(photo(SHELF, **kind)), [], CATALOG)
    got = {p["title"]: p["numbers"] for p in result["proposals"]}
    assert set(got) == set(TRUTH)  # ni una serie de más, y la que no existe no se convierte en otra
    invented = {t: set(got[t]) - set(TRUTH[t]) for t in got if set(got[t]) - set(TRUTH[t])}
    assert invented == {}  # mejor callarse un número que inventárselo
    right = sum(len(set(got[t]) & set(TRUTH[t])) for t in TRUTH)
    assert right >= 0.8 * sum(map(len, TRUTH.values()))


def test_una_pared_no_es_una_estanteria(eyes):
    result = build_proposals(eyes.read(Image.new("RGB", (900, 700), "#c9c0dd")), [], CATALOG)
    assert result == {"proposals": [], "unknown_codes": [], "unknown_text": []}


def test_codigo_de_barras_de_verdad():
    code = zxingcpp.create_barcode("9788467917598", zxingcpp.BarcodeFormat.EAN13).to_image(scale=4)
    sheet = Image.new("RGB", (900, 700), "white")
    sheet.paste(Image.fromarray(code), (200, 250))
    reading = BarcodeRecognizer().read(sheet.rotate(8, fillcolor="white"))
    assert [c.isbn for c in reading.barcodes] == ["9788467917598"]


@pytest.mark.parametrize(("case", "minimum"), [
    ("mezcla", 11), ("inclinados", 11), ("penumbra", 11), ("lateral", 9), ("derecha", 10),
    ("contraluz", 9), ("lavado", 9), ("reflejos", 10), ("oscuros", 10), ("brillo_oscuro", 6),
])
def test_lomos_mezclados(eyes, case, minimum):
    from tests.tools.shelf_stress import report

    got, right, extra = report(eyes, case)
    assert set(got) == set(TRUTH)
    assert not extra
    assert len(right) >= minimum
