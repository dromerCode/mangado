// Lo que confunde o hace perder tomos: se prueba como lo haría una persona. Deja la colección como estaba.
//   node tests/detalles.mjs URL        (lo lanza e2e.sh, con la colección de muestra)
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)("playwright");
const [url] = process.argv.slice(2), only = process.env.SOLO;
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
const errors = [], made = [];
const size = (width, height) => ({ viewport: { width, height }, locale: "es-ES", serviceWorkers: "block", ...(width < 700 && { isMobile: true, hasTouch: true }) });
const PHONE = size(390, 750), DESK = size(1280, 800);

async function open(options, route = "") {
  const page = await (await browser.newContext(options)).newPage();
  page.setDefaultTimeout(6000);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${url}/#/${route}`);
  await page.waitForFunction(() => document.querySelector("#view").innerText.trim() && !document.body.classList.contains("placing"));
  return page;
}
const series = async () => (await (await fetch(`${url}/api/estado`)).json()).series;
const summary = async (id) => (await series()).find((s) => s.id === id).summary;
async function create(title, numbers, state = "tengo") {
  const response = await fetch(`${url}/api/apuntar`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ state, items: [{ title, numbers }] }) });
  const [id] = (await response.json()).series;
  if (!made.includes(id)) made.push(id);
  return id;
}
const says = (page, what) => page.waitForFunction((what) => new RegExp(what).test(document.getElementById("toast").innerText), what);
const checks = {
  async "añadir tomos a una serie no te quita los que tienes ni se calla los errores"() {
    const id = await create("Zulú", "1-3"), page = await open(PHONE, `serie/${id}`);
    const more = async (text, button) => { await page.fill(".more [name=numbers]", text); await page.locator(".more").getByRole("button", { name: button }).tap(); };
    await more("2", "Los quiero");
    await says(page, "ya estaba");
    assert.deepEqual(await summary(id), { owned: [1, 2, 3], wanted: [], missing: [] }, "querer uno que tienes no te lo quita");
    await more("5-7, 12-10", "Los tengo");
    await says(page, "12-10.*al revés");
    assert.deepEqual((await summary(id)).owned, [1, 2, 3], "o entra todo o no entra nada");
    assert.equal(await page.inputValue(".more [name=numbers]"), "5-7, 12-10", "lo escrito sigue ahí para corregirlo");
    await more("5–6", "Los tengo"); // el guion largo que pone el móvil
    await says(page, "Zulú 5-6, a la estantería");
    assert.deepEqual((await summary(id)).owned, [1, 2, 3, 5, 6]);
    await page.locator("#toast button").tap();
    await says(page, "Deshecho");
    assert.deepEqual((await summary(id)).owned, [1, 2, 3]);
    await more("3-4", "Los quiero");
    await says(page, "Zulú 4, a Quiero");
    assert.deepEqual(await summary(id), { owned: [1, 2, 3], wanted: [4], missing: [] });
  },
  async "el 100 de Mob Psycho no es un tomo"() {
    const page = await open(PHONE, "anadir");
    for (const [text, numbers] of [["mob psycho 100", ""], ["mob psycho 100 3", "3"]]) {
      await page.fill("#q", text);
      await page.locator(".find", { hasText: "Mob Psycho 100" }).tap();
      assert.equal(await page.inputValue("[name=title]"), "Mob Psycho 100");
      assert.equal(await page.inputValue("[name=numbers]"), numbers, text);
      await page.getByText("No es esta").tap();
    }
  },
  async "crear y borrar una serie sin avisos falsos por el camino"() {
    const page = await open(PHONE, "anadir");
    await page.evaluate(() => {
      window.pages = [];
      new MutationObserver(() => { const text = document.querySelector("#view").innerText; if (/no está/.test(text)) pages.push(text); }).observe(document.querySelector("#view"), { childList: true, subtree: true });
    });
    await page.route("**/api/estado", async (r) => { await new Promise((ok) => setTimeout(ok, 300)); await r.continue(); });
    await page.fill("#q", "yankee 2");
    await page.getByText("Apuntar «yankee» sin portada").tap();
    await page.getByRole("button", { name: "Los tengo" }).tap();
    await page.waitForFunction(() => /yankee 2/.test(document.querySelector("#caption h1")?.innerText));
    made.push((await series()).find((s) => s.title === "yankee").id);
    await page.getByRole("button", { name: "Editar" }).tap();
    await page.getByRole("button", { name: "Borrar serie" }).tap();
    await page.waitForSelector(".pile");
    assert.equal(await page.getByRole("link", { name: /^yankee/ }).count(), 0, "al llegar a la estantería ya no está");
    assert.deepEqual(await page.evaluate(() => pages), []);
  },
  async "la barra de abajo no tapa nada de lo que hay que ver"() {
    const { id } = (await series()).find((s) => s.title === "Chainsaw Man");
    await Promise.all([[360, 640], [390, 750], [412, 915], [1366, 633], [1280, 800], [1920, 945]].map(async ([w, h]) => {
      const page = await open(size(w, h), `serie/${id}`), room = (selector) => page.evaluate((selector) => document.getElementById("nav").getBoundingClientRect().top - document.querySelector(selector).getBoundingClientRect().bottom, selector);
      assert.match(await page.locator(".obi").first().innerText(), /Quieres 17/);
      assert.ok(await room(".obi") >= 6, `${w}x${h}: el aviso de lo que quieres se ve entero (${await room(".obi")})`);
      if (w > 700) {
        await page.goto(`${url}/#/`);
        await page.locator("#caption", { hasText: "Abrir serie" }).waitFor();
        assert.ok(await room("#caption .row a") >= 10, `${w}x${h}: «Abrir serie» respira (${await room("#caption .row a")})`);
      }
      await page.context().close();
    }));
  },
  async "buscar no esconde el escáner: en PC sigue al lado y en el móvil queda a un toque"() {
    const desk = await open(DESK, "anadir"), spot = () => desk.locator("#q").boundingBox().then((b) => [b.x, b.y, b.width]), before = await spot();
    await desk.fill("#q", "vinl");
    assert.ok(await desk.locator("#scan-open").isVisible());
    assert.deepEqual(await spot(), before, "ni mueve de sitio lo que escribes");
    const page = await open(PHONE, "anadir"), again = page.getByRole("button", { name: /^Escanear códigos, 1 sin guardar/ });
    await page.fill("#q", "9780306406157"); // un código escrito es como uno escaneado
    await page.locator(".scan").waitFor();
    assert.equal(await page.locator("[data-do=rescan]").isVisible(), false, "con el escáner delante sobra");
    await page.fill("#q", "vinl");
    assert.equal(await page.locator("#scanner").isVisible(), false);
    await again.tap();
    await page.locator(".scan").waitFor();
    assert.equal(await page.inputValue("#q"), "");
  },
};
for (const [name, check] of Object.entries(checks)) {
  if (only && !name.includes(only)) continue;
  await check();
  console.log("·", name);
}
for (const id of made) await fetch(`${url}/api/series/${id}`, { method: "DELETE" });
await browser.close();
assert.deepEqual(errors, []);
console.log("Todo bien");
