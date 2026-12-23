import assert from "node:assert/strict";
import { test } from "node:test";
import { byISBN, validISBN, scanLine } from "../../web/js/isbn.js";
import { shopResults } from "../../web/js/views.js";

const series = [{ id: 1, title: "Luna", volumes: [
  { number: 1, isbn: "9780306406157", borrower: "Ana" },
  { number: 2, isbn: "9788467917598" }
], summary: { owned: [1, 3], missing: [2, 4], upcoming: [], published: 4 } }];
const answer = text => String(shopResults({ series, wishes: [] }, text, null));

test("ISBN de libro, control y desconocidos", () => {
  assert.equal(byISBN("ISBN-13: 978-0-306-40615-7", series).number, 1);
  assert.equal(validISBN("9791090636071"), true);
  assert.equal(validISBN("4006381333931"), false);
  assert.match(answer("9780306406158"), /Comprueba/);
  assert.match(answer("9783161484100"), /sin asociar/);
  assert.doesNotMatch(answer("9783161484100"), /Me lo llevo/);
  assert.equal(scanLine(new Uint8Array(300)), undefined);
});

test("distingue prestado, hueco, siguiente y número sin confirmar", () => {
  assert.match(answer("9780306406157"), /Prestado a Ana/);
  assert.match(answer("9788467917598"), /Hueco/);
  assert.match(answer("luna 2"), /Hueco/);
  assert.match(answer("luna 4"), /Te falta/);
  assert.doesNotMatch(answer("luna 4"), /Hueco/);
  assert.match(answer("luna 5"), /no sé si el 5 existe/);
});

test("un título ambiguo pide elegir serie y conserva el número", () => {
  const state = { series: [...series, { ...series[0], id: 2, title: "Luna roja" }], wishes: [] };
  const page = String(shopResults(state, "lun 2", null));
  assert.doesNotMatch(page, /Me lo llevo/);
  assert.match(page, /data-series="2" data-n="2"/);
});

test("sin series y sin escribir nada no dice que no la tienes", () => {
  const empty = text => String(shopResults({ series: [], wishes: [] }, text, null));
  assert.doesNotMatch(empty(" "), /No la tienes/);
  assert.match(empty(" "), /Aún no has apuntado ninguna serie/);
  assert.match(empty("Luna"), /No la tienes/);
});
