// Apuntar una serie: buscarla viendo portadas y marcar los tomos. Aquí van las cuentas y el HTML; app.js pone los toques.
import { html, ranges } from "./lib.js";
import { ICONS, field } from "./parts.js";

const PAGE = 24;
export const STATUS = { abierta: "Sigue saliendo", completa: "Terminada", pausada: "En pausa" };

/** «1-3, 5» → [1, 2, 3, 5]. Lo que no se entiende se salta: la última palabra la tiene el servidor. */
export function numbersIn(text) {
  const out = new Set();
  for (const part of text.replace(/\s*-\s*/g, "-").split(/[,;\s]+/)) {
    const match = part.match(/^(\d{1,3})(?:-(\d{1,3}))?$/);
    if (match) for (let n = Number(match[1]), end = Number(match[2] ?? match[1]); n <= end; n++) out.add(n);
  }
  return [...out].sort((a, b) => a - b);
}

/** Tocar un número: con todo vacío marca hasta ahí, que es lo normal; después pone o quita ese. */
export function tap(text, n) {
  const have = numbersIn(text);
  if (!have.length) return ranges(Array.from({ length: n }, (_, i) => i + 1));
  return ranges(have.includes(n) ? have.filter((x) => x !== n) : [...have, n].sort((a, b) => a - b));
}

export function grid(text, size = PAGE) {
  const have = new Set(numbersIn(text)), last = Math.min(999, Math.ceil(Math.max(size, ...have) / PAGE) * PAGE);
  return html`${Array.from({ length: last }, (_, i) => html`<button type="button" class="vol" data-do="vol" data-n="${i + 1}" aria-pressed="${String(have.has(i + 1))}">${i + 1}</button>`)}
    ${last < 999 && html`<button type="button" class="vol more" data-do="vol-more" data-size="${last + PAGE}">Más</button>`}`;
}

const cover = (o) => html`<span class="cover">${o.file && html`<img src="/api/buscar/${o.id}/${o.file}" alt="" loading="lazy">`}</span>`;
const about = (o) => [o.author, o.year].filter(Boolean).join(" · ");

export function results(options, text) {
  return html`${options.length > 0 && html`<ul class="finds">${options.map((o, i) => {
    const inside = html`${cover(o)}<strong>${o.title}</strong><small>${o.series_id ? "Ya la tienes" : about(o)}</small>`;
    return html`<li>${o.series_id ? html`<a class="find mine" href="#/serie/${o.series_id}">${inside}</a>` : html`<button type="button" class="find" data-do="found-pick" data-i="${i}">${inside}</button>`}</li>`;
  })}</ul>`}<p><button type="button" class="link" data-do="by-hand">${text ? `Apuntar «${text}» a mano` : "Apuntar a mano"}</button></p>`;
}

export const finder = (text) => html`${field("¿Qué serie tienes?", html`<span class="query">${ICONS.search}<input id="q" type="search" value="${text}" maxlength="200" autocomplete="off" enterkeyhint="search" placeholder="Frieren, One Piece…"></span>`)}
  <p class="soft" id="q-status" role="status"></p><div id="finds"></div>`;

/** `chosen` es la serie elegida, o null si se apunta a mano. */
export function form(chosen, text) {
  const title = field("Título", html`<input name="title" list="titles" required maxlength="200" autocomplete="off" value="${chosen ? chosen.title.slice(0, 200) : text}">`);
  return html`<div class="chosen">${chosen && cover(chosen)}<div><h2 tabindex="-1">${chosen ? chosen.title : "A mano"}</h2>
      ${chosen && html`<p class="soft">${chosen.original && chosen.original !== chosen.title && html`<b lang="${chosen.lang}">${chosen.original}</b><br>`}${about(chosen)}</p>`}
      <button type="button" class="link" data-do="found-back">${chosen ? "No es esta" : "Volver a buscar"}</button></div></div>
    <form data-submit="series">${!chosen && title}
      <fieldset><legend>Tomos que tienes</legend><p class="soft">Toca el último y se marcan todos hasta ahí. Luego toca los que te falten.</p>
        <div class="vols" id="vols">${grid("")}</div>
        <input name="numbers" aria-label="Tomos que tienes, escritos" autocomplete="off" maxlength="400" placeholder="O escríbelos: 1-12, 14"></fieldset>
      ${field("Cuántos hay publicados", html`<input name="published" type="number" inputmode="numeric" min="0" max="999">`, "Opcional, para saber cuáles te faltan. Los de tu edición, no los de la japonesa.")}
      ${chosen && title}
      <details><summary>Más datos</summary><div class="pair">${field("Editorial", html`<input name="publisher" maxlength="100">`)}${field("Autor", html`<input name="author" maxlength="200" value="${chosen?.author.slice(0, 200) || ""}">`)}
        ${field("La serie", html`<select name="status">${Object.entries(STATUS).map(([k, v]) => html`<option value="${k}">${v}</option>`)}</select>`)}</div></details>
      <div class="confirm"><button class="btn main">Guardar serie</button></div></form>`;
}
