// La cámara y los códigos que lleva leídos. scan.js pone las cuentas y el HTML; aquí está lo que pasa en pantalla.
import * as adding from "./adding.js";
import * as cat from "./cat.js";
import { byISBN, scanPhoto, validISBN } from "./isbn.js";
import { $, api, html, toast } from "./lib.js";
import * as scan from "./scan.js";
import { route, state } from "./state.js";

export let scans = scan.saved();
let camera = null, opening = 0, onScans = () => {};
/** Qué hacer cuando cambia la lista de escaneados. */
export const whenScanned = (work) => { onScans = work; };

export function stopCamera() {
  opening++;
  camera?.stop();
  camera = null;
}
/** Lo que se dice bajo la cámara: un aviso suelto o la respuesta en grande. */
export function say(text, kind = "") {
  const box = $("scan-says");
  if (!box) return;
  box.className = kind;
  box.innerHTML = String(html`${text}`);
}
export function closeCamera() {
  stopCamera();
  $("eye").hidden = $("light").hidden = true;
  $("scan-open").hidden = false;
}
export async function openCamera() {
  stopCamera();
  const turn = opening, video = $("video");
  $("scan-open").hidden = true;
  say("Abriendo la cámara…");
  try {
    const opened = await scan.watch(video, onSight);
    if (turn !== opening || !video.isConnected) return opened.stop();
    camera = opened;
    $("eye").hidden = false;
    $("light").hidden = !camera.light;
    say("Apunta al código de la contraportada, el que empieza por 978 o 979.");
  } catch (error) {
    if (turn !== opening || !video.isConnected) return;
    closeCamera();
    $("scan-photo").hidden = false;
    say(`${error.message} Hazle una foto al código o escríbelo.`);
  }
}
/** Si ya le diste permiso, la cámara se abre sola; si no, espera a que la pidas. `free` dice si sigue sin haber nada escrito. */
export async function greet(free) {
  const turn = opening, allowed = await navigator.permissions?.query({ name: "camera" }).catch(() => null);
  if (allowed?.state === "granted" && turn === opening && route()[0] === "anadir" && free() && !document.hidden) openCamera();
}
export function countScans() {
  const n = scans.filter((r) => !r.owned).length;
  $("scan-save").hidden = !n;
  if ($("scan-save").dataset.n !== String(n)) $("scan-save").innerHTML = String(adding.both(n > 1, html`data-do="scan-ok"`));
  $("scan-save").dataset.n = n;
  if ($("rescan")) $("rescan").innerHTML = String(adding.rescan(n));
}
export function drawScans() {
  scan.keep(scans);
  if (!$("scans")) return;
  // Si estás escribiendo en una fila, que la respuesta de otra no te quite el sitio.
  const now = document.activeElement, spot = now.closest?.("#scans li") && now.name && { isbn: now.closest("li").dataset.isbn, name: now.name, at: now.selectionStart };
  $("scans").innerHTML = String(scan.rows(scans, state.series));
  countScans();
  onScans();
  if (spot) {
    const input = $("scans").querySelector(`[data-isbn="${spot.isbn}"] [name=${spot.name}]`);
    input?.focus({ preventScroll: true });
    input?.setSelectionRange(spot.at, spot.at);
  }
}
let lastCode = null, inSight = null, sightAt = 0;
function onSight(code) {
  const still = code === inSight && Date.now() - sightAt < 2500; // el mismo libro, que sigue delante
  inSight = code;
  sightAt = Date.now();
  if (!still) onCode(code);
}
export function onCode(code) {
  lastCode = code;
  if (!validISBN(code)) return say("Ese código no es el del libro. Busca el que empieza por 978 o 979.");
  const seen = scans.find((r) => r.isbn === code);
  if (seen) return tell(seen);
  navigator.vibrate?.(60);
  $("eye").classList.remove("hit");
  void $("eye").offsetWidth; // para que el destello se repita
  $("eye").classList.add("hit");
  say("Leído. Mirando cuál es…");
  cat.cheer();
  scans = [scan.fresh(code), ...scans];
  drawScans();
  lookUp(code);
}
function tell(row) {
  const { kind, body } = scan.heard(row, state.series);
  say(body, kind);
}
export async function lookUp(isbn) {
  const put = (change) => { scans = scans.map((r) => (r.isbn === isbn ? { ...r, ...change } : r)); drawScans(); };
  const mine = byISBN(isbn, state.series); // los tuyos se contestan sin red
  if (mine) put({ series_id: mine.series.id, title: mine.series.title, number: mine.number, owned: mine.series.summary.owned.includes(mine.number), step: "listo" });
  else {
    put({ step: "buscando" });
    try { put({ ...(await api("GET", `codigo/${isbn}`)), step: "listo" }); }
    catch { put({ step: "error" }); }
  }
  const now = scans.find((r) => r.isbn === isbn);
  if (now && lastCode === isbn) tell(now);
}
/** Al entrar en Añadir, un código que ya estaba delante vale como nuevo. */
export const forgetSight = () => { lastCode = inSight = null; };
export const watching = () => Boolean(camera);
export function clearScans() { scans = []; scan.keep(scans); }

/** Se ha corregido a mano una fila de lo escaneado. */
export function editScan(row, name, value) {
  scans = scans.map((r) => (r.isbn === row.dataset.isbn ? scan.edit({ ...r, step: "listo" }, name, value) : r));
  scan.keep(scans);
  const now = scans.find((r) => r.isbn === row.dataset.isbn);
  row.querySelector(".says").textContent = scan.says(now, state.series);
  row.classList.toggle("ask", !scan.whole(now));
  if (!now.cover) row.querySelector("img")?.remove();
}

/** Lo que se va a apuntar, o null si a alguno le falta algo: entonces te lleva a él y lo dice. */
export function readyScans() {
  const { items, bad } = scan.payload(scans);
  if (!bad) return items;
  const row = $("scans").querySelector(`[data-isbn="${bad}"]`), title = row.querySelector("[name=title]"), named = title.value.trim();
  row.scrollIntoView({ block: "center" });
  (named ? row.querySelector("[name=number]") : title).focus({ preventScroll: true });
  toast(title.disabled ? "Espera a que termine de buscar" : named ? "Falta el número de este tomo" : "Falta saber qué es este. Escríbelo o quítalo");
  return null;
}

export const actions = {
  "scan-camera": () => openCamera(),
  "scan-light": async (el) => {
    const on = el.getAttribute("aria-pressed") !== "true";
    try { await camera.light(on); el.setAttribute("aria-pressed", String(on)); } catch { toast("La luz no responde"); }
  },
  "scan-drop": (el) => {
    scans = scans.filter((r) => r.isbn !== el.dataset.isbn);
    drawScans();
    say("");
    $("scan-says").tabIndex = -1;
    $("scan-says").focus({ preventScroll: true });
  },
  "scan-retry": (el) => lookUp(el.dataset.isbn),
};

export const changes = {
  async "scan-photo"(input) {
    const file = input.files[0];
    input.value = "";
    if (!file) return;
    say("Leyendo el código…");
    const code = await scanPhoto(file).catch(() => null);
    if (!input.isConnected) return;
    if (!code) return say("No he leído el código. Acércate más, de frente y con luz.");
    onCode(code);
  },
};
