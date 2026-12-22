import assert from "node:assert/strict";
import { test } from "node:test";
import { search, verdict } from "../../web/js/search.js";
import { artwork, lookOf, MOTIFS } from "../../web/js/spine.js";

const s = (title, alt = [], summary = {}) => ({ title, alt, summary: { owned: [], upcoming: [], missing: [], published: 0, ...summary } });
const all = [s("Vinland Saga"), s("Mob Psycho 100"), s("Los diarios de la boticaria", ["The Apothecary Diaries"]), s("Pokémon"), s("Akira"), s("20th Century Boys")];
const names = (q) => search(q, all).results.map((x) => x.title);

test("encuentra por trozos, sin acentos y por el otro título", () => {
  assert.deepEqual(names("vin"), ["Vinland Saga"]);
  assert.deepEqual(names("saga"), ["Vinland Saga"]);
  assert.deepEqual(names("pokemon"), ["Pokémon"]);
  assert.deepEqual(names("apothecary"), ["Los diarios de la boticaria"]);
  assert.deepEqual(names("vinlandsaga"), ["Vinland Saga"]);
  assert.deepEqual(names("zzz"), []);
  assert.deepEqual(names("  "), []);
});

test("separa el tomo sin romper títulos con número", () => {
  assert.equal(search("vinland 12", all).number, 12);
  assert.equal(search("mob psycho 100", all).number, null);
  assert.equal(search("mob psycho 100 3", all).number, 3);
  assert.equal(search("20th", all).number, null);
});

test("veredicto", () => {
  const x = s("X", [], { owned: [1, 2], upcoming: [5], published: 4 });
  assert.equal(verdict(x, 2), "tienes");
  assert.equal(verdict(x, 3), "falta");
  assert.equal(verdict(x, 5), "no-ha-salido");
  assert.equal(verdict(x, 9), "falta-sin-datos");
});

test("cada serie tiene siempre el mismo lomo y todos los motivos dibujan", () => {
  assert.deepEqual(lookOf(s("Akira")), lookOf(s("Akira")));
  for (const motif of MOTIFS) assert.doesNotMatch(artwork({ title: "A'(b)", look: { motif } }, 5, 26, 150), /NaN|undefined/);
});
