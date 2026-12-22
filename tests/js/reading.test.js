import assert from "node:assert/strict";
import { test } from "node:test";
import { readingSummary } from "../../web/js/reading.js";
import { reading } from "../../web/js/views.js";

const series = (volumes, numbers = []) => ({
  id: 1, title: "Luna", volumes, kavita: { numbers },
  summary: { owned: [1,3], missing: [2], upcoming: [4] }
});
const state = (...items) => ({ today: "2026-03-31", series: items });
const done = (number, finished_on) => ({ number, progress: "leido", finished_on });

test("una serie empezada muestra el tomo en curso y después el primer hueco", () => {
  const s = series([done(1), { number: 3, progress: "leyendo" }]);
  const data = state(s, series([]));
  assert.equal(readingSummary(data).next.length, 1);
  assert.equal(readingSummary(data).next[0].n, 3);
  s.volumes[1] = done(3);
  assert.equal(readingSummary(data).next[0].n, 2);
  assert.match(String(reading(data)), /Te falta/);
  s.kavita.numbers.push(2);
  assert.match(String(reading(data)), /En Kavita/);
  s.volumes.push(done(2));
  assert.match(String(reading(data)), /No ha salido/);
  s.summary.upcoming = [];
  assert.deepEqual(readingSummary(data).next, []);
});

test("ritmo de 30 días incluido hoy, sin imputar fechas a lecturas antiguas", () => {
  const data = state(series([done(1, "2026-03-31"), done(2, "2026-03-02"), done(3, "2026-03-01"), done(4)]));
  const stats = readingSummary(data);
  assert.deepEqual([stats.read, stats.dated, stats.recent, stats.active], [4, 3, 2, 0]);
  assert.doesNotMatch(String(reading(state(series([done(1)])))), /últimos 30 días/);
});
