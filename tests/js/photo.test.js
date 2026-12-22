import assert from "node:assert/strict";
import { test } from "node:test";
import { photo } from "../../web/js/views.js";

test("la revisión señala el tomo dudoso aunque los demás se lean bien", () => {
  const evidence = [1, 3].map(number => ({ number, source: "ocr", text: "Akira",
    confidence: number === 3 ? .64 : .99, box: [.1, .2, .3, .4] }));
  const proposals = [{ title: "Akira", numbers: [1, 3], owned_already: [], evidence }];
  const page = String(photo({ series: [], recognizer: { reads: ["texto"] } },
    { id: "foto", result: { proposals, unknown_codes: [], unknown_text: [] } }));
  assert.match(page, /Lectura dudosa.*tomos 3 antes/);
  assert.match(page, /value="1, 3"/);
});
