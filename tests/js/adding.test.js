import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import * as adding from "../../web/js/adding.js";
import * as views from "../../web/js/views.js";
import { ghosts } from "../../web/js/books.js";

globalThis.document = { documentElement: { dataset: {} } };
const found = (over = {}) => ({ id: "00000000-0000-4000-8000-000000000001", title: "Luna <b>", original: "月", author: "Sol", year: 2001, lang: "ja", file: "a.jpg", series_id: null, ...over });
const text = value => String(value);
const serie = (id, title, owned = [], wanted = []) => ({ id, title, alt: [], author: "", original: "", covers: {}, volumes: [], summary: { owned, wanted, missing: [] } });
const mine = [serie(1, "Luna", [1, 2, 3], [5]), serie(2, "Luna roja", [1]), serie(3, "Akira", [1, 2])];
const ask = (query, over = {}) => { const { body, remote } = adding.local({ text: query, picked: null, other: false, ...over }, mine); return { page: text(body), remote }; };

test("dice al momento si lo tienes", () => {
  const have = ask("akira 2");
  assert.match(have.page, /Lo tienes/);
  assert.doesNotMatch(have.page, /data-do="note"/);
  assert.equal(have.remote, null);
  const lack = ask("akira 3").page;
  assert.match(lack, /No lo tienes/);
  assert.match(lack, /value="tengo" data-do="note" data-series="3" data-numbers="3"/);
  assert.match(lack, /value="quiero"/);
});

test("con varios a la vez dice cuáles faltan y solo apunta esos", () => {
  const page = ask("akira 1-4").page;
  assert.match(page, /Te faltan 3-4/);
  assert.match(page, /data-numbers="3-4"/);
  assert.match(ask("akira 1-2").page, /Los tienes/);
});

test("lo que ya está en Quiero no se vuelve a ofrecer", () => {
  const page = ask("luna 5", { picked: 1 }).page;
  assert.match(page, /Está en Quiero/);
  assert.doesNotMatch(page, /value="quiero"/);
});

test("si hay varias pregunta cuál, y también puede ser otra", () => {
  assert.equal(ask("luna 2").page.match(/data-do="pick"/g).length, 2);
  assert.match(ask("luna 2").page, /data-do="other"/);
  assert.equal(ask("luna 2", { other: true }).remote, "luna");
});

test("lo que no tienes se busca fuera sin el número", () => {
  const { page, remote } = ask("bleach 5");
  assert.match(page, /No lo tienes/);
  assert.equal(remote, "bleach");
  assert.deepEqual(ask(" b".trim()), { page: "", remote: null });
  assert.match(ask("978041660").page, /13 cifras/);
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
  assert.match(page, /data-do="by-hand"[^>]*>Apuntar «luna» sin portada/);
});

test("el formulario llega relleno con lo elegido", () => {
  const page = text(adding.form(found(), "", [5]));
  assert.match(page, /name="title"[^>]*value="Luna &#60;b&#62;"/);
  assert.match(page, /name="numbers"[^>]*value="5"/);
  assert.match(page, /data-n="5" aria-pressed="true"/);
  assert.match(page, /data-do="found-back"/);
  assert.match(page, /value="tengo"[^]*value="quiero"/);
});

test("el número del título no es un tomo, tampoco en una serie que aún no tienes", () => {
  const mob = found({ title: "Mob Psycho 100" });
  assert.deepEqual(adding.asked("mob psycho 100", mob), []);
  assert.deepEqual(adding.asked("Mob Psycho 100 3", mob), [3]);
  assert.deepEqual(adding.asked("luna 1-3", found({ title: "Luna" })), [1, 2, 3]);
  assert.deepEqual(adding.asked("luna 4", null), [4], "a mano, lo que hayas escrito");
});

test("si MangaDex la llama de otra forma, el título es el que has escrito", () => {
  assert.match(text(adding.form(found({ loose: true }), "El pecado de Luna", [])), /name="title"[^>]*value="El pecado de Luna"/);
});

test("a mano se conserva lo escrito y no hay portada", () => {
  const page = text(adding.form(null, "Luna", []));
  assert.match(page, /name="title"[^>]*value="Luna"/);
  assert.doesNotMatch(page, /<img/);
});

test("los números marcados se ven y la rejilla crece con lo escrito", () => {
  const page = text(adding.grid("1-2, 30", 24));
  assert.equal(page.match(/aria-pressed="true"/g).length, 3);
  assert.equal(page.match(/data-do="vol"/g).length, 48);
  assert.match(page, /data-do="vol-more"/);
});

test("la estantería vacía tiene libros por poner y lleva a Añadir", () => {
  const books = ghosts();
  assert.ok(books.length >= 5 && books.every(b => b.ghost && !b.home && b.label === "Añadir la primera serie"));
  for (const narrow of [false, true]) assert.match(text(views.home({ series: [serie(1, "Luna", [], [2])] }, narrow)), /id="stage"/);
  assert.match(text(views.emptyShelf()), /<h1[^>]*>La estantería está vacía[^]*href="#\/anadir"/);
});

test("los títulos reciben el foco sin marco", () => {
  assert.match(readFileSync(new URL("../../web/app.css", import.meta.url), "utf8"), /:is\(h1, h2\)\[tabindex="-1"\]:focus-visible \{ outline: 0; box-shadow: none \}/);
});
