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
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
try {
  await Promise.all([390, 1280].map(async (width) => {
    const phone = width === 390;
    const page = await browser.newPage({ viewport: { width, height: 844 }, isMobile: phone, serviceWorkers: "block" });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const serie = (id, title, total) => {
      const owned = Array.from({ length: total }, (_, i) => i + 1).filter((n) => n !== 7);
      return { id, title, author: "", original: "", alt: [], look: {}, covers: {}, volumes: owned.map((number) => ({ number, owned: 1 })), summary: { owned, missing: [7], published: total, upcoming: [] } };
    };
    const series = [...Array.from({ length: 299 }, (_, i) => serie(i + 1, "Balda " + String(i).padStart(3, "0") + " Norte", 25)), serie(300, "Una Pieza", 110)];
    const state = { today: "2026-12-22", series, stats: { series: 300, volumes: 7285, missing: 300 }, wishes: [], notices: [] };
    await page.route("**/api/**", (r) => r.fulfill({ json: r.request().url().endsWith("estado") ? state : [] }));
    await page.goto("http://127.0.0.1:" + server.address().port);
    await page.waitForSelector(phone ? ".lying" : ".stage.on");
    const books = () => page.locator(".book").count();
    const result = await page.evaluate(async ({ data, phone }) => {
      const views = await import("/js/views.js");
      const view = document.createElement("div");
      document.body.append(view);
      const measure = (fn) => {
        const times = [];
        for (let i = 0; i < 3; i++) {
          const start = performance.now();
          view.innerHTML = String(fn());
          void view.offsetHeight;
          times.push(performance.now() - start);
        }
        return Math.round(times.sort((a, b) => a - b)[1] * 10) / 10;
      };
      const home = measure(() => views.home(data, phone));
      const shop = measure(() => views.shopResults(data, "", null));
      const search = measure(() => views.shopResults(data, "balda 249 norte 7", null));
      const answer = view.querySelector(".answer")?.innerText;
      view.remove();
      return { home, shop, search, answer };
    }, { data: state, phone });
    assert.match(result.answer, /Hueco/);
    if (phone) assert.equal(await page.locator(".lying").count(), 300);
    else {
      assert.ok(await books() <= 31);
      await page.locator('.book[tabindex="0"]').focus();
      await page.keyboard.press("End");
      await page.waitForFunction(() => /Una Pieza/.test(document.querySelector("#caption").innerText));
      assert.ok(await books() <= 31);
      // Cuadros mientras se recorre medio estante de un tirón
      result.frame = await page.evaluate(async () => {
        const times = [];
        let last = performance.now();
        for (let i = 0; i < 40; i++) {
          document.querySelector(".stage").dispatchEvent(new WheelEvent("wheel", { deltaY: -60, cancelable: true }));
          await new Promise(requestAnimationFrame);
          const now = performance.now();
          times.push(now - last);
          last = now;
        }
        return Math.round(times.sort((a, b) => a - b)[20] * 10) / 10;
      });
      assert.ok(await books() <= 31);
    }
    console.log(width, result);
    await page.evaluate(() => { location.hash = "#/serie/300/109"; });
    await page.waitForFunction(() => document.querySelector("#caption h1")?.innerText === "Una Pieza 109" && document.querySelector(".stage.on"));
    assert.match(await page.locator('.book[tabindex="0"]').getAttribute("aria-label"), /^Tomo 109, lo tienes, Una Pieza/);
    assert.ok(await books() <= 31);
    assert.equal(await page.locator(".tick").count(), 110);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    await page.evaluate(() => { location.hash = "#/serie/250/7"; });
    await page.waitForFunction(() => /Balda 249 Norte 7/.test(document.querySelector("#caption")?.innerText));
    await page.getByRole("button", { name: "Ver tomo" }).click();
    await page.getByRole("dialog", { name: "Balda 249 Norte 7" }).waitFor();
    await page.keyboard.press("Escape");
    await page.locator('nav a[href="#/tienda"]').click();
    await page.fill("#ask", "balda 249 norte 7");
    assert.match(await page.locator(".answer").innerText(), /Hueco/);
    assert.deepEqual(errors, []);
    await page.close();
  }));
} finally { await browser.close(); server.close(); }
