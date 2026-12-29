// La estantería no se enseña a medias: ni una portada ni una letra entran delante de ti.
//   node tests/carga.mjs URL        (lo lanza e2e.sh, con la colección de muestra)
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)("playwright");
const [url] = process.argv.slice(2);
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
const PHONE = { viewport: { width: 390, height: 640 }, isMobile: true, hasTouch: true }, DESK = { viewport: { width: 1280, height: 860 } };

const errors = [];
/** Abre la app con las portadas y las letras retenidas hasta que se suelten. */
async function open(options, route = "") {
  const context = await browser.newContext({ ...options, locale: "es-ES", serviceWorkers: "block" });
  const page = await context.newPage(), held = [];
  page.setDefaultTimeout(8000);
  page.on("pageerror", (e) => errors.push(e.message));
  let free = false;
  await context.route(/\/api\/portadas\/|\/fonts\//, (r) => (free ? r.continue() : void held.push(r)));
  await page.goto(`${url}/#/${route}`, { waitUntil: "commit" });
  await page.waitForFunction(() => document.querySelector("#caption, .pile")?.innerText.trim() || document.querySelector(".lying"));
  return { context, page, held, release: async (how = "continue") => { free = true; await Promise.all(held.splice(0).map((r) => r[how]())); } };
}
const books = (page) => page.locator(".lying, .stage.on .book").first();
/** Lo que se ve de verdad, no lo que hay en la página. */
const seen = (page) => page.evaluate(() => {
  const real = (el) => el && el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  return { books: [...document.querySelectorAll(".lying, .book")].some(real), caption: Boolean(real(document.querySelector("#caption"))), says: Boolean(real(document.querySelector("#placing"))) };
});

for (const [name, options, route] of [["móvil", PHONE, ""], ["escritorio", DESK, ""], ["una serie", DESK, "serie/2"]]) {
  const { context, page, held, release } = await open(options, route);
  await page.waitForTimeout(2000);
  assert.ok(held.length > 3, `${name}: hay portadas en camino (${held.length})`);
  assert.deepEqual(await seen(page), { books: false, caption: false, says: true }, `${name}: con portadas en camino no se ve nada a medias`);
  const last = held.find((r) => r.request().url().includes("portadas")); // la primera es seguro de las que se ven
  held.splice(held.indexOf(last), 1);
  await release();
  await page.waitForTimeout(500);
  assert.equal((await seen(page)).books, false, `${name}: con que falte una, tampoco`);
  await last.continue();
  await books(page).waitFor();
  assert.equal(await page.evaluate(() => [...document.querySelectorAll(".lying img")].filter((i) => i.getBoundingClientRect().top < innerHeight && !i.naturalWidth).length), 0, `${name}: lo que se ve está entero`);
  await page.waitForTimeout(400);
  assert.equal((await seen(page)).says, false, `${name}: y se quita el aviso`);

  await page.evaluate(() => { location.hash = "#/quiero"; });
  await page.waitForSelector("body[data-page=quiero]");
  assert.equal((await seen(page)).says, false, `${name}: en las demás pantallas no hay nada que esperar`);
  await page.goBack();
  await books(page).waitFor({ timeout: 700 });
  await page.evaluate((hash) => { location.hash = hash; }, route ? `#/${route}/3` : "#/inexistente"); // vuelve a pintar lo que ya está
  await page.waitForTimeout(400);
  assert.ok((await seen(page)).books, `${name}: y al refrescar no se esconde`);
  await context.close();
  console.log("·", name);
}

// Mientras entran, los libros ya son libros: si algo les quita el 3D, el lomo se queda en nada y al acabar saltan de golpe.
for (const [name, options, route] of [["escritorio", DESK, ""], ["una serie", DESK, "serie/2"], ["una serie en el móvil", PHONE, "serie/2"]]) {
  const { context, page, release } = await open(options, route);
  await page.evaluate(() => {
    window.sides = [];
    const look = () => {
      const book = [...document.querySelectorAll(".stage.on .book:not(.falta)")].find((b) => Math.abs(parseFloat(b.style.getPropertyValue("--turn"))) > 30);
      if (book) window.sides.push(Math.round(book.querySelector(".side").getBoundingClientRect().width));
      requestAnimationFrame(look);
    };
    look();
  });
  await release();
  await books(page).waitFor();
  await page.waitForTimeout(1600);
  const sides = await page.evaluate(() => window.sides), end = sides.at(-1);
  assert.ok(sides.length > 20 && end > 10, `${name}: hay un lomo que mirar (${end} px)`);
  assert.ok(Math.min(...sides) > end * .8, `${name}: el lomo se ve entero desde el principio (${Math.min(...sides)} de ${end} px)`);
  await context.close();
  console.log(`· ${name}: los libros entran con su forma`);
}

for (const [name, options] of [["móvil", PHONE], ["escritorio", DESK]]) {
  const { context, page, release } = await open(options);
  await release("abort");
  await books(page).waitFor({ timeout: 1500 });
  await context.close();
  console.log(`· ${name}: sin portadas también se enseña`);
}
await browser.close();
assert.deepEqual(errors, []);
console.log("Todo bien");
