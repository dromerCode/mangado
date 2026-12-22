import json
from pathlib import Path

from PIL import Image

from tests.tools.pwa_icons import icon


def test_manifest_local():
    web = Path(__file__).resolve().parents[1] / "web"
    manifest = json.loads((web / "manifest.webmanifest").read_text())
    assert manifest["name"] == manifest["short_name"] == "MangaDõ"
    assert manifest["display"] == "standalone"
    assert manifest["id"] == manifest["scope"] == manifest["start_url"] == "/"
    assert {(i["sizes"], i["purpose"]) for i in manifest["icons"]} >= {
        ("192x192", "any"), ("512x512", "any"), ("512x512", "maskable")}
    for item in manifest["icons"]:
        assert item["src"].startswith("/icons/")
        with Image.open(web / item["src"][1:]) as png:
            assert png.format == "PNG"
            assert item["sizes"] == f"{png.width}x{png.height}"
            assert png.tobytes() == icon(png.width, item["purpose"] == "maskable").tobytes()
