// Utilidades: plantillas con escapado, API, avisos y formatos.

class Raw { constructor(text) { this.text = text; } toString() { return this.text; } }
export const raw = (text) => new Raw(text);
const escape = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const show = (v) => v == null || v === false || v === true ? "" : v instanceof Raw ? v.text : Array.isArray(v) ? v.map(show).join("") : escape(v);
/** Todo lo que se interpola se escapa, salvo otro html`…`. */
export const html = (parts, ...values) => new Raw(parts.reduce((out, part, i) => out + show(values[i - 1]) + part));

export async function api(method, path, body) {
  const options = { method };
  if (body instanceof FormData) options.body = body;
  else if (body !== undefined) { options.body = JSON.stringify(body); options.headers = { "Content-Type": "application/json" }; }
  let response;
  try { response = await fetch(`/api/${path}`, options); }
  catch { throw new Error("Sin conexión con MangaDõ. No se ha guardado"); }
  const data = await response.json().catch(() => null);
  if (response.ok) return data;
  throw new Error(typeof data?.detail === "string" ? data.detail : "Hay algún dato que no cuadra");
}

let timer;
export function toast(message, undo) {
  const box = document.getElementById("toast");
  box.innerHTML = html`<span>${message}</span>${undo && html`<button type="button">Deshacer</button>`}`;
  box.classList.add("on");
  if (undo) box.querySelector("button").onclick = () => { box.classList.remove("on"); undo(); };
  clearTimeout(timer);
  timer = setTimeout(() => box.classList.remove("on"), undo ? 7000 : 3500);
}

export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
export const euros = (n) => n.toLocaleString("es-ES", { style: "currency", currency: "EUR", minimumFractionDigits: Number.isInteger(n) ? 0 : 2 });
const asDate = (iso) => new Date(`${iso}T12:00:00`);
export const day = (iso) => asDate(iso).toLocaleDateString("es-ES", { day: "numeric", month: "short" });
export const longDay = (iso) => asDate(iso).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" });
export const month = (iso) => asDate(`${iso.slice(0, 7)}-01`).toLocaleDateString("es-ES", { month: "long", year: "numeric" });
export const daysTo = (iso, today) => Math.round((asDate(iso) - asDate(today)) / 864e5);
export function ranges(numbers) {
  const runs = [];
  for (const n of numbers) runs.length && n === runs.at(-1)[1] + 1 ? (runs.at(-1)[1] = n) : runs.push([n, n]);
  return runs.map(([a, b]) => (a === b ? a : `${a}-${b}`)).join(", ");
}
export const number = (text) => (String(text ?? "").trim() === "" ? null : Number(String(text).replace(",", ".")));
