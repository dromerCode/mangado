// Se guardan la interfaz, los datos de consulta y las portadas vistas. Nada de exportaciones.
const CACHE = "mangado-15";
const COVERS = "mangado-portadas", MOST = 1500; // las portadas no cambian nunca: sobreviven a las actualizaciones
const shell = [
  "/", "/app.css", "/books.css", "/cat.css", "/manifest.webmanifest",
  ...["mochiy-pop-one", "m-plus-rounded-1c"].map(name => `/fonts/LICENSE-${name}.txt`),
  ...["theme", "app", "state", "pages", "shelf", "scanning", "finding", "doing", "cat", "lib", "adding", "scan", "isbn", "books", "stage", "parts", "search", "sheets", "spine", "views"].map(name => `/js/${name}.js`),
  ...["icon.svg", "icon-180.png", "icon-192.png", "icon-512.png", "maskable-512.png"].map(name => `/icons/${name}`),
  ...["mochiy-pop-one-latin-400", "m-plus-rounded-1c-latin-500", "m-plus-rounded-1c-latin-800", "zen-maru-gothic-latin-500", "zen-maru-gothic-latin-700", "zen-maru-gothic-latin-900",
    "kaisei-decol-latin-700", "dela-gothic-one-latin-400", "shippori-mincho-b1-latin-800",
    "potta-one-latin-400", "yusei-magic-latin-400"].map(name => `/fonts/${name}-normal.woff2`),
];
const data = ["/api/estado", "/api/catalogo"];
self.addEventListener("install", e => e.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  await cache.addAll([...shell, ...data]);
  await self.skipWaiting();
})()));
self.addEventListener("activate", e => e.waitUntil((async () => {
  for (const key of await caches.keys()) {
    if (/^mangado-\d+$/.test(key) && key !== CACHE) await caches.delete(key);
  }
  await self.clients.claim();
})()));

async function read(request, path) {
  const cache = await caches.open(CACHE).catch(() => null);
  if (!cache) return fetch(request);
  if (shell.includes(path)) return (await cache.match(path)) || fetch(request);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  let response;
  try {
    response = await fetch(request, { cache: "no-store", signal: controller.signal });
    clearTimeout(timeout);
    if (response.ok) await cache.put(path, response.clone()).catch(() => {});
    if (response.status < 500) return response;
  } catch {
    // También ocurre si el móvil tiene wifi pero no llega al servidor.
  } finally { clearTimeout(timeout); }
  const saved = await cache.match(path);
  if (!saved) return response || Response.error();
  const headers = new Headers(saved.headers);
  headers.set("X-Mangado-Offline", "1");
  return new Response(saved.body, { headers });
}

async function cover(event, path) {
  const cache = await caches.open(COVERS).catch(() => null), saved = await cache?.match(path);
  if (saved) return saved;
  const response = await fetch(event.request);
  if (cache && response.ok) {
    const copy = response.clone();
    event.waitUntil((async () => {
      await cache.put(path, copy);
      const keys = await cache.keys();
      for (const old of keys.slice(0, Math.max(0, keys.length - MOST))) await cache.delete(old);
    })().catch(() => {}));
  }
  return response;
}

self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  if (/^\/api\/portadas\/[0-9a-f]{16}$/.test(url.pathname)) e.respondWith(cover(e, url.pathname));
  else if (shell.includes(url.pathname) || data.includes(url.pathname)) e.respondWith(read(e.request, url.pathname));
});
