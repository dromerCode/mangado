import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import * as adding from "../../web/js/adding.js";
import * as views from "../../web/js/views.js";
import { ghosts } from "../../web/js/books.js";

globalThis.document = { documentElement: { dataset: {} } };
const found = (over = {}) => ({ id: "00000000-0000-4000-8000-000000000001", title: "Luna <b>", original: "月", author: "Sol", year: 2001, lang: "ja", file: "a.jpg", series_id: null, ...over });
const text = value => String(value);
const state = { photos: [], recognizer: { reads: [] }, series: [], wishes: [], stats: { volumes: 0, series: 0 } };

test("lee los tomos escritos de cualquier manera", () => {
  assert.deepEqual(adding.numbersIn("1-3, 5"), [1, 2, 3, 5]);
  assert.deepEqual(adding.numbersIn(" 7 ; 2 - 4  2"), [2, 3, 4, 7]);
  assert.deepEqual(adding.numbersIn(""), []);
  assert.deepEqual(adding.numbersIn("hola, 3-, -2, 5-1, 0-1"), [0, 1]);
  assert.equal(adding.numbersIn("1-999999999").length, 0);
});

test("el primer toque marca hasta ahí y los demás ponen o quitan uno", () => {
  assert.equal(adding.tap("", 12), "1-12");
  assert.equal(adding.tap("1-12", 5), "1-4, 6-12");
  assert.equal(adding.tap("1-4, 6-12", 5), "1-12");
  assert.equal(adding.tap("1-12", 14), "1-12, 14");
  assert.equal(adding.tap("1", 1), "");
});

test("los resultados enseñan portada, y la que ya tienes lleva a su ficha", () => {
  const page = text(adding.results([found(), found({ id: "x", file: null, series_id: 7 })], "luna"));
  assert.match(page, /src="\/api\/buscar\/00000000-0000-4000-8000-000000000001\/a\.jpg"/);
  assert.match(page, /data-do="found-pick" data-i="0"/);
  assert.match(page, /href="#\/serie\/7"[^]*Ya la tienes/);
  assert.doesNotMatch(page, /data-i="1"|<b>/);
  assert.match(page, /data-do="by-hand"[^>]*>Apuntar «luna» a mano/);
});

test("sin escribir nada también se puede apuntar a mano", () => {
  assert.match(text(adding.results([], "")), /data-do="by-hand"[^>]*>Apuntar a mano/);
});

test("el formulario llega relleno con lo elegido", () => {
  const page = text(adding.form(found(), ""));
  assert.match(page, /name="title"[^>]*value="Luna &#60;b&#62;"/);
  assert.match(page, /name="author"[^>]*value="Sol"/);
  assert.match(page, /data-do="found-back"/);
  assert.equal(page.match(/data-do="vol"/g).length, 24);
  assert.doesNotMatch(page, /name="published"[^>]*value="\d/);
});

test("a mano se conserva lo escrito y no hay portada", () => {
  const page = text(adding.form(null, "Luna"));
  assert.match(page, /name="title"[^>]*value="Luna"/);
  assert.doesNotMatch(page, /<img/);
  assert.ok(page.indexOf('name="title"') < page.indexOf('name="numbers"'));
});

test("los números marcados se ven y la rejilla crece con lo escrito", () => {
  const page = text(adding.grid("1-2, 30", 24));
  assert.equal(page.match(/aria-pressed="true"/g).length, 3);
  assert.equal(page.match(/data-do="vol"/g).length, 48);
  assert.match(page, /data-do="vol-more"/);
});

test("Añadir empieza por el buscador y sigue teniendo la foto", () => {
  const page = text(views.add(state, { text: "", options: [], chosen: undefined }));
  assert.ok(page.indexOf('id="q"') < page.indexOf('data-change="photo"'));
});

test("la estantería vacía tiene libros por poner", () => {
  const books = ghosts();
  assert.ok(books.length >= 5 && books.every(b => b.ghost && !b.home && b.label === "Añadir la primera serie"));
  const page = text(views.home(state, false)) + text(views.home(state, true));
  assert.equal(page.match(/id="stage"/g).length, 2);
  const foot = text(views.emptyShelf(state));
  assert.match(foot, /<h1[^>]*>La estantería está vacía/);
  assert.match(foot, /href="#\/anadir"/);
  assert.match(foot, /href="#\/inicio"/);
  assert.doesNotMatch(text(views.emptyShelf({ ...state, wishes: [{}] })), /#\/inicio/);
});

test("los títulos reciben el foco sin marco", () => {
  assert.match(readFileSync(new URL("../../web/app.css", import.meta.url), "utf8"), /:is\(h1, h2\)\[tabindex="-1"\]:focus-visible \{ outline: 0; box-shadow: none \}/);
});
