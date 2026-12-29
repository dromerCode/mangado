// Lo que se enseña en el README: cuatro pantallas del móvil y un paseo por la estantería del PC.   ./tests/capturas.sh
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";

const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)("playwright");
const [url, out, frames] = process.argv.slice(2);
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
const open = async (options) => {
  const page = await (await browser.newContext({ locale: "es-ES", colorScheme: "light", serviceWorkers: "block", ...options })).newPage();
  page.setDefaultTimeout(10000);
  return page;
};
const ready = async (page, wait = 1500) => { await page.waitForFunction(() => document.body.dataset.page && !document.body.classList.contains("placing")); await page.waitForTimeout(wait); };
const { series } = await (await fetch(`${url}/api/estado`)).json(), id = (title) => series.find((s) => s.title === title).id;

const phone = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const shot = (name, page = phone) => page.screenshot({ path: `${out}/${name}.jpg`, type: "jpeg", quality: 88 });
await phone.goto(url);
await ready(phone);
await shot("tengo");
await phone.goto(`${url}/#/anadir`);
await phone.locator("#q").fill("frieren 7");
await ready(phone, 900);
await phone.evaluate(() => document.activeElement.blur());
await shot("lo-tengo");
await phone.goto(`${url}/#/serie/${id("Witch Hat Atelier")}/5`);
await ready(phone);
await shot("serie");
await phone.goto(`${url}/#/quiero`);
await ready(phone);
await shot("quiero");

// El paseo: entra la estantería, se recorre, se abre una serie, se pide el tomo que falta y se vuelve.
const desk = await open({ viewport: { width: 1200, height: 720 } });
await desk.goto(url);
await ready(desk);
const cdp = await desk.context().newCDPSession(desk), list = [];
cdp.on("Page.screencastFrame", ({ data, metadata, sessionId }) => { list.push([metadata.timestamp, data]); cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {}); });
const press = async (key, times, wait) => { for (let i = 0; i < times; i++) { await desk.keyboard.press(key); await desk.waitForTimeout(wait); } };
await cdp.send("Page.startScreencast", { format: "png", everyNthFrame: 2 });
await desk.waitForTimeout(500);
await press("ArrowRight", 4, 520);
await press("ArrowLeft", 2, 420);
await desk.waitForTimeout(300);
await desk.locator("#caption").getByText("Abrir serie").click();
await ready(desk, 900);
await press("ArrowRight", 6, 260);
await desk.waitForTimeout(500);
await desk.locator("#caption").getByRole("button", { name: "Lo quiero" }).click();
await desk.waitForTimeout(1400);
await desk.locator("header").getByText("Tengo").click();
await ready(desk, 1000);
await cdp.send("Page.stopScreencast");
list.forEach(([, data], i) => writeFileSync(`${frames}/${i}.png`, Buffer.from(data, "base64")));
writeFileSync(`${frames}/lista.txt`, list.map(([at], i) => `file '${i}.png'\nduration ${Math.max(.001, (list[i + 1]?.[0] ?? at + .4) - at).toFixed(4)}`).join("\n"));
console.log(`${list.length} cuadros, ${(list.at(-1)[0] - list[0][0]).toFixed(1)} s`);
await browser.close();
