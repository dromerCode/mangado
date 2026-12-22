import assert from "node:assert/strict";
import { test } from "node:test";
import { loans, borrowed } from "../../web/js/views.js";

test("préstamos por antigüedad y aviso desde el día 30", () => {
  const volumes = [null, "2026-03-31", "2026-03-02", "2026-03-01"].map((lent_on, number) =>
    ({ lent_on, borrower: "<Ana>", number }));
  const state = { today: "2026-03-31", series: [{ id: 1, title: "Akira", volumes }] };
  assert.deepEqual(loans(state).map(x => [x.age, x.overdue]), [[30, true], [29, false], [0, false]]);
  assert.doesNotMatch(String(borrowed(state)), /<Ana>/);
  assert.match(String(borrowed(state)), /Revisar · 30 días/);
});
