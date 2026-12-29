import assert from "node:assert/strict";
import test from "node:test";
import { settled, when } from "../../web/js/lib.js";

const never = new Promise(() => {});

test("espera a que acabe todo, también lo que falla", async () => {
  let done = false;
  const slow = new Promise((ok) => setTimeout(ok, 30)).then(() => { done = true; });
  await settled([slow, Promise.reject(new Error("sin portada"))], 5000);
  assert.ok(done);
});

test("si algo no contesta nunca, no se queda esperando para siempre", async () => {
  const start = Date.now();
  await settled([never], 40);
  assert.ok(Date.now() - start < 1000);
});

test("las fechas se dicen como se hablan", () => {
  const now = new Date(2026, 11, 29, 20, 0);
  assert.equal(when("2026-12-29T18:28:24", now), "hoy a las 18:28");
  assert.equal(when("2026-12-28T09:05:00", now), "ayer a las 9:05");
  assert.equal(when("2026-12-03T00:00:00", now), "el 3 de diciembre a las 0:00");
  assert.equal(when("2025-12-29T18:28:24", now), "el 29 de diciembre de 2025 a las 18:28");
});
