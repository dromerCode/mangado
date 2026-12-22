import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const code = readFileSync(new URL("../../web/sw.js", import.meta.url), "utf8");
const id = (n) => `/api/portadas/${n.toString(16).padStart(16, "0")}`;

/** El service worker con cachés y red de mentira. */
function worker(network) {
  const stores = new Map(), on = {};
  const store = (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const saved = stores.get(name), key = (r) => new URL(r.url || r, "https://m.test").pathname;
    return { match: async (r) => saved.get(key(r))?.clone(), put: async (r, v) => { saved.set(key(r), v); }, delete: async (r) => saved.delete(key(r)),
      keys: async () => [...saved.keys()].map((k) => new Request("https://m.test" + k)), addAll: async () => {} };
  };
  vm.runInNewContext(code, { URL, Response, Headers, AbortController, setTimeout, clearTimeout, location: { origin: "https://m.test" }, fetch: network,
    caches: { open: async (name) => store(name), keys: async () => [...stores.keys()], delete: async (name) => stores.delete(name) },
    self: { addEventListener: (name, fn) => { on[name] = fn; }, skipWaiting() {}, clients: { claim() {} } } });
  const get = async (path) => {
    let reply, extra = [];
    on.fetch({ request: new Request("https://m.test" + path), respondWith: (r) => { reply = r; }, waitUntil: (p) => extra.push(p) });
    const result = reply && await reply;
    await Promise.all(extra);
    return result;
  };
  return { stores, get, activate: async () => { let done; on.activate({ waitUntil: (p) => { done = p; } }); await done; } };
}

test("una portada vista se guarda y ya no vuelve a pedirse", async () => {
  let asked = 0;
  const w = worker(async () => { asked++; return new Response("foto"); });
  assert.equal(await (await w.get(id(1))).text(), "foto");
  assert.equal(await (await w.get(id(1))).text(), "foto");
  assert.equal(asked, 1);
});

test("no se guardan errores ni se tocan otras rutas", async () => {
  const w = worker(async () => new Response("no", { status: 404 }));
  assert.equal((await w.get(id(1))).status, 404);
  assert.equal([...w.stores.values()].reduce((n, s) => n + s.size, 0), 0);
  for (const path of ["/api/portadas/otra", "/api/exportar", "/api/series/1/portadas"]) assert.equal(await w.get(path), undefined);
});

test("como mucho 1500 portadas: se van las más antiguas", async () => {
  const w = worker(async () => new Response("foto"));
  await w.get(id(0));
  const saved = [...w.stores.values()].find((s) => s.size);
  for (let n = 1; n < 1500; n++) saved.set(id(n), new Response("foto"));
  await w.get(id(1500));
  assert.equal(saved.size, 1500);
  assert.ok(!saved.has(id(0)) && saved.has(id(1500)));
});

test("al actualizar la app se conservan las portadas", async () => {
  const w = worker(async () => new Response("foto"));
  await w.get(id(1));
  w.stores.set("mangado-6", new Map());
  await w.activate();
  assert.equal(w.stores.has("mangado-6"), false);
  assert.equal([...w.stores.values()].reduce((n, s) => n + s.size, 0), 1);
});
