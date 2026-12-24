// Escanear con la cámara, con foto y a mano, corregir y guardar.   ./tests/escaner.sh
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)("playwright");
const [url, tmp, out] = process.argv.slice(2), FRIEREN = "9780306406157", AKIRA = "9788467940008", OTHER = "9788416604159";
// Hace falta el Chromium completo: el recortado (headless shell) no tiene cámara.
const browser = await chromium.launch({ ...(process.env.CHROMIUM_COMPLETO ? { executablePath: process.env.CHROMIUM_COMPLETO } : { channel: "chromium" }), headless: false,
  args: ["--headless=new", "--use-fake-device-for-media-stream", `--use-file-for-fake-video-capture=${tmp}/camara.y4m`] });
const errors = [], phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "es-ES" };
const step = (name) => console.log("·", name);
async function open(options) {
  const context = await browser.newContext({ ...phone, ...options }), page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) => d.accept());
  return page;
}
const state = (page) => page.request.get(`${url}/api/estado`).then((r) => r.json());
const says = (page, what) => page.waitForFunction((t) => document.getElementById("scan-says")?.textContent.includes(t), what);
const row = (page, isbn) => page.locator(`#scans li[data-isbn="${isbn}"]`);

try {
  const page = await open({ permissions: ["camera"] });
  step("con el permiso dado, la cámara se abre sola y contesta en grande");
  await page.goto(url);
  await page.getByRole("link", { name: "Añadir tomos" }).tap();
  await row(page, FRIEREN).waitFor();
  await page.waitForFunction((isbn) => document.querySelector(`[data-isbn="${isbn}"] [name=title]`)?.value === "Frieren", FRIEREN);
  assert.equal(await row(page, FRIEREN).locator("[name=number]").inputValue(), "3");
  await says(page, "No lo tienesFrieren 3");
  await page.waitForFunction(() => document.querySelector("#scans img")?.naturalWidth > 0);
  await page.waitForTimeout(900);
  assert.equal(await page.locator("#scans li").count(), 1, "el mismo código delante de la cámara no se repite");

  step("lo que quitas no vuelve solo aunque siga delante");
  await row(page, FRIEREN).getByRole("button", { name: "Quitar Frieren" }).tap();
  await page.waitForTimeout(1200);
  assert.equal(await page.locator("#scans li").count(), 0);

  step("cifras a mano, foto del código y uno que no conoce nadie");
  await page.fill("#q", FRIEREN);
  await says(page, "No lo tienesFrieren 3");
  assert.equal(await page.inputValue("#q"), "", "un código escrito es como uno escaneado");
  await page.setInputFiles("[data-change=scan-photo]", `${tmp}/foto.png`);
  await page.waitForFunction((isbn) => document.querySelector(`[data-isbn="${isbn}"] [name=title]`)?.value === "Akira", AKIRA);
  await page.fill("#q", "978-84-16604-15-0");
  await page.getByText("Escribe las 13 cifras").waitFor();
  await page.fill("#q", "978-84-16604-15-9");
  await row(page, OTHER).getByText("No lo conozco").waitFor();
  await page.waitForTimeout(600);
  await says(page, "No lo conozco"); // la cámara, que sigue viendo el de antes, no pisa el mensaje
  await page.evaluate(() => { document.getElementById("toast").classList.remove("on"); scrollTo(0, 0); });
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
  await page.screenshot({ path: `${out}/09-escanear.png` });
  await page.getByRole("button", { name: "Los tengo" }).tap();
  await page.getByText("Falta saber qué es este").waitFor();
  assert.equal((await state(page)).series.length, 0);

  step("la lista aguanta una recarga y salir de la página");
  await row(page, OTHER).locator("[name=title]").fill("Kill la Kill");
  await row(page, OTHER).locator("[name=number]").fill("1");
  await page.reload();
  await page.waitForSelector("#scans li");
  assert.equal(await row(page, OTHER).locator("[name=title]").inputValue(), "Kill la Kill");
  const watching = () => page.waitForFunction(() => document.getElementById("video")?.srcObject?.active);
  const track = () => page.evaluate(() => { window.track = document.getElementById("video").srcObject.getTracks()[0]; });
  await watching();
  await track();
  await page.locator('nav a[href="#/quiero"]').tap();
  await page.getByRole("heading", { name: "Quiero" }).waitFor();
  assert.equal(await page.evaluate(() => window.track.readyState), "ended", "la cámara se apaga al salir");
  await page.locator('nav a[href="#/anadir"]').tap();
  await watching();
  await track();
  await page.fill("#q", "nana");
  await page.waitForFunction(() => window.track.readyState === "ended", null, { timeout: 2000 }); // y al ponerte a escribir
  await page.fill("#q", "");
  await page.getByRole("button", { name: "Escanear códigos" }).tap();
  await watching();

  step("quitar uno, guardar y volver a escanear lo que ya tienes");
  await row(page, AKIRA).getByRole("button", { name: "Quitar Akira" }).tap();
  await page.getByRole("button", { name: "Los tengo" }).tap();
  await page.getByText("2 tomos nuevos en la estantería").waitFor();
  assert.deepEqual((await state(page)).series.map((s) => [s.title, s.summary.owned]).sort(), [["Frieren", [3]], ["Kill la Kill", [1]]]);
  await page.goto(`${url}/#/anadir`);
  await says(page, "Lo tienesFrieren 3");
  assert.equal(await page.locator("#scan-save").isVisible(), false);

  step("en la tienda: lo escaneado también puede ir a Quiero");
  await page.setInputFiles("[data-change=scan-photo]", `${tmp}/foto.png`);
  await says(page, "No lo tienesAkira");
  await page.getByRole("button", { name: "Lo quiero" }).tap();
  await page.getByText("en Quiero").waitFor();
  const akira = (await state(page)).series.find((s) => s.title === "Akira");
  assert.deepEqual([akira.summary.owned, akira.summary.wanted.length], [[], 1]);

  step("sin permiso de cámara no la pide sola y se puede seguir");
  const shy = await open({ permissions: [] });
  await shy.goto(`${url}/#/anadir`);
  await shy.waitForTimeout(500);
  assert.equal(await shy.locator("#scan-says").textContent(), "");
  await shy.getByRole("button", { name: "Escanear códigos" }).tap();
  await says(shy, "Hazle una foto al código");
  assert.equal(await shy.locator("#eye").isVisible(), false);
  assert.equal(await shy.getByText("Foto del código").isVisible(), true);

  assert.deepEqual(errors, []);
  console.log("Todo bien");
} finally { await browser.close(); }
