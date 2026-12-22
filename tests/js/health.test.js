import assert from "node:assert/strict";
import { test } from "node:test";
import { healthReport, health, reviewFirst } from "../../web/js/views.js";

const series = (id, title) => ({ id, title, volumes: [], location: "",
  summary: { owned: [], missing: [] } });
test("salud separa huecos, ubicación física, préstamos y ediciones sospechosas", () => {
  const a = series(1,"Luna"), b = series(2,"Luna Deluxe"), c = series(3,"Luna 2");
  a.summary = { owned: [1,3], missing: [2] };
  a.volumes = [{ number: 1, borrower: "<Ana>", lent_on: "2026-03-01" },
    { number: 3, borrower: "Sol", lent_on: "2026-03-02" }];
  b.kavita = { numbers: [1,2] };
  c.location = "Salón";
  c.summary.owned = [4];
  const state = { today: "2026-03-31", series: [a,b,c], backup: {} };
  const report = healthReport(state);
  assert.deepEqual(report.gaps, [a]);
  assert.deepEqual(report.places, [a]);
  assert.deepEqual(report.duplicates, [[a,b]]);
  assert.deepEqual(report.overdue.map(x => x.v.number), [1]);
  const html = String(health(state));
  assert.doesNotMatch(html, /<Ana>/);
  assert.match(html, /Tomos sin ubicación · 2/);
  assert.match(html, /data-do="edit"/);
  assert.match(html, /data-do="volume"/);
});
test("la revisión escapa el JSON y muestra las dos opciones", () => {
  const page = String(reviewFirst({ wishes: 0, rows: [{ title: "<img>", owned: "1, 3", missing: "2" }] }));
  assert.doesNotMatch(page, /<img>/);
  assert.match(page, /Faltan · 2/);
  assert.match(page, /first-back/);
  assert.match(page, /first-save/);
});
