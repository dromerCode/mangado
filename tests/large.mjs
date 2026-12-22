// Interfaz real, colección generada en memoria. No hace falta arrancar la API.
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)("playwright");
const server = createServer(async (req, res) => {
  const path = req.url === "/" ? "/index.html" : req.url;
  if (!/^\/[\w./-]+$/.test(path) || path.includes("..")) return res.writeHead(404).end();
  try {
    const bytes = await readFile("web" + path);
    res.setHeader("Content-Type", ({ js: "text/javascript", css: "text/css", html: "text/html", woff2: "font/woff2" })[path.split(".").pop()] || "application/octet-stream");
    res.end(bytes);
  } catch { res.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const browser = await chromium.launch();
try {
  for (const width of [390, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 844 }, isMobile: width === 390, serviceWorkers: "block" });
    const owned = Array.from({length: 25}, (_, i) => i + 1).filter(n => n !== 7);
    const series = Array.from({length: 250}, (_, i) => ({
      id: i + 1, title: "Balda " + String(i).padStart(3, "0") + " Norte", location: "Salón",
      volumes: owned.map(number => ({ number, owned: 1 })),
      summary: { owned, missing: [7], published: 25, upcoming: [] }
    }));
    const state = { series, stats: { series: 250, volumes: 6000, missing: 250 }, wishes: [], notices: [] };
    await page.route("**/api/**", r => r.fulfill({ json: r.request().url().endsWith("estado") ? state : [] }));
    await page.goto("http://127.0.0.1:" + server.address().port);
    await page.waitForSelector(".shelf");
    const result = await page.evaluate(async data => {
      const views = await import("/js/views.js");
      const view = document.querySelector("main");
      const measure = fn => {
        const times = [];
        for (let i=0; i<3; i++) {
          const start = performance.now();
          view.innerHTML = String(fn());
          void view.offsetHeight;
          times.push(performance.now()-start);
        }
        return Math.round(times.sort((a,b) => a-b)[1]*10)/10;
      };
      const home = measure(() => views.home(data));
      const spines = view.querySelectorAll(".spine").length;
      const shop = measure(() => views.shopResults(data, "", null));
      const search = measure(() => views.shopResults(data, "balda 249 norte 7", null));
      return { home, spines, shop, search, answer: view.querySelector(".answer")?.innerText };
    }, state);
    console.log(width, result);
    assert.match(result.answer, /Hueco/);
    assert.equal(result.spines, 200);
    await page.reload();
    await page.getByRole("link", { name: "Siguiente" }).first().click();
    await page.getByText("Página 2 de 32", { exact: true }).first().waitFor();
    await page.evaluate(() => { location.hash = "#/estante/32"; });
    const last = page.getByRole("link", { name: /Balda 249 Norte, en papel/ });
    await last.waitFor();
    await last.press("Enter");
    await page.getByRole("button", { name: "Tomo 7, te falta, Balda 249 Norte" }).press("Enter");
    await page.getByRole("dialog", { name: "Balda 249 Norte 7" }).waitFor();
    await page.keyboard.press("Escape");
    await page.locator('nav a[href="#/tienda"]').click();
    await page.fill("#ask", "balda 249 norte 7");
    assert.match(await page.locator(".answer").innerText(), /Hueco/);
    await page.close();
  }
} finally { await browser.close(); server.close(); }
