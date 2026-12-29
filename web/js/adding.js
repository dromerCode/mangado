// Escribir «frieren 5» y saber si lo tienes; si la serie es nueva, elegirla viendo portadas. Aquí van las cuentas y el HTML; app.js pone los toques.
import { html, numbersIn, plural, ranges, short } from "./lib.js";
import { ICONS, field } from "./parts.js";
import { codeIn } from "./isbn.js";
import { search } from "./search.js";

const PAGE = 24;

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

/** Mientras buscas en el móvil el escáner se aparta, pero queda este botón, con cuántos llevas sin guardar. */
export const rescan = (left) => html`${ICONS.bars}<span class="hidden">Escanear códigos${left > 0 && `, ${left} sin guardar`}</span>${left > 0 && html`<span aria-hidden="true">${left}</span>`}`;
export const finder = (text) => html`<div class="ask-row">${field("Escribe la serie y el tomo", html`<span class="query">${ICONS.search}<input id="q" type="search" value="${text}" maxlength="200" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" placeholder="Frieren 5"></span>`)}
    <button type="button" class="btn" id="rescan" data-do="rescan">${rescan(0)}</button></div>
  <div id="verdict" role="status"></div><p class="soft" id="q-status" role="status"></p><div id="finds"></div>`;

/** Los dos botones que apuntan algo. */
export const both = (many, attrs = "", wanted = false) => html`<button class="btn pink" name="state" value="tengo" ${attrs}>${many ? "Los tengo" : "Lo tengo"}</button>${!wanted && html`<button class="btn" name="state" value="quiero" ${attrs}>${many ? "Los quiero" : "Lo quiero"}</button>`}`;

const summary = ({ summary: { owned, wanted } }) => [owned.length ? `Tienes ${short(owned)}` : "No tienes ninguno", wanted.length > 0 && `quieres ${short(wanted)}`].filter(Boolean).join(" · ");

/** ¿Tengo estos tomos de esta serie? */
export function answer(s, numbers) {
  const { owned, wanted } = s.summary, lack = numbers.filter((n) => !owned.includes(n)), have = numbers.filter((n) => owned.includes(n));
  const many = numbers.length > 1, noted = lack.length > 0 && lack.every((n) => wanted.includes(n));
  const says = !numbers.length ? (owned.length ? `Tienes ${plural(owned.length, "tomo", "tomos")}` : "No tienes ninguno")
    : !lack.length ? (many ? "Los tienes" : "Lo tienes") : have.length ? `Te ${lack.length > 1 ? "faltan" : "falta"} ${short(lack)}` : many ? "No los tienes" : "No lo tienes";
  return html`<div class="answer${(numbers.length ? lack.length : !owned.length) ? " falta" : ""}"><span class="big">${says}</span>
    <p>${numbers.length ? html`${s.title} ${short(numbers)}${noted && ". Está en Quiero"}` : html`${s.title}. ${summary(s)}`}</p>
    <div class="row">${lack.length > 0 && both(lack.length > 1, html`data-do="note" data-series="${s.id}" data-numbers="${ranges(lack)}"`, noted)}<a class="btn" href="#/serie/${s.id}">Ver la serie</a></div></div>`;
}

/** Lo que se sabe sin preguntar fuera. `remote` dice qué título hay que buscar en MangaDex, si hace falta. */
export function local({ text, picked, other }, series) {
  if (text.length < 2) return { body: "", remote: null };
  if (codeIn(text)) return { body: html`<p class="soft">Escribe las 13 cifras del código.</p>`, remote: null };
  const { results, numbers, title } = search(text, series), s = series.find((x) => x.id === picked) || (results.length === 1 ? results[0] : null);
  const elsewhere = html`<p><button type="button" class="link" data-do="other">Es otra serie</button></p>`;
  if (!other && s) return { body: html`${answer(s, numbers)}${elsewhere}`, remote: null };
  if (!other && results.length) return { body: html`${results.map((x) => html`<button type="button" class="pick" data-do="pick" data-series="${x.id}">${x.title}<small>${summary(x)}</small>${ICONS.arrow}</button>`)}${elsewhere}`, remote: null };
  return { body: other ? "" : html`<div class="answer falta"><span class="big">No ${numbers.length > 1 ? "los" : "lo"} tienes</span><p>No hay nada de «${title}» en tu estantería.</p></div>`, remote: title };
}

const cover = (o) => html`<span class="cover">${o.file && html`<img src="/api/buscar/${o.id}/${o.file}" alt="" loading="lazy">`}</span>`;
const about = (o) => [o.author, o.year].filter(Boolean).join(" · ");

export function results(options, title) {
  return html`${options.length > 0 && html`<ul class="finds">${options.map((o, i) => {
    const inside = html`${cover(o)}<strong>${o.title}</strong><small>${o.series_id ? "Ya la tienes" : about(o)}</small>`;
    return html`<li>${o.series_id ? html`<a class="find mine" href="#/serie/${o.series_id}">${inside}</a>` : html`<button type="button" class="find" data-do="found-pick" data-i="${i}">${inside}</button>`}</li>`;
  })}</ul>`}<p><button type="button" class="link" data-do="by-hand">Apuntar «${title}» sin portada</button></p>`;
}

/** Los tomos que has escrito, si el número no es del título de la serie que eliges. */
export const asked = (text, chosen) => search(text, chosen ? [chosen] : []).numbers;

/** `chosen` es la serie elegida, o null si se apunta sin portada. */
export function form(chosen, title, numbers) {
  const text = ranges(numbers);
  return html`<div class="chosen">${chosen && cover(chosen)}<div><h2 tabindex="-1">${chosen ? chosen.title : "Serie nueva"}</h2>
      ${chosen && html`<p class="soft">${chosen.original && chosen.original !== chosen.title && html`<b lang="${chosen.lang}">${chosen.original}</b><br>`}${about(chosen)}</p>`}
      <button type="button" class="link" data-do="found-back">${chosen ? "No es esta" : "Volver a buscar"}</button></div></div>
    <form data-submit="series">${field("Título", html`<input name="title" required maxlength="200" autocomplete="off" value="${chosen && !chosen.loose ? chosen.title.slice(0, 200) : title}">`)}
      <fieldset><legend>¿Qué tomos?</legend><p class="soft">Toca el último y se marcan todos hasta ahí. Luego toca los que no.</p>
        <div class="vols" id="vols">${grid(text)}</div>
        <input name="numbers" aria-label="Tomos, escritos" autocomplete="off" maxlength="400" required placeholder="O escríbelos: 1-12, 14" value="${text}"></fieldset>
      <div class="confirm">${both(true)}</div></form>`;
}
