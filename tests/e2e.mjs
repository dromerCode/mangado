// Recorrido completo en un navegador de verdad, con el servidor y el OCR reales y datos en una carpeta temporal.
//   ./tests/e2e.sh            (deja las capturas en docs/capturas)
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)("playwright");
const [url, shelf, out] = process.argv.slice(2);
const browser = await chromium.launch();
const errors = [];
const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, colorScheme: "light", locale: "es-ES" });
const page = await phone.newPage();
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("dialog", (d) => d.accept());
const go = async (route, p = page) => { await p.goto(`${url}/#/${route}`); await p.waitForTimeout(450); };
const shot = (name, p = page) => p.screenshot({ path: `${out}/${name}.png` });
const text = (selector) => page.locator(selector).innerText();
const step = (name) => console.log("·", name);

step("estantería y pantallas, sin desbordar a lo ancho");
await page.goto(url);
await page.waitForSelector(".shelf");
await shot("01-estanteria");
for (const [route, name] of [["serie/2", "02-serie"], ["pendiente", "03-pendiente"], ["deseos", "04-deseos"], ["anadir", "05-anadir"], ["datos", "06-datos"], ["tienda", null]]) {
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await go(route);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, `${route} desborda a ${width}`);
    if (name && width === 390) await shot(name);
  }
}
await page.setViewportSize({ width: 390, height: 844 });

step("escritorio y noche");
const desk = await browser.newPage({ viewport: { width: 1280, height: 860 }, colorScheme: "dark", locale: "es-ES" });
desk.on("pageerror", (e) => errors.push(e.message));
await go("", desk);
await desk.waitForSelector(".shelf");
await shot("13-escritorio-noche", desk);
await go("serie/1", desk);
assert.equal(await desk.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
await desk.close();

step("modo tienda: dos toques y respuesta");
await go("tienda");
await page.locator(".pick", { hasText: "Chainsaw Man" }).tap();
await page.locator(".grid button", { hasText: /^13$/ }).tap();
assert.match(await text(".answer"), /Te falta/i);
await page.waitForTimeout(400);
await shot("07-tienda-falta");
await page.fill("#ask", "chainsaw 12");
assert.match(await text(".answer"), /Lo tienes/i);
await page.waitForTimeout(400);
await shot("08-tienda-tienes");
await page.fill("#ask", "chainsaw 17");
await page.getByText("Me lo llevo").tap();
await page.waitForSelector(".answer:not(.falta)");
await page.locator("#toast button").tap();
await page.waitForSelector(".answer.falta");
await page.fill("#ask", "no existe esto");
assert.match(await text(".answer"), /No la tienes/i);

step("sin red sigue respondiendo");
await page.evaluate(() => navigator.serviceWorker.ready);
await go("tienda");
await page.reload();
await page.waitForSelector("#ask");
await phone.setOffline(true);
await page.reload();
await page.fill("#ask", "akira 3");
assert.match(await text(".answer"), /Lo tienes/i);
await page.fill("#ask", "chainsaw 13");
await page.getByText("Me lo llevo").tap();
await page.waitForFunction(() => /No se ha guardado/.test(document.getElementById("toast").innerText));
await phone.setOffline(false);
errors.length = 0; // los fallos de red de este paso eran a propósito

step("quitar el ejemplo y alta a mano");
await go("datos");
await page.getByRole("button", { name: "Quitar el ejemplo" }).tap();
await go("");
await page.getByText("La estantería está vacía").waitFor();
await shot("09-vacia");
await go("anadir");
await page.fill("[name=title]", "Frieren");
await page.fill("[name=numbers]", "1, 3");
await page.fill("[name=published]", "5");
await page.fill("form [name=location]", "Salón");
await page.getByText("Guardar serie").tap();
await page.waitForFunction(() => /Te faltan 2, 4-5/.test(document.querySelector(".obi")?.innerText || ""));

step("tocar un hueco, ponerlo, precio y deseo");
await page.getByRole("button", { name: "Tomo 5, te falta" }).tap();
await page.getByRole("button", { name: "Ya lo tengo" }).tap();
await page.getByRole("button", { name: "Tomo 5, lo tienes" }).tap();
await page.fill("dialog [name=price]", "9,50");
await page.waitForTimeout(350);
await shot("10-tomo");
await page.getByRole("button", { name: "Guardar", exact: true }).tap();
await page.waitForFunction(() => /9,50/.test(document.querySelector(".facts").innerText));
await page.getByRole("button", { name: "Tomo 2, te falta" }).tap();
await page.getByRole("button", { name: "A deseos" }).tap();
await page.fill("dialog [name=target_price]", "7");
await page.fill("dialog [name=seen_price]", "6");
await page.getByRole("button", { name: "Guardar", exact: true }).tap();
await page.waitForFunction(() => !document.getElementById("sheet").open);
await go("deseos");
await page.getByText("a tiro").waitFor();

step("foto: propone, corrijo, confirmo");
await go("anadir");
await page.locator("[data-change=photo]").last().setInputFiles(shelf);
await page.waitForSelector("#props .prop", { timeout: 60000 });
await page.waitForTimeout(500);
await shot("11-foto");
await page.locator(".prop").first().scrollIntoViewIfNeeded();
await page.evaluate(() => scrollBy(0, 300));
await shot("12-foto-propuesta");
assert.equal((await page.request.get(`${url}/api/estado`).then((r) => r.json())).series.length, 1, "nada entra sin confirmar");
const titles = await page.locator(".prop [name=title]").evaluateAll((all) => all.map((i) => i.value));
assert.ok(titles.includes("Chainsaw Man") && titles.includes("Vinland Saga"), titles.join());
const saw = page.locator(".prop").nth(titles.indexOf("Chainsaw Man"));
await saw.locator("[name=numbers]").fill("1-3, 5-6"); // corrijo: también tengo el 6
await page.locator(".prop").nth(titles.indexOf("Vinland Saga")).locator("[type=checkbox]").uncheck();
const frieren = page.locator(".prop").nth(titles.indexOf("Frieren")).locator("[name=numbers]");
if (!(await frieren.inputValue())) await frieren.fill("4");
await page.locator("[data-do=photo-ok]").tap();
await page.waitForSelector(".shelf");
const after = await page.request.get(`${url}/api/estado`).then((r) => r.json());
const by = Object.fromEntries(after.series.map((s) => [s.title, s.summary.owned]));
assert.deepEqual(by["Chainsaw Man"], [1, 2, 3, 5, 6]);
assert.equal(by["Vinland Saga"], undefined);
assert.equal(after.photos.length, 0);

step("un título malicioso se pinta como texto");
await page.request.post(`${url}/api/series`, { data: { title: `<img src=x onerror=alert(1)>"'`, numbers: "1-2" } });
await go("datos"); await go("");
assert.equal(await page.locator("main img").count(), 0);

assert.deepEqual(errors, []);
await browser.close();
console.log("Todo bien");
