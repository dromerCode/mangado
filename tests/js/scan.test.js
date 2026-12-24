import assert from "node:assert/strict";
import { test } from "node:test";
import * as scan from "../../web/js/scan.js";
import * as views from "../../web/js/views.js";

globalThis.document = { documentElement: { dataset: {} } };
const A = "9788467940008", B = "9780306406157";
const row = (over = {}) => ({ isbn: A, title: "Luna <b>", number: 3, series_id: null, owned: false, author: "Sol", step: "listo",
  cover: { id: "00000000-0000-4000-8000-000000000001", title: "Luna", original: "月", author: "Sol", lang: "ja", file: "a.jpg" }, ...over });
const text = value => String(value);

test("cada código se ve con su portada, título y tomo", () => {
  const page = text(scan.rows([row()]));
  assert.match(page, /src="\/api\/buscar\/00000000-0000-4000-8000-000000000001\/a\.jpg"/);
  assert.match(page, /name="title"[^>]*value="Luna &#60;b&#62;"/);
  assert.match(page, /name="number"[^>]*value="3"/);
  assert.match(page, new RegExp(`data-do="scan-drop" data-isbn="${A}"`));
});

test("dice qué pasa con cada uno", () => {
  assert.match(text(scan.rows([row({ step: "buscando", title: "" })])), /Buscando/);
  assert.match(text(scan.rows([row({ step: "listo", title: "", number: null })])), /No lo conozco/);
  assert.match(text(scan.rows([row({ number: null })])), /¿Qué tomo es\?/);
  assert.match(text(scan.rows([row({ step: "error", title: "" })])), /data-do="scan-retry"/);
  const mine = text(scan.rows([row({ owned: true })]));
  assert.match(mine, /Lo tienes/);
  assert.doesNotMatch(mine, /<input/);
});

test("se guarda lo que falta por tener, con su portada", () => {
  const { items, bad } = scan.payload([row(), row({ isbn: B, owned: true })]);
  assert.equal(bad, null);
  assert.deepEqual(items, [{ isbn: A, title: "Luna <b>", numbers: "3", author: "Sol",
    cover: { id: "00000000-0000-4000-8000-000000000001", original: "月", lang: "ja" } }]);
});

test("el tomo 0 vale y uno a medias no deja guardar", () => {
  assert.equal(scan.payload([row({ number: 0 })]).items[0].numbers, "0");
  assert.equal(scan.payload([row(), row({ isbn: B, title: " " })]).bad, B);
  assert.equal(scan.payload([row({ number: null })]).bad, A);
  assert.equal(scan.payload([row({ step: "buscando" })]).bad, A);
});

test("si va a una serie tuya se dice cuál", () => {
  assert.equal(scan.payload([row({ series_id: 7 })]).items[0].series_id, 7);
});

test("cambiar el título suelta la serie y la portada que se habían propuesto", () => {
  assert.deepEqual([scan.edit(row({ series_id: 7 }), "title", "Otra")].map(r => [r.title, r.series_id, r.cover, r.author]), [["Otra", null, null, ""]]);
  assert.equal(scan.edit(row(), "title", "luna <B>").cover.file, "a.jpg");
  assert.equal(scan.edit(row(), "number", "12").number, 12);
  assert.equal(scan.edit(row(), "number", "").number, null);
  assert.equal(scan.edit(row(), "number", "1000").number, null);
});

test("un código solo vale si se lee dos veces seguidas", () => {
  const sure = scan.steady();
  assert.deepEqual([A, B, B, B, null, A, A].map(sure), [null, null, B, B, null, null, A]);
});

test("Añadir tiene la cámara y el buscador", () => {
  const page = text(views.add({ series: [] }));
  assert.match(page, /<video[^>]*playsinline/);
  assert.match(page, /data-change="scan-photo"/);
  assert.match(page, /id="q"/);
});

test("contesta en grande si lo tienes", () => {
  const says = (over, series) => { const { kind, body } = scan.heard(row({ title: "Luna", ...over }), series); return [kind, text(body).replace(/<[^>]+>/g, "|")]; };
  assert.deepEqual(says({}), ["falta", "|No lo tienes|Luna 3"]);
  assert.deepEqual(says({ owned: true }), ["tienes", "|Lo tienes|Luna 3"]);
  assert.deepEqual(says({ number: null })[1], "|¿Qué tomo es?|Es de Luna. Escribe abajo el número.");
  assert.match(says({ title: "" })[1], /No lo conozco/);
  assert.match(says({ title: "", step: "error" })[1], /Sin respuesta/);
  assert.match(says({ series_id: 7 }, [{ id: 7, summary: { wanted: [3] } }])[1], /Está en Quiero/);
});

test("de lo que ya tienes sale tu portada", () => {
  const page = text(scan.rows([row({ owned: true, series_id: 7, cover: null })], [{ id: 7, covers: { 3: { id: "mia" } } }]));
  assert.match(page, /src="\/api\/portadas\/mia"/);
});
