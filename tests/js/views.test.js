import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import * as views from "../../web/js/views.js";
import { seriesBooks, volumeBooks } from "../../web/js/books.js";
import { thumb } from "../../web/js/parts.js";

globalThis.document = { documentElement: { dataset: {} } };
const cover = id => ({ id, ratio: .7, color: "#336699", own: false });
const serie = (over = {}) => ({ id: 7, title: "Luna <b>", author: "Sol", publisher: "", original: "月", look: {}, status: "abierta", follow: true, location: "Salón", alt: [],
  volumes: [{ number: 2, owned: 1, progress: "leyendo", borrower: "Ana", lent_on: "2026-01-01" }, { number: 6, owned: 0, release_date: "2026-05-09" }],
  covers: { 1: cover("aa") }, summary: { owned: [1, 2, 4], missing: [3, 5], upcoming: [6], published: 5 }, ...over });
const state = (...series) => ({ today: "2026-02-01", series, wishes: [{ id: 1, title: "Luna", series_id: 7, number: 3 }], notices: [], photos: [], demo: false, covers_busy: false,
  recognizer: { reads: ["texto"] }, backup: { last: null, count: 0, keep: 14 }, can_undo_start: false,
  stats: { volumes: 3, series: 1, missing: 2, complete: 0, spent: 0, priced: 0, undated: 0, by_month: [], by_publisher: [] } });
const text = value => String(value);

test("el estante cambia de forma en el móvil y no lleva sitios, páginas ni leyenda", () => {
  const wide = text(views.home(state(serie()), false)), narrow = text(views.home(state(serie()), true));
  assert.match(wide, /id="stage"/);
  assert.doesNotMatch(wide, /class="lying/);
  assert.doesNotMatch(narrow, /id="stage"/);
  assert.match(narrow, /<a class="lying[^"]*" href="#\/serie\/7"/);
  assert.match(narrow, /en papel 1-2, 4, faltan 3, 5/);
  for (const page of [wide, narrow]) {
    assert.doesNotMatch(page, /Salón|Página|Sin leer ·|Salud|<b>"/);
    assert.match(page, /href="#\/lectura"[^>]*>Leyendo/);
    assert.match(page, /href="#\/datos"/);
  }
});

test("el pie del estante resume la serie", () => {
  const [book] = seriesBooks(state(serie()));
  const foot = text(views.caption(book));
  assert.match(foot, /月/);
  assert.match(foot, /3 tomos/);
  assert.match(foot, /te faltan 3, 5/);
  assert.match(foot, /leyendo el 2/);
  assert.match(foot, /href="#\/serie\/7"/);
  assert.equal(foot.match(/class="tick /g).length, 6);
  assert.doesNotMatch(foot, /Luna <b>/);
  const none = serie({ volumes: [], summary: { owned: [], missing: [], upcoming: [], published: 0 } });
  assert.match(text(views.caption(seriesBooks(state(none))[0])), /ninguno en papel/);
});

test("el pie de cada tomo dice cómo está y qué puedes hacer", () => {
  const books = volumeBooks(serie({ kavita: { numbers: [9] } })), foot = n => text(views.caption(books.find(b => b.n === n)));
  assert.match(foot(1), /Lo tienes/);
  assert.match(foot(2), /Leyendo.*Prestado a Ana/s);
  assert.match(foot(3), /Te falta/);
  assert.match(foot(3), /data-do="own"/);
  assert.match(foot(6), /Sale el 9 may/);
  assert.match(foot(9), /Solo en Kavita/);
  assert.match(foot(1), /data-do="volume"/);
});

test("los sitios desaparecen de todas las pantallas", () => {
  const s = state(serie(), serie({ id: 8, title: "Sin sitio", location: "" })), shot = { id: "x", result: { proposals: [], unknown_codes: [], unknown_text: [] } };
  for (const page of [views.series(s, "7"), views.add(s), views.photo(s, shot), views.data(s), views.health(s), views.shopResults(s, "luna 1", null), views.pending(s), views.wishes(s)])
    assert.doesNotMatch(text(page), /Salón|Dónde está|Por sitio|ubicaci|Ubicar|Está en|name="location"/i);
});

test("Salud está dentro de Datos", () => assert.match(text(views.data(state(serie()))), /href="#\/salud"/));

test("las listas llevan la portada pequeña", () => {
  const s = state(serie());
  assert.match(text(thumb(s.series[0], 1, "tienes")), /src="\/api\/portadas\/aa"/);
  assert.match(text(thumb(s.series[0], 3, "falta")), /class="thumb falta"/);
  for (const page of [views.pending(s), views.wishes(s), views.borrowed(s), views.reading(s), views.shopResults(s, "luna 1", null)])
    assert.match(text(page), /class="thumb/);
});

test("el pie de tomos aguanta series larguísimas", () => {
  const owned = Array.from({ length: 300 }, (_, i) => i + 1);
  const long = serie({ volumes: [], summary: { owned, missing: [], upcoming: [], published: 300 } });
  assert.match(text(views.caption(volumeBooks(long)[0])), /class="ticks many"/);
});

test("todos los módulos y estilos están en la caché sin conexión", () => {
  const sw = readFileSync(new URL("../../web/sw.js", import.meta.url), "utf8"), page = readFileSync(new URL("../../web/index.html", import.meta.url), "utf8");
  for (const name of ["books", "stage"]) assert.match(sw, new RegExp(`"${name}"`));
  for (const file of ["/app.css", "/books.css"]) { assert.ok(sw.includes(file)); assert.ok(page.includes(file)); }
});
