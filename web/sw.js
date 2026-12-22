// Solo se guardan la interfaz local y los datos de consulta. Nada de fotos ni exportaciones.
const CACHE = "mangado-6";
const shell = [
  "/", "/app.css", "/manifest.webmanifest",
  ...["theme", "app", "lib", "isbn", "parts", "reading", "search", "sheets", "spine", "views"].map(name => `/js/${name}.js`),
  ...["icon.svg", "icon-180.png", "icon-192.png", "icon-512.png", "maskable-512.png"].map(name => `/icons/${name}`),
  ...["zen-maru-gothic-latin-500", "zen-maru-gothic-latin-700", "zen-maru-gothic-latin-900",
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

self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  if (shell.includes(url.pathname) || data.includes(url.pathname)) e.respondWith(read(e.request, url.pathname));
});
