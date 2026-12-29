// Utilidades: plantillas con escapado, API, avisos y formatos.

export const $ = (id) => document.getElementById(id);

class Raw { constructor(text) { this.text = text; } toString() { return this.text; } }
export const raw = (text) => new Raw(text);
const escape = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const show = (v) => v == null || v === false || v === true ? "" : v instanceof Raw ? v.text : Array.isArray(v) ? v.map(show).join("") : escape(v);
/** Todo lo que se interpola se escapa, salvo otro html`…`. */
export const html = (parts, ...values) => new Raw(parts.reduce((out, part, i) => out + show(values[i - 1]) + part));

/** Espera a que acabe todo, bien o mal, pero no para siempre: con mala red vale más enseñar lo que haya. */
export const settled = (things, limit = 8000) => Promise.race([Promise.allSettled(things), new Promise((ok) => setTimeout(ok, limit))]);

export const blocked = "Sin conexión. No se ha guardado nada. Vuelve a intentarlo al reconectar.";
export function readOnly() {
  return !navigator.onLine || !document.getElementById("offline").hidden;
}

export async function api(method, path, body) {
  if (method !== "GET" && readOnly()) throw new Error(blocked);
  const options = { method };
  if (body instanceof FormData) options.body = body;
  else if (body !== undefined) { options.body = JSON.stringify(body); options.headers = { "Content-Type": "application/json" }; }
  let response;
  try { response = await fetch(`/api/${path}`, options); }
  catch {
    document.getElementById("offline").hidden = false;
    throw new Error("No se pudo confirmar la operación. Comprueba los datos al reconectar.");
  }
  const data = await response.json().catch(() => null);
  if (response.ok && path === "estado") {
    document.getElementById("offline").hidden = navigator.onLine && !response.headers.has("X-Mangado-Offline");
  }
  if (response.ok) return data;
  throw new Error(typeof data?.detail === "string" ? data.detail : "Hay algún dato que no cuadra");
}

let timer;
export function toast(message, undo) {
  const alert = document.querySelector("dialog[open] #sheet-error");
  if (alert && !undo) {
    alert.textContent = message;
    alert.scrollIntoView({ block: "nearest" });
    return;
  }
  const box = document.getElementById("toast");
  box.innerHTML = html`<span>${message}</span>${undo && html`<button type="button">Deshacer</button>`}`;
  box.classList.add("on");
  if (undo) box.querySelector("button").onclick = () => { box.classList.remove("on"); undo(); };
  clearTimeout(timer);
  timer = setTimeout(() => box.classList.remove("on"), undo ? 7000 : 3500);
}

/** «hoy a las 18:28», «el 3 de diciembre a las 9:05». */
export function when(iso, now = new Date()) {
  const date = new Date(iso), day = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(), ago = Math.round((day(now) - day(date)) / 864e5);
  const named = ago === 0 ? "hoy" : ago === 1 ? "ayer" : `el ${date.toLocaleDateString("es-ES", { day: "numeric", month: "long", ...(date.getFullYear() !== now.getFullYear() && { year: "numeric" }) })}`;
  return `${named} a las ${date.getHours()}:${String(date.getMinutes()).padStart(2, "0")}`;
}
export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
export function ranges(numbers) {
  const runs = [];
  for (const n of numbers) runs.length && n === runs.at(-1)[1] + 1 ? (runs.at(-1)[1] = n) : runs.push([n, n]);
  return runs.map(([a, b]) => (a === b ? a : `${a}-${b}`)).join(", ");
}
/** «1-3, 5» → [1, 2, 3, 5]. Lo que no se entiende se salta: la última palabra la tiene el servidor. */
export function numbersIn(text) {
  const out = new Set();
  for (const part of text.replace(/\s*[-–—]\s*/g, "-").split(/[,;\s]+/)) {
    const match = part.match(/^(\d{1,3})(?:-(\d{1,3}))?$/);
    if (match) for (let n = Number(match[1]), end = Number(match[2] ?? match[1]); n <= end; n++) out.add(n);
  }
  return [...out].sort((a, b) => a - b);
}
/** Los huecos de una serie larga no caben en una línea. */
export const short = (numbers) => { const parts = ranges(numbers).split(", "); return parts.length > 6 ? `${parts.slice(0, 6).join(", ")}…` : parts.join(", "); };
