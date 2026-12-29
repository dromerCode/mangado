import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import * as views from "../../web/js/views.js";
import { seriesBooks, volumeBooks } from "../../web/js/books.js";
import { thumb } from "../../web/js/parts.js";

globalThis.document = { documentElement: { dataset: {} } };
const cover = id => ({ id, ratio: .7, color: "#336699", own: false });
const serie = (over = {}) => ({ id: 7, title: "Luna <b>", author: "Sol", original: "月", alt: [], volumes: [{ number: 2, owned: 1 }],
  covers: { 1: cover("aa") }, summary: { owned: [1, 2, 4], wanted: [5], missing: [3] }, ...over });
const none = (over) => serie({ id: 8, title: "Sol", summary: { owned: [], wanted: [], missing: [] }, ...over });
const state = (...series) => ({ series, covers_busy: false, backup: { last: null, count: 0, keep: 14 } });
const text = value => String(value);

test("Tengo cambia de forma en el móvil y cuenta lo que hay", () => {
  const s = state(serie(), none({ summary: { owned: [], wanted: [1], missing: [] } }));
  const wide = text(views.home(s, false)), narrow = text(views.home(s, true));
  assert.match(wide, /id="stage"/);
  assert.doesNotMatch(wide, /class="lying/);
  assert.doesNotMatch(narrow, /id="stage"/);
  assert.match(narrow, /<a class="lying[^"]*" href="#\/serie\/7"[^>]*tienes 1-2, 4, quieres 5/);
  assert.doesNotMatch(narrow, /serie\/8/);
  assert.match(narrow, /class="many">3<small><svg[^]*<\/svg>1<\/small>/, "lo que quieres, con su corazón: un −1 parece una resta");
  for (const page of [wide, narrow]) {
    assert.match(page, /3 tomos · 1 serie</);
    assert.match(page, /href="#\/ajustes" aria-label="Ajustes"/);
  }
});

test("el pie del estante resume la serie", () => {
  const foot = text(views.caption(seriesBooks(state(serie()))[0]));
  assert.match(foot, /月[^]*3 tomos[^]*quieres 5/);
  assert.match(foot, /href="#\/serie\/7"/);
  assert.equal(foot.match(/class="tick /g).length, 5);
  assert.doesNotMatch(foot, /Luna <b>/);
});

test("el pie de cada tomo dice cómo está y qué puedes hacer", () => {
  const books = volumeBooks(serie()), foot = n => text(views.caption(books.find(b => b.n === n)));
  assert.match(foot(1), /Lo tienes/);
  assert.doesNotMatch(foot(1), /Ya lo tengo/);
  assert.match(foot(5), /Lo quieres[^]*data-do="mark" data-state="tengo"[^>]*data-n="5"/);
  assert.doesNotMatch(foot(5), /data-state="quiero"/);
  assert.match(foot(3), /Te falta[^]*data-state="tengo"[^>]*data-n="3"[^]*data-state="quiero"[^>]*data-n="3"/);
  assert.match(foot(1), /data-do="volume"/);
});

test("la serie dice qué quieres y aguanta estar vacía", () => {
  assert.match(text(views.series(state(serie()), "7")), /Quieres 5[^]*Te falta el 3/);
  const whole = { summary: { owned: [1, 2, 3], wanted: [], missing: [] } };
  assert.match(text(views.series(state(serie({ ...whole, total: 3 })), "7")), /No te falta ninguno</);
  const unsure = text(views.series(state(serie({ ...whole, total: 0 })), "7"));
  assert.match(unsure, /Los tienes hasta el 3[^]*data-do="edit"[^>]*>¿Cuántos hay\?/, "sin saber cuántos hay no se puede decir que estén todos");
  assert.doesNotMatch(unsure, /No te falta ninguno/);
  assert.match(text(views.series(state(none()), "8")), /No tienes ni quieres ningún tomo[^]*data-submit="more"/);
  assert.match(text(views.series(state(), "8")), /Esa serie no está/);
});

test("la serie dice de dónde salen los que faltan y si no tiene portadas", () => {
  const page = over => text(views.missing(serie(over))), tail = { summary: { owned: [1], wanted: [], missing: [2, 3] }, last: 3 };
  assert.match(page(tail), /Te faltan 2-3[^]*data-do="note" value="quiero"[^>]*data-numbers="2-3"[^]*En Japón van 3\.[^]*data-do="edit"/);
  assert.doesNotMatch(page({ ...tail, published: 3 }), /Japón/, "lo has dicho tú");
  assert.doesNotMatch(page({ last: 3 }), /Japón/, "ya los tienes todos");
  assert.doesNotMatch(page({ ...tail, summary: { owned: [1], wanted: [2, 3], missing: [] } }), /Te falta|Japón/, "ya los quieres todos");
  assert.match(page({ cover_state: "dudosa" }), /No encuentro sus portadas[^]*data-do="covers"/);
  assert.doesNotMatch(page({ cover_state: "lista" }), /portadas/);
});

test("Quiero es una sola lista y solo lleva lo que has marcado", () => {
  const page = text(views.want(state(serie(), none(), none({ id: 9, summary: { owned: [], wanted: [1], missing: [] } }))));
  assert.match(page, /2 tomos de 2 series/);
  assert.equal(page.match(/class="chip"/g).length, 2);
  assert.match(page, /class="thumb/);
  assert.match(text(views.want(state(none()))), /Nada por ahora/);
  const long = text(views.want(state(none({ summary: { owned: [], wanted: Array.from({ length: 40 }, (_, i) => i + 1), missing: [] } }))));
  assert.match(long, /y 22 más/);
});

test("Ajustes solo tiene luz, lista y copia", () => {
  const page = text(views.settings(state()));
  assert.equal(page.match(/<section>/g).length, 3);
  assert.match(page, /data-change="restore"/);
  const full = text(views.settings(state(serie())));
  assert.doesNotMatch(full, /data-change="restore"/, "solo se recupera con la lista vacía");
  assert.match(full, /estantería[^<]*vacía/, "y lo dice");
  assert.match(page, /Aún no hay ninguna/);
  assert.doesNotMatch(page, /De dónde sale/, "sin nada encendido no hay a quién citar");
  const credits = { covers: [{ name: "MangaDex", url: "https://mangadex.org" }], codes: [{ name: "Open Library", url: "https://openlibrary.org" }, { name: "Biblioteca", url: "https://www.bne.es" }] };
  const cited = text(views.settings({ ...state(), credits }));
  assert.match(cited, /<h2>De dónde sale<\/h2>/);
  assert.match(cited, /Portadas y cuántos tomos hay: <a href="https:\/\/mangadex\.org"[^>]*>MangaDex<\/a>/);
  assert.match(cited, /Códigos de barras: <a[^>]*>Open Library<\/a>, <a[^>]*>Biblioteca<\/a>/);
  assert.match(text(views.settings({ ...state(), credits: { ...credits, codes: [] } })), /MangaDex(?![^]*Códigos de barras)/);
  assert.match(text(views.settings({ ...state(), backup: { last: "2020-01-05T09:05:24" } })), /La última, el 5 de enero de 2020 a las 9:05\./);
});

test("las listas llevan la portada pequeña", () => {
  assert.match(text(thumb(serie(), 1, "tienes")), /src="\/api\/portadas\/aa"/);
  assert.match(text(thumb(serie(), 3, "falta")), /class="thumb falta"/);
});

test("el pie de tomos aguanta series larguísimas", () => {
  const long = serie({ summary: { owned: Array.from({ length: 300 }, (_, i) => i + 1), wanted: [], missing: [] } });
  assert.match(text(views.caption(volumeBooks(long)[0])), /class="ticks many"/);
});

test("todos los módulos y estilos están en la caché sin conexión", () => {
  const sw = readFileSync(new URL("../../web/sw.js", import.meta.url), "utf8"), page = readFileSync(new URL("../../web/index.html", import.meta.url), "utf8");
  for (const file of readdirSync(new URL("../../web/js/", import.meta.url))) assert.ok(sw.includes(`"${file.replace(".js", "")}"`), file);
  for (const file of ["/app.css", "/books.css"]) { assert.ok(sw.includes(file)); assert.ok(page.includes(file)); }
});
