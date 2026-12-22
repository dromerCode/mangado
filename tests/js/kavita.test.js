import assert from "node:assert/strict";
import { test } from "node:test";
import { kavitaPreview } from "../../web/js/views.js";

test("Kavita muestra destino, omisiones y solo permite aplicar novedades", () => {
  const row = { name: "<img>", target: 8, title: "Sol", add: [2,3], existing: [1], ignored: 1 };
  const page = String(kavitaPreview([row]));
  assert.doesNotMatch(page, /<img>/);
  assert.match(page, /Serie local · Sol/);
  assert.match(page, /Añadir en digital · 2-3/);
  assert.match(page, /Ya en digital · 1/);
  assert.match(page, /kavita-apply/);
  const empty = String(kavitaPreview([{ ...row, add: [], reason: "Ambigua" }]));
  assert.match(empty, /Omitida · Ambigua/);
  assert.doesNotMatch(empty, /kavita-apply/);
});
