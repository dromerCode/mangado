import assert from "node:assert/strict";
import { test } from "node:test";
import { inkOn, look, seriesBooks, volumeBooks, layout, centre, place, windowOf, titleSize } from "../../web/js/books.js";
import { COLORS } from "../../web/js/spine.js";

const luminance = hex => hex.slice(1).match(/../g).map(c => parseInt(c, 16) / 255)
  .map(x => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4).reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
const ratio = (a, b) => { const [x, y] = [a, b].map(luminance).sort((p, q) => p - q); return (y + .05) / (x + .05); };
const cover = (id, color = "#336699") => ({ id, ratio: .7, color, own: false });
const serie = (over = {}) => ({ id: 7, title: "Luna", author: "Sol", original: "月", look: {}, volumes: [], covers: {},
  summary: { owned: [1, 2, 4], missing: [3, 5], upcoming: [6], published: 5 }, ...over });

test("la letra se lee sobre cualquier color de portada", () => {
  for (let i = 0; i < 4096; i += 7) {
    const hex = "#" + i.toString(16).padStart(3, "0").replace(/./g, "$&$&");
    assert.ok(ratio(hex, inkOn(hex)) >= 4.5, hex);
  }
});

test("el lomo sale de la portada, salvo si has elegido un color", () => {
  const s = serie({ covers: { 1: cover("aa", "#ff0000"), 2: cover("bb", "#0000ff") } });
  assert.deepEqual([look(s, 1).bg, look(s, 2).bg, look(s, 1).image, look(s, 1).ratio], ["#ff0000", "#0000ff", "/api/portadas/aa", .7]);
  assert.equal(look({ ...s, look: { color: 4 } }, 1).bg, COLORS[4][0]);
  const bare = look(s, 4);
  assert.equal(bare.image, null);
  assert.ok(bare.ratio > .6 && bare.ratio < .7);
  assert.equal(bare.bg, look(serie(), 4).bg);
});

test("cada tomo dice si lo tienes, te falta, no ha salido o es digital", () => {
  const books = volumeBooks(serie({ kavita: { numbers: [5, 8] } }));
  assert.deepEqual(books.map(b => [b.n, b.state]), [[1, "tienes"], [2, "tienes"], [3, "falta"], [4, "tienes"], [5, "falta"], [6, "viene"], [8, "digital"]]);
  assert.equal(books[0].label, "Tomo 1, lo tienes, Luna, Sin leer");
  assert.equal(books[2].label, "Tomo 3, te falta, Luna");
  assert.match(books[4].label, /te falta.*Kavita/);
});

test("en el estante va un libro por serie y las que no tienes en papel, al final", () => {
  const books = seriesBooks({ series: [serie({ id: 1, title: "Aún no", summary: { owned: [], missing: [], upcoming: [], published: 0 } }), serie({ id: 2 })] });
  assert.deepEqual(books.map(b => b.s.id), [2, 1]);
  assert.equal(books[0].n, 1);
  assert.equal(books[0].label, "Luna, en papel 1-2, 4, faltan 3, 5");
  assert.equal(seriesBooks({ series: [serie({ covers: { 4: cover("x") } })] })[0].n, 4, "enseña un tomo que tenga portada");
});

const owned = n => serie({ summary: { owned: Array.from({ length: n }, (_, i) => i + 1), missing: [], upcoming: [], published: n } });
test("el del centro mira de frente y los demás no se pisan", () => {
  for (const narrow of [false, true]) {
    const g = layout(volumeBooks(owned(30)), 400, narrow);
    const pos = 12, x0 = centre(g.books, pos);
    const at = g.books.map((b, i) => ({ ...place(b, i, pos, x0, g), b }));
    assert.equal(at[12].turn, 0);
    assert.equal(at[12].focus, 1);
    assert.equal(at[12].x, 0);
    for (let i = 0; i < 29; i++) {
      const half = p => (p.focus ? p.b.w : p.b.t) / 2;
      assert.ok(at[i].x + half(at[i]) <= at[i + 1].x - half(at[i + 1]) + .01, `${narrow} ${i}`);
    }
    assert.ok(at[13].turn < -60 && at[11].turn < -60);
  }
});

test("a medio camino no hay saltos", () => {
  const g = layout(volumeBooks(owned(5)), 400, false);
  const x = pos => place(g.books[2], 2, pos, centre(g.books, pos), g).x;
  for (let p = 0; p < 4; p += .01) assert.ok(Math.abs(x(p) - x(p + .01)) < 12, String(p));
});

test("solo se dibujan los cercanos", () => {
  assert.deepEqual(windowOf(300, 150, 15), [135, 165]);
  assert.deepEqual(windowOf(300, 0, 15), [0, 15]);
  assert.deepEqual(windowOf(3, 2, 15), [0, 2]);
});

test("un título larguísimo cabe en el lomo", () => {
  for (const title of ["Nana", "La ".repeat(66), "葬送".repeat(40)]) {
    const size = titleSize(title, 0, 40, 400);
    assert.ok(size >= 7 && size <= 40 * .62);
  }
  assert.ok(titleSize("Nana", 0, 40, 400) > titleSize("Una serie con nombre largo", 0, 40, 400));
});
