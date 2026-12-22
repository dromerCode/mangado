import assert from "node:assert/strict";
import { test } from "node:test";
import { api, readOnly } from "../../web/js/lib.js";

test("una respuesta de caché bloquea escrituras incluso con wifi, hasta recuperar el servidor", async t => {
  const banner = { hidden: true };
  const nav = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { onLine: true } });
  globalThis.document = { getElementById: () => banner };
  t.after(() => {
    delete globalThis.document;
    if (nav) Object.defineProperty(globalThis, "navigator", nav);
    else delete globalThis.navigator;
  });
  const network = t.mock.method(globalThis, "fetch", async () =>
    new Response("{}", { headers: { "X-Mangado-Offline": "1" } }));
  await api("GET", "estado");
  assert.ok(readOnly());
  for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
    await assert.rejects(api(method, "series"), /No se ha guardado/);
  }
  assert.equal(network.mock.callCount(), 1);
  network.mock.mockImplementation(async () => new Response("{}"));
  await api("GET", "estado");
  assert.equal(readOnly(), false);
  await api("PATCH", "series");
  assert.equal(network.mock.callCount(), 3);
});
