import assert from "node:assert/strict";
import test from "node:test";
import { settled } from "../../web/js/lib.js";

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
