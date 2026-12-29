import assert from "node:assert/strict";
import { test } from "node:test";
import { search } from "../../web/js/search.js";
import { numbersIn } from "../../web/js/lib.js";
import { byISBN, codeIn, scanLine, validISBN } from "../../web/js/isbn.js";
import { artwork, lookOf, MOTIFS } from "../../web/js/spine.js";

const s = (title, alt = [], volumes = []) => ({ title, alt, volumes });
const all = [s("Vinland Saga"), s("Mob Psycho 100"), s("Los diarios de la boticaria", ["The Apothecary Diaries"]), s("Pokémon"), s("Akira"), s("20th Century Boys")];
const names = (q) => search(q, all).results.map((x) => x.title);

test("encuentra por trozos, sin acentos y por el otro título", () => {
  assert.deepEqual(names("vin"), ["Vinland Saga"]);
  assert.deepEqual(names("saga"), ["Vinland Saga"]);
  assert.deepEqual(names("pokemon"), ["Pokémon"]);
  assert.deepEqual(names("apothecary"), ["Los diarios de la boticaria"]);
  assert.deepEqual(names("vinlandsaga"), ["Vinland Saga"]);
  const far = [s("나 혼자만 레벨업"), s("東京喰種")];
  assert.deepEqual(["나 혼자만", "喰種"].map((q) => search(q, far).results.length), [1, 1]);
  assert.deepEqual(names("zzz"), []);
  assert.deepEqual(names("  "), []);
});

test("separa el tomo sin romper títulos con número", () => {
  assert.deepEqual(search("vinland 12", all).numbers, [12]);
  assert.deepEqual(search("vinland 1-3, 5", all).numbers, [1, 2, 3, 5]);
  assert.deepEqual(search("mob psycho 100", all).numbers, []);
  assert.deepEqual(search("mob psycho 100 3", all).numbers, [3]);
  assert.deepEqual(search("mob psycho 100 1", all).numbers, [1], "el 1 no es el principio del 100");
  assert.deepEqual(search("20th century boys 2", all).numbers, [2]);
  assert.deepEqual(search("20th", all).numbers, []);
  assert.deepEqual([search("bleach 5", all).title, search("bleach", all).title], ["bleach", "bleach"]);
});

test("lee los tomos escritos de cualquier manera", () => {
  assert.deepEqual(numbersIn("1-3, 5"), [1, 2, 3, 5]);
  assert.deepEqual(numbersIn(" 7 ; 2 - 4  2"), [2, 3, 4, 7]);
  assert.deepEqual(numbersIn("1–3, 5 — 6"), [1, 2, 3, 5, 6], "los guiones largos que pone el móvil");
  assert.deepEqual(numbersIn(""), []);
  assert.deepEqual(numbersIn("hola, 3-, -2, 5-1, 0-1"), [0, 1]);
  assert.equal(numbersIn("1-999999999").length, 0);
});

test("códigos: cuáles son de libro y cuál es tuyo", () => {
  assert.equal(codeIn("ISBN-13: 978-0-306-40615-7"), "9780306406157");
  assert.equal(codeIn("akira 3"), null);
  assert.equal(validISBN("9791090636071"), true);
  assert.equal(validISBN("4006381333931"), false);
  const [luna] = [s("Luna", [], [{ number: 1, isbn: null }, { number: 4, isbn: "9780306406157" }])];
  assert.deepEqual(byISBN("9780306406157", [luna]), { series: luna, number: 4 });
  assert.equal(byISBN("9783161484100", [luna]), null);
  assert.equal(scanLine(new Uint8Array(300)), undefined);
});

test("cada serie tiene siempre el mismo lomo y todos los motivos dibujan", () => {
  assert.deepEqual(lookOf(s("Akira")), lookOf(s("Akira")));
  const drawn = new Set();
  for (let i = 0; i < 400; i++) {
    const it = s(`A'(${i})`);
    drawn.add(lookOf(it).motif);
    assert.doesNotMatch(artwork(it, 5, 26, 150), /NaN|undefined/);
  }
  assert.equal(drawn.size, MOTIFS.length);
});
