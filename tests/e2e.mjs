// Recorrido completo en un navegador de verdad, con el servidor real y datos en una carpeta temporal.
//   ./tests/e2e.sh            (deja las capturas en tests/capturas)
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)("playwright");
const [url, out, barcode] = process.argv.slice(2);
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
const errors = [];
const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: "light", locale: "es-ES" });
const page = await phone.newPage();
page.setDefaultTimeout(8000);
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("dialog", (d) => d.accept());
const go = async (route, p = page) => { await p.goto(`${url}/#/${route}`); await p.waitForTimeout(450); };
const shot = (name, p = page) => p.screenshot({ path: `${out}/${name}.png` });
const text = (selector) => page.locator(selector).innerText();
const step = (name) => console.log("·", name);

const state = () => page.request.get(`${url}/api/estado`).then((r) => r.json());
const find = async (title) => (await state()).series.find((s) => s.title === title);
// Se espera a que el servidor tenga las portadas (son de mentira y no salen a la red)
const settled = async () => { while ((await state()).covers_busy) await page.waitForTimeout(100); };

step("las cuatro pantallas y la serie, sin desbordar a lo ancho");
const sid = (await find("Chainsaw Man")).id;
const coded = await page.request.post(`${url}/api/apuntar`, { data: { items: [{ series_id: sid, numbers: "12", isbn: "9780306406157" }] } });
assert.equal(coded.status(), 201);
await settled();
await page.goto(url);
await page.waitForSelector(".pile");
await page.waitForTimeout(1200);
assert.equal(await page.locator(".lying").count(), 9, "Slam Dunk solo se quiere: no está en Tengo");
assert.equal(await page.locator("nav a").count(), 3);
await shot("01-tengo");
for (const [route, name] of [["quiero", "02-quiero"], ["anadir", "03-anadir"], [`serie/${sid}/13`, "04-serie"], ["ajustes", "05-ajustes"]]) {
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await go(route);
    if (route.startsWith("serie")) { await page.waitForSelector(".stage.on"); await page.waitForTimeout(900); }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, `${route} desborda a ${width}`);
    if (width === 390) await shot(name);
  }
}
await page.setViewportSize({ width: 390, height: 844 });
for (const [old, now] of [["tienda", "anadir"], ["escanear", "anadir"], ["deseos", "quiero"], ["pendiente", "quiero"], ["datos", "ajustes"]]) {
  await go(old);
  assert.equal(new URL(page.url()).hash, `#/${now}`, "los enlaces de antes siguen llevando a algún sitio");
}

step("escritorio y noche");
const desk = await browser.newPage({ viewport: { width: 1280, height: 860 }, colorScheme: "dark", locale: "es-ES" });
desk.setDefaultTimeout(8000);
desk.on("pageerror", (e) => errors.push(e.message));
await go("", desk);
await desk.waitForSelector(".stage.on");
await desk.waitForTimeout(1200);
await shot("08-escritorio-noche", desk);
const current = () => desk.locator('.stage .book[tabindex="0"]');
const label = () => current().getAttribute("aria-label");
step("una sola carga: ni al abrir ni al cambiar de tamaño se rehace la estantería");
const calm = await browser.newPage({ viewport: { width: 1280, height: 860 }, locale: "es-ES" });
calm.on("pageerror", (e) => errors.push(e.message));
await calm.route("**/api/portadas/*", async (r) => { await new Promise((ok) => setTimeout(ok, 120)); await r.continue(); });
await calm.addInitScript(() => {
  window.seen = { worlds: 0, books: 0, early: 0, runs: new Set() };
  new MutationObserver((all) => all.forEach((m) => m.addedNodes.forEach((n) => { if (n.className === "world") seen.worlds++; if (n.classList?.contains("book")) seen.books++; }))).observe(document, { childList: true, subtree: true });
  document.addEventListener("animationstart", (e) => { if (e.animationName === "arrive") { seen.runs.add(e.timeStamp); if (!document.querySelector(".stage.on")) seen.early++; } }, true);
});
await calm.goto(url);
await calm.waitForSelector(".stage.on");
await calm.waitForTimeout(1500);
const before = await calm.evaluate(() => ({ ...seen, runs: seen.runs.size }));
assert.equal(before.worlds, 1);
assert.equal(before.books, 9);
assert.equal(before.early, 0);
await calm.setViewportSize({ width: 1000, height: 700 });
await calm.waitForTimeout(500);
assert.deepEqual(await calm.evaluate(() => ({ ...seen, runs: seen.runs.size })), before);
await calm.close();

step("teclado, foco y nombres accesibles en modo noche");
await desk.keyboard.press("Tab");
assert.equal(await desk.evaluate(() => document.activeElement.className), "skip");
await desk.keyboard.press("Enter");
assert.equal(await desk.evaluate(() => document.activeElement.id), "view");
await current().focus();
await desk.keyboard.press("Home");
assert.match(await label(), /^Akira, tienes 1-6/);
await desk.keyboard.press("ArrowRight");
assert.match(await label(), /^Chainsaw Man, tienes 1-12, 14-16, quieres 17/);
await desk.waitForFunction(() => /チェンソーマン[^]*quieres 17/.test(document.querySelector("#caption").innerText));
assert.equal(await desk.evaluate(() => document.activeElement.getAttribute("tabindex")), "0");
await desk.keyboard.press("End");
assert.match(await label(), /^Yotsuba/);
await desk.keyboard.press("Home");
await desk.keyboard.press("ArrowRight");
await desk.waitForTimeout(700);
await desk.keyboard.press("Enter");
await desk.waitForSelector("h1:focus");
await desk.waitForSelector(".stage.on .book");
assert.match(await label(), /^Tomo 1, lo tienes, Chainsaw Man/);
assert.equal(await desk.locator("#caption h1").innerText(), "Chainsaw Man 1");
await current().focus();
await desk.keyboard.press("Space");
await desk.getByRole("dialog", { name: "Chainsaw Man 1" }).waitFor();
await desk.keyboard.press("Escape");
assert.ok(await current().evaluate(el => el === document.activeElement));

step("ratón: pinchar un lomo lo trae, pinchar el del centro lo abre, y se arrastra");
// Playwright calcula mal el punto con perspectiva: se le da la posición que dice el navegador
const at = (n) => desk.evaluate((n) => {
  const box = document.querySelector(`.book[data-key$="-${n}"] .side`).getBoundingClientRect();
  return [box.x + box.width / 2, box.y + box.height / 2];
}, n);
await desk.waitForTimeout(1200); // que acaben la entrada de los libros y la salida de la hoja
await desk.mouse.click(...await at(4));
await desk.waitForTimeout(700);
assert.match(await label(), /^Tomo 4,/);
const box = await desk.locator(".stage").boundingBox(), mid = [box.x + box.width / 2, box.y + box.height / 2];
await desk.mouse.move(...mid);
await desk.mouse.down();
await desk.mouse.move(mid[0] - 190, mid[1], { steps: 8 });
await desk.mouse.up();
await desk.waitForTimeout(900);
assert.match(await label(), /^Tomo 6,/);
assert.equal(await desk.locator("dialog[open]").count(), 0, "arrastrar no abre el tomo");
assert.equal(await desk.locator(".stage").evaluate(el => { el.scrollLeft = 200; return el.scrollLeft; }), 0, "nada puede descentrar los libros");
await desk.mouse.wheel(0, 60);
await desk.waitForTimeout(700);
assert.match(await label(), /^Tomo 7,/);
await desk.mouse.click(...mid);
await desk.getByRole("dialog", { name: "Chainsaw Man 7" }).waitFor();


step("cambiar algo deja el tomo donde estaba y no repite la entrada");
await desk.evaluate(() => { window.again = 0; document.querySelector(".stage").mark = 1; document.addEventListener("animationstart", (e) => { if (e.animationName === "arrive") again++; }, true); });
await desk.getByRole("dialog").getByRole("button", { name: "Lo quiero" }).click();
await desk.waitForFunction(() => /Lo quieres/.test(document.querySelector("#caption")?.innerText));
assert.match(await label(), /^Tomo 7, lo quieres, Chainsaw Man/);
await desk.getByRole("button", { name: "Ya lo tengo" }).click();
await desk.waitForFunction(() => /Lo tienes/.test(document.querySelector("#caption")?.innerText));
assert.match(await label(), /^Tomo 7, lo tienes/);
assert.deepEqual(await desk.evaluate(() => [again, document.querySelector(".stage").mark]), [0, 1]);
await go("", desk);
await desk.waitForSelector(".stage.on");
assert.match(await label(), /^Chainsaw Man/, "al volver se cae en la serie que mirabas");

step("portada propia, elegir portadas y una que llega mientras miras");
await go(`serie/${sid}/7`, desk);
await desk.waitForSelector(".stage.on");
await desk.waitForTimeout(1200);
await desk.evaluate(() => { again = 0; });
const front = () => current().locator(".front").evaluate(el => el.style.backgroundImage);
const original = await front();
await desk.getByRole("button", { name: "Cambiar", exact: true }).click();
await desk.locator("dialog [data-change=cover]").setInputFiles(barcode);
await desk.waitForFunction(old => document.querySelector('.book[tabindex="0"] .front').style.backgroundImage !== old, original);
assert.match(await label(), /^Tomo 7/);
await desk.getByRole("button", { name: "Cambiar", exact: true }).click();
await desk.getByRole("button", { name: "Quitar mi foto" }).click();
await desk.waitForFunction(old => document.querySelector('.book[tabindex="0"] .front').style.backgroundImage === old, original);
await desk.getByRole("button", { name: "Editar" }).click();
await desk.getByRole("button", { name: "Elegir portadas" }).click();
await desk.locator(".options button", { hasText: "Sin portadas" }).click();
await desk.waitForFunction(() => document.querySelector('.book[tabindex="0"] .front').classList.contains("drawn"));
await desk.getByRole("button", { name: "Editar" }).click();
await desk.getByRole("button", { name: "Elegir portadas" }).click();
await desk.locator(".options button", { hasText: "Tatsuki Fujimoto" }).click();
await desk.waitForFunction(() => !document.querySelector("dialog[open]"));
await current().focus();
await desk.waitForFunction(old => document.querySelector('.book[tabindex="0"] .front').style.backgroundImage === old, original, { timeout: 9000 });
assert.match(await label(), /^Tomo 7/, "la portada llega sin mover el carrusel");
assert.ok(await current().evaluate(el => el === document.activeElement), "ni quitar el foco");
await desk.getByRole("button", { name: "Cambiar", exact: true }).focus();
await desk.keyboard.press("ArrowRight");
await desk.waitForFunction(() => /Man 8$/.test(document.querySelector("#caption h1").innerText));
assert.equal(await desk.evaluate(() => document.activeElement.dataset.do), "volume");
await desk.keyboard.press("ArrowLeft");
await desk.waitForFunction(() => /Man 7$/.test(document.querySelector("#caption h1").innerText));
assert.deepEqual(await desk.evaluate(() => [again, scrollY]), [0, 0]);

await desk.close();

step("¿lo tengo? escribiendo: contesta, apunta y se deshace");
await go("anadir");
await page.fill("#q", "chainsaw 12");
assert.match(await text("#verdict"), /Lo tienes/);
await page.fill("#q", "chainsaw 17");
assert.match(await text("#verdict"), /No lo tienes[^]*Está en Quiero/);
assert.equal(await page.locator("#scanner").isVisible(), false);
await page.waitForTimeout(300);
await shot("06-no-lo-tienes");
await page.locator("#verdict").getByRole("button", { name: "Lo tengo" }).tap();
await page.waitForFunction(() => /^Lo tienes/.test(document.querySelector("#verdict").innerText.trim()));
assert.equal(await page.inputValue("#q"), "chainsaw 17", "lo escrito sigue ahí");
await page.locator("#toast button").tap();
await page.waitForFunction(() => /No lo tienes/.test(document.querySelector("#verdict").innerText));
assert.deepEqual((await find("Chainsaw Man")).summary.wanted, [17]);
await page.fill("#q", "a");
await page.fill("#q", "an");
assert.ok(await page.locator(".pick").count() >= 2, "si hay varias, pregunta cuál");
await page.locator(".pick", { hasText: "Nana" }).tap();
assert.match(await text("#verdict"), /Tienes 21 tomos/);
await page.fill("#q", "");
assert.equal(await page.locator("#scanner").isVisible(), true);

step("una serie nueva, con su portada y varios tomos");
await page.request.delete(`${url}/api/series/${(await find("Frieren")).id}`);
await page.reload();
await page.fill("#q", "frier 3");
await page.locator(".find", { hasText: "Frieren" }).waitFor();
await page.waitForFunction(() => document.querySelector(".find img")?.naturalWidth > 0);
assert.match(await text("#verdict"), /No lo tienes/);
await page.locator(".find", { hasText: "Frieren" }).tap();
assert.equal(await page.inputValue("[name=title]"), "Frieren");
assert.equal(await page.inputValue("[name=numbers]"), "3");
await page.getByText("No es esta").tap();
assert.equal(await page.inputValue("#q"), "frier 3");
await page.locator(".find", { hasText: "Frieren" }).tap();
await page.locator("[data-do=vol][data-n='3']").tap();
await page.locator("[data-do=vol][data-n='12']").tap();
assert.equal(await page.inputValue("[name=numbers]"), "1-12");
await page.locator("[data-do=vol][data-n='9']").tap();
assert.equal(await page.inputValue("[name=numbers]"), "1-8, 10-12");
await page.waitForTimeout(300);
await shot("07-serie-nueva");
await page.getByRole("button", { name: "Más", exact: true }).tap();
assert.equal(await page.locator("[data-do=vol]").count(), 48);
await page.getByRole("button", { name: "Los tengo" }).tap();
await page.waitForFunction(() => /Te falta el 9/.test(document.querySelector(".obi")?.innerText || ""));
const frieren = await find("Frieren");
assert.deepEqual(frieren.summary, { owned: [1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12], wanted: [], missing: [9] });

step("a mano, sin portada y a Quiero");
await go("anadir");
await page.fill("#q", "zzz 2");
await page.getByText(/No encuentro su portada/).waitFor();
await page.getByText("Apuntar «zzz» sin portada").tap();
assert.equal(await page.inputValue("[name=title]"), "zzz");
await page.getByRole("button", { name: "Los quiero" }).tap();
await page.getByRole("heading", { name: "Quiero" }).waitFor();
await page.getByRole("button", { name: "zzz, tomo 2" }).waitFor();

step("Quiero: ya lo tengo, y solo lleva lo que marcas");
await page.getByRole("button", { name: "zzz, tomo 2" }).tap();
await page.getByRole("dialog", { name: "zzz 2" }).getByRole("button", { name: "Lo tengo" }).tap();
await page.waitForFunction(() => !/zzz/.test(document.querySelector("#view").innerText)); // le falta el 1, pero no se quiere solo
assert.deepEqual((await find("zzz")).summary, { owned: [2], wanted: [], missing: [1] });
await go(`serie/${(await find("zzz")).id}`);
await page.locator("#missing").getByRole("button", { name: "Lo quiero" }).tap();
await page.waitForFunction(() => /^Quieres 1\b/.test(document.querySelector("#missing").innerText.trim()));
await go("quiero");
await page.getByRole("button", { name: "zzz, tomo 1" }).tap();
await page.getByRole("dialog").getByRole("button", { name: "Quitar", exact: true }).tap();
await page.waitForFunction(() => !/zzz/.test(document.querySelector("#view").innerText));
assert.deepEqual((await find("zzz")).summary.missing, [1]);

step("en la serie: varios de golpe, cambiar el nombre, borrar y deshacer");
await go(`serie/${(await find("zzz")).id}`);
await page.fill(".more [name=numbers]", "4-6");
await page.locator(".more").getByRole("button", { name: "Los quiero" }).tap();
await page.waitForFunction(() => /Quieres 4-6/.test(document.querySelector(".obi").innerText));
await page.getByRole("button", { name: "Editar" }).tap();
await page.locator("dialog [name=title]").fill("Zeta");
await page.getByRole("button", { name: "Guardar" }).tap();
await page.waitForFunction(() => /Zeta/.test(document.querySelector("#caption h1").innerText));
await page.getByRole("button", { name: "Editar" }).tap();
await page.getByRole("button", { name: "Borrar serie" }).tap();
await page.waitForSelector(".pile");
assert.equal(await find("Zeta"), undefined);
await page.locator("#toast button").tap();
await page.getByRole("link", { name: /^Zeta/ }).waitFor();

step("los que faltan después, cuántos hay y buscar portadas con otras palabras");
await go(`serie/${(await find("Slam Dunk")).id}`);
await page.fill(".more [name=numbers]", "1");
await page.locator(".more").getByRole("button", { name: "Los tengo" }).tap();
await page.waitForFunction(() => /Te faltan 2-20[^]*En Japón van 20/.test(document.querySelector("#missing").innerText));
await page.getByRole("button", { name: "Aquí hay otros" }).tap();
await page.getByLabel(/Cuántos tomos hay/).fill("5");
await page.getByRole("button", { name: "Guardar" }).tap();
await page.waitForFunction(() => /^Te faltan 2-5\s+Los quiero todos$/.test(document.querySelector("#missing").innerText.trim()));
await go(`serie/${(await find("Mushishi")).id}`);
await page.getByRole("button", { name: "Elegirlas" }).tap();
await page.getByText(/No sale nada/).waitFor();
await page.getByLabel("Buscar por otro nombre").fill("nana");
await page.getByRole("button", { name: "Buscar", exact: true }).tap();
await page.locator("[data-do=cover-pick]", { hasText: "Nana" }).tap();
await page.waitForFunction(() => !/No encuentro/.test(document.querySelector("#missing").innerText));

step("instalación simulada, manifest de Chromium e interfaz precargada");
const cdp = await phone.newCDPSession(page);
const manifest = await cdp.send("Page.getAppManifest");
assert.equal(manifest.errors.filter(e => e.critical).length, 0);
const pwa = JSON.parse(manifest.data);
assert.equal(pwa.name, "MangaDõ");
assert.equal(pwa.display, "standalone");
await page.evaluate(() => navigator.serviceWorker.ready);
await page.waitForFunction(() => navigator.serviceWorker.controller);
assert.deepEqual((await cdp.send("Page.getInstallabilityErrors")).installabilityErrors, []);
await page.evaluate(() => {
  const event = new Event("beforeinstallprompt", { cancelable: true });
  event.prompt = async () => { window.prompted = true; dispatchEvent(new Event("appinstalled")); };
  dispatchEvent(event);
});
await page.locator("#install").tap();
assert.equal(await page.evaluate(() => window.prompted), true);
assert.equal(await page.locator("#install").isVisible(), false);

step("sin red sigue respondiendo, y no deja apuntar a medias");
await go("anadir");
await page.reload();
await page.waitForSelector("#q");
await phone.setOffline(true);
const cold = await phone.newPage();
await cold.goto(new URL(pwa.start_url, url).href);
await cold.waitForSelector("#offline");
await cold.waitForSelector(".lying img");
assert.ok(await cold.locator(".lying img").first().evaluate(async (img) => { await img.decode(); return img.naturalWidth > 0; }), "las portadas vistas siguen sin red");
await cold.locator('nav a[href="#/quiero"]').tap();
await cold.getByRole("button", { name: "Chainsaw Man, tomo 17" }).waitFor();
await cold.close();
await page.reload();
await page.waitForSelector("#offline");
await page.locator("[data-change=scan-photo]").setInputFiles(barcode);
await page.waitForFunction(() => /Lo tienes[^]*Chainsaw Man 12/.test(document.querySelector("#scan-says").innerText), null, { timeout: 5000 });
await page.fill("#q", "akira 3");
assert.match(await text("#verdict"), /Lo tienes/);
await page.fill("#q", "chainsaw 13");
await page.locator("#verdict").getByRole("button", { name: "Lo tengo" }).tap();
await page.waitForFunction(() => /No se ha guardado/.test(document.getElementById("toast").innerText));
assert.match(await text("#verdict"), /No lo tienes/);

step("al volver la red se puede apuntar");
await phone.setOffline(false);
await page.waitForSelector("#offline", { state: "hidden" });
assert.deepEqual((await find("Chainsaw Man")).summary.missing, [13]);
await page.locator("#verdict").getByRole("button", { name: "Lo tengo" }).tap();
await page.waitForFunction(() => /^Lo tienes/.test(document.querySelector("#verdict").innerText.trim()));
assert.deepEqual((await find("Chainsaw Man")).summary.missing, []);

step("un título malicioso se pinta como texto");
await page.request.post(`${url}/api/apuntar`, { data: { items: [{ title: `<img src=x onerror=alert(1)>"'`, numbers: "1-2" }] } });
await page.goto(url); await page.reload();
assert.equal(await page.locator("main img[src=x]").count(), 0);
await page.getByRole("link", { name: /onerror/ }).tap();
await page.waitForSelector(".stage.on");
assert.equal(await page.locator("main img[src=x]").count(), 0);
assert.match(await text("#caption h1"), /<img src=x/);

step("deslizar con el dedo pasa los tomos");
await page.waitForTimeout(1200);
const zone = await page.locator(".stage").boundingBox(), touch = await phone.newCDPSession(page), y = zone.y + zone.height / 2;
const finger = (type, x) => touch.send("Input.dispatchTouchEvent", { type, touchPoints: x == null ? [] : [{ x, y }] });
await finger("touchStart", 250);
for (const x of [240, 225, 210, 195, 185]) await finger("touchMove", x);
await finger("touchEnd");
await page.waitForFunction(() => / 2$/.test(document.querySelector("#caption h1").innerText));
assert.equal(await page.locator("dialog[open]").count(), 0);

step("guardar la lista, vaciar y recuperarla del archivo");
const saved = await page.request.get(`${url}/api/exportar`).then((r) => r.body());
for (const s of (await state()).series) await page.request.delete(`${url}/api/series/${s.id}`);
await go("ajustes");
await page.reload();
await page.locator("[data-change=restore]").setInputFiles({ name: "mangado.json", mimeType: "application/json", buffer: saved });
await page.getByText(/^Recuperados \d+ tomos/).waitFor();
assert.ok((await state()).series.length >= 10);
await page.selectOption("[data-change=theme]", "noche");
assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), "noche");

assert.deepEqual(errors, []);
await browser.close();
console.log("Todo bien");
