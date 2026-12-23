// Escanear códigos de barras uno tras otro. La imagen se lee en el móvil: al servidor solo va el ISBN.
import { html, raw } from "./lib.js";
import { ICONS } from "./parts.js";
import { scanPixels, validISBN } from "./isbn.js";
import { plain } from "./search.js";

const EVERY = 130; // ms entre lecturas
const KEEP = "mangado.escaneo";

// --- la lista ---
export const fresh = (isbn) => ({ isbn, title: "", number: null, series_id: null, owned: false, author: "", publisher: "", cover: null, step: "buscando" });
const whole = (r) => r.step !== "buscando" && r.title.trim() !== "" && Number.isInteger(r.number);

/** Lo que se cambia a mano. Con otro título ya no son aquella serie ni aquella portada. */
export function edit(row, name, value) {
  if (name === "number") return { ...row, number: /^\d{1,3}$/.test(value.trim()) ? Number(value) : null };
  return plain(value) === plain(row.title) ? { ...row, title: value } : { ...row, title: value, series_id: null, cover: null, author: "" };
}

export function payload(list) {
  const wanted = list.filter((r) => !r.owned);
  return {
    bad: wanted.find((r) => !whole(r))?.isbn ?? null,
    items: wanted.filter(whole).map((r) => ({ isbn: r.isbn, title: r.title.trim(), numbers: String(r.number), author: r.author, publisher: r.publisher,
      ...(r.series_id && { series_id: r.series_id }), ...(r.cover && { cover: { id: r.cover.id, original: r.cover.original.slice(0, 300), lang: r.cover.lang } }) })),
  };
}

const says = (r) => r.step === "buscando" ? "Buscando…" : r.step === "error" ? "Sin respuesta. Escríbelo o reintenta." : !r.title.trim() ? "No lo conozco. Dime qué es y me lo quedo."
  : r.number == null ? "¿Qué tomo es?" : r.series_id ? "De una serie que ya tienes" : [r.publisher, r.author].filter(Boolean).join(" · ");

/** Lo que se dice bajo la cámara, para no tener que mirar la lista en cada tomo. */
export const heard = (r) => r.step === "error" ? "Los catálogos no contestan. Escríbelo abajo o reintenta." : !r.title ? "No conozco ese código. Escribe abajo qué es."
  : r.number == null ? `${r.title}, pero no sé qué tomo es. Escríbelo abajo.` : `${r.title} ${r.number}${r.owned ? " ya lo tienes" : ""}. Pasa el siguiente.`;

function art(r, series) {
  const own = series.find((s) => s.id === r.series_id)?.covers?.[r.number];
  return own ? `/api/portadas/${own.id}` : r.cover?.file ? `/api/buscar/${r.cover.id}/${r.cover.file}` : null;
}

export const rows = (list, series = []) => html`${list.map((r) => html`<li class="scan${whole(r) || r.owned || r.step === "buscando" ? "" : " ask"}" data-isbn="${r.isbn}">
  <span class="cover">${art(r, series) && html`<img src="${art(r, series)}" alt="">`}</span>
  <div>${r.owned ? html`<strong>${r.title} ${r.number}</strong><small>Ya lo tienes</small>` : html`<div class="what">
      <input name="title" aria-label="Serie" list="titles" maxlength="200" autocomplete="off" placeholder="Serie" value="${r.title}" ${raw(r.step === "buscando" ? "disabled" : "")}>
      <input name="number" aria-label="Tomo" inputmode="numeric" maxlength="3" autocomplete="off" placeholder="Tomo" value="${r.number ?? ""}" ${raw(r.step === "buscando" ? "disabled" : "")}></div>
    <small><span class="says">${says(r)}</span> <span class="code">${r.isbn}</span></small>${r.step === "error" && html`<button type="button" class="link" data-do="scan-retry" data-isbn="${r.isbn}">Reintentar</button>`}`}</div>
  <button type="button" class="x" data-do="scan-drop" data-isbn="${r.isbn}" aria-label="Quitar ${r.title || r.isbn}">${ICONS.close}</button></li>`)}`;
export { says, whole };

export function saved() {
  try {
    const list = JSON.parse(localStorage.getItem(KEEP)) || [];
    return list.filter((r) => validISBN(r.isbn) && typeof r.title === "string").map((r) => (r.step === "buscando" ? { ...r, step: "error" } : r));
  } catch { return []; }
}
export function keep(list) {
  try { list.length ? localStorage.setItem(KEEP, JSON.stringify(list)) : localStorage.removeItem(KEEP); } catch { /* sin almacenamiento solo se pierde al recargar */ }
}

// --- la cámara ---
/** Da por bueno un código cuando sale dos veces seguidas. */
export function steady() {
  let last = null;
  return (code) => { const sure = code && code === last ? code : null; last = code; return sure; };
}

async function reader() {
  try {
    if ("BarcodeDetector" in window && (await BarcodeDetector.getSupportedFormats()).includes("ean_13")) {
      const detector = new BarcodeDetector({ formats: ["ean_13"] });
      return async (video) => {
        const codes = (await detector.detect(video)).map((c) => c.rawValue);
        return codes.find(validISBN) || codes[0] || null;
      };
    }
  } catch { /* se lee con lo de casa */ }
  const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d", { willReadFrequently: true });
  return async (video) => {
    // Solo la franja del recuadro, que es donde se apunta.
    const width = Math.round(video.videoWidth * .9), height = Math.round(video.videoHeight * .5), scale = Math.min(1, 1280 / width);
    canvas.width = width * scale;
    canvas.height = height * scale;
    ctx.drawImage(video, (video.videoWidth - width) / 2, (video.videoHeight - height) / 2, width, height, 0, 0, canvas.width, canvas.height);
    return scanPixels(ctx.getImageData(0, 0, canvas.width, canvas.height), 24);
  };
}

/** Abre la cámara y avisa de cada código. Devuelve cómo pararla y cómo encender la luz, si tiene. */
export async function watch(video, onCode) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("Este navegador no deja abrir la cámara.");
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1080 } } }); }
  catch (error) { throw new Error(error.name === "NotAllowedError" ? "No tengo permiso para usar la cámara." : "No encuentro ninguna cámara libre."); }
  let going = true, timer = 0;
  const [track] = stream.getVideoTracks(), stop = () => { going = false; clearTimeout(timer); stream.getTracks().forEach((t) => t.stop()); video.srcObject = null; };
  try {
    track.applyConstraints({ advanced: [{ focusMode: "continuous" }] }).catch(() => {});
    video.srcObject = stream;
    await video.play();
    const read = await reader(), sure = steady();
    const look = async () => {
      if (!going) return;
      const code = await read(video).catch(() => null), good = sure(code);
      if (going && good) onCode(good);
      if (going) timer = setTimeout(look, EVERY);
    };
    look();
  } catch { stop(); throw new Error("La cámara no arranca."); }
  return { stop, light: track.getCapabilities?.().torch ? (on) => track.applyConstraints({ advanced: [{ torch: on }] }) : null };
}
