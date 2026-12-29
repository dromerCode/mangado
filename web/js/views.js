// Las pantallas. Cada una recibe el estado y devuelve HTML; no guardan nada.
import { html, plural, ranges, raw, short, when } from "./lib.js";
import { look, seriesBooks, titleSize, volumeBooks } from "./books.js";
import { both, finder, form } from "./adding.js";
import { cat } from "./cat.js";
import { ICONS, heading, scanGuide, field, thumb } from "./parts.js";
import { FONTS } from "./spine.js";

const top = (extra) => html`<header class="top"><a class="brand" href="#/">MangaDõ</a>${extra}</header>`;
const back = html`<a class="link" href="#/">${ICONS.back}Tengo</a>`;
const gear = html`<a class="link" href="#/ajustes" aria-label="Ajustes">${ICONS.gear}</a>`;

/** Una marca por tomo. Con el ratón es un atajo; con teclado se usan las flechas de los libros. */
const ticks = (books, here) => html`<div class="ticks${books.length > 70 ? " many" : ""}" aria-hidden="true">${books.map((b, i) =>
  html`<button type="button" tabindex="-1" class="tick ${b.state}${b.n === here ? " here" : ""}" data-do="tick" data-series="${b.s.id}" data-n="${b.n}" data-i="${i}" title="${b.n}"><i></i>${b.n}</button>`)}</div>`;
const by = (s) => (s.original || s.author) && html`<p class="by">${s.original && s.original !== s.title && html`<b lang="ja">${s.original}</b>${s.author && " · "}`}${s.author}</p>`;

/** Lo que se lee debajo del libro que tienes delante. */
export function caption({ s, n, state, home }) {
  const { owned, wanted } = s.summary;
  if (home) return html`<h2>${s.title}</h2>${by(s)}
      <p class="how">${plural(owned.length, "tomo", "tomos")}${wanted.length > 0 && html` · <em>quieres ${short(wanted)}</em>`}</p>
      ${ticks(volumeBooks(s), null)}
      <p class="row"><a class="link" href="#/serie/${s.id}">Abrir serie${ICONS.arrow}</a></p>`;
  const ids = html`data-series="${s.id}" data-n="${n}"`;
  return html`<h1 tabindex="-1">${s.title} ${n}</h1>${by(s)}
    <p class="how">${{ tienes: "Lo tienes", quieres: html`<em>Lo quieres</em>`, falta: "Te falta" }[state]}</p>
    ${ticks(volumeBooks(s), n)}
    <p class="row">${state !== "tienes" && html`<button class="btn pink" data-do="mark" data-state="tengo" ${ids}>Ya lo tengo</button>`}
      ${state === "falta" ? html`<button class="btn" data-do="mark" data-state="quiero" ${ids}>Lo quiero</button>` : html`<button class="link" data-do="volume" ${ids}>Cambiar</button>`}</p>`;
}

/** El estante del móvil: las series tumbadas, una encima de otra. */
const pile = (state) => html`<div class="pile">${seriesBooks(state).map(({ s, n, label }, i) => {
  const face = look(s, n), { owned, wanted } = s.summary;
  return html`<a class="lying" href="#/serie/${s.id}" aria-label="${label}" style="--k:${Math.min(i, 14)};--bg:${face.bg};--on:${face.ink};--font:'${raw(FONTS[face.font])}';--title:${Math.max(12, Math.min(25, titleSize(s.title, face.font, 42, 390))).toFixed(1)}px">
      <span class="art">${face.image && html`<img src="${face.image}" alt="" loading="lazy">`}</span><span class="name">${s.title}</span>
      <span class="many">${owned.length}${wanted.length > 0 && html`<small>${ICONS.heart}${wanted.length}</small>`}</span></a>`;
})}</div>`;

/** Lo que se lee bajo los huecos cuando aún no hay nada. */
export const emptyShelf = () => html`<h1 tabindex="-1">La estantería está vacía</h1>
  <p class="how">Escanea tus tomos o busca tu primera serie.</p>
  <p class="row"><a class="btn pink" href="#/anadir">Añadir tomos</a></p>`;

export function home(state, narrow) {
  const mine = state.series.filter((s) => s.summary.owned.length), volumes = mine.reduce((n, s) => n + s.summary.owned.length, 0);
  if (!mine.length) return html`${top(html`${cat("siesta")}${gear}`)}
    <div id="stage" class="stage" role="group" aria-label="Estantería vacía"></div><div id="caption"></div>`;
  const count = `${plural(volumes, "tomo", "tomos")} · ${plural(mine.length, "serie", "series")}`;
  return html`<header class="top shelf-head"><div><a class="brand" href="#/">MangaDõ</a><span class="totals">${count}</span></div>${cat()}${gear}</header>
    <h1 class="hidden">Tengo ${count}</h1>
    ${narrow ? pile(state) : html`<div id="stage" class="stage" role="group" aria-label="Estantería. Usa las flechas para cambiar de serie"></div><div id="caption"></div>`}`;
}

/** Qué quieres, qué falta, de dónde sale cuántos hay y si no se han encontrado sus portadas. */
export function missing(s) {
  const { owned, wanted, missing: lack } = s.summary, one = lack.length === 1, guessed = !s.published && s.last > Math.max(0, ...owned) && lack.includes(s.last);
  return html`${wanted.length > 0 && html`<div class="obi">Quieres ${ranges(wanted)}</div>`}
    ${lack.length > 0 && html`<div class="obi settled">${one ? "Te falta el" : "Te faltan"} ${ranges(lack)}<button type="button" class="link" data-do="note" value="quiero" data-series="${s.id}" data-numbers="${ranges(lack)}">${one ? "Lo quiero" : "Los quiero todos"}</button></div>`}
    ${owned.length > 0 && !wanted.length && !lack.length && html`<div class="obi settled">${s.total ? "No te falta ninguno"
      : html`${owned.length > 1 ? "Los tienes" : "Lo tienes"} hasta el ${owned.at(-1)}<button type="button" class="link" data-do="edit" data-series="${s.id}">¿Cuántos hay?</button>`}</div>`}
    ${s.cover_state === "dudosa" && html`<p class="soft">No encuentro sus portadas. <button type="button" class="link" data-do="covers" data-series="${s.id}">Elegirlas</button></p>`}
    ${guessed && html`<p class="soft">En Japón van ${s.last}. <button type="button" class="link" data-do="edit" data-series="${s.id}">Aquí hay otros</button></p>`}`;
}

export function series(state, id) {
  const s = state.series.find((x) => x.id === Number(id));
  if (!s) return html`${top("")}<h1>Esa serie no está</h1><p class="lead"><a href="#/">Volver a la estantería</a></p>`;
  const any = volumeBooks(s).length > 0;
  return html`<header class="top">${back}<button class="link" data-do="edit" data-series="${s.id}">Editar</button></header>
    ${any ? html`<div id="stage" class="stage" role="group" aria-label="Tomos de ${s.title}. Usa las flechas para cambiar de tomo"></div><div id="caption"></div>`
      : html`<h1>${s.title}</h1>${by(s)}<p class="empty">No tienes ni quieres ningún tomo.</p>`}
    <div id="missing">${missing(s)}</div>
    <form class="more" data-submit="more" data-series="${s.id}">
      ${field("Añadir tomos", html`<input name="numbers" placeholder="1-12, 14" autocomplete="off" maxlength="400" required>`)}<div class="row">${both(true)}</div></form>`;
}

const CHIPS = 18;
export function want(state) {
  const list = state.series.filter((s) => s.summary.wanted.length), total = list.reduce((n, s) => n + s.summary.wanted.length, 0);
  return html`${top("")}${heading("Quiero", list.length ? "quiero" : "siesta")}
    ${list.length ? html`<p class="soft">${plural(total, "tomo", "tomos")} de ${plural(list.length, "serie", "series")}. Toca un número cuando lo tengas.</p>
    <ul class="list">${list.map((s) => html`<li>${thumb(s, s.summary.wanted[0], "falta")}<div class="grow"><a href="#/serie/${s.id}"><strong>${s.title}</strong></a>
      <div class="chips">${s.summary.wanted.slice(0, CHIPS).map((n) => html`<button class="chip" data-do="volume" data-series="${s.id}" data-n="${n}" aria-label="${s.title}, tomo ${n}">${n}</button>`)}
      ${s.summary.wanted.length > CHIPS && html`<a class="link" href="#/serie/${s.id}">y ${s.summary.wanted.length - CHIPS} más</a>`}</div></div></li>`)}</ul>`
      : html`<p class="empty">Nada por ahora. Toca «Lo quiero» en un tomo que te falte o búscalo en <a href="#/anadir">Añadir</a>.</p>`}`;
}

/** Saber si lo tengo y apuntarlo: con la cámara o escribiendo. */
export const add = (state, { text = "", numbers = [], title = "", chosen } = {}) => html`${top("")}${heading("¿Lo tengo?", "escanear")}
  <div class="two" id="asking"><section class="scanner" id="scanner">
      ${scanGuide}
      <div class="eye" id="eye" hidden><video id="video" playsinline muted aria-label="Lo que ve la cámara"></video><i aria-hidden="true"></i></div>
      <div id="scan-says" role="status"></div>
      <div class="row"><button type="button" class="btn pink" id="scan-open" data-do="scan-camera">${ICONS.bars}Escanear códigos</button>
        <button type="button" class="btn" id="light" data-do="scan-light" aria-pressed="false" hidden>Luz</button>
        <label class="btn" id="scan-photo" hidden>${ICONS.camera}Foto del código<input class="hidden" type="file" accept="image/*" capture="environment" data-change="scan-photo"></label></div>
      <ul class="scans" id="scans" aria-label="Escaneados"></ul>
      <div class="confirm" id="scan-save" hidden></div></section>
    <section class="finder" id="finder">${chosen === undefined ? finder(text) : form(chosen, title, numbers)}</section></div>
  <datalist id="titles"></datalist>`;

/** A quién se le pregunta fuera. MangaDex pide que se le cite, y a los demás se les debe igual. */
const credit = (what, list = []) => list.length > 0 && html`<p class="soft">${what}: ${list.map(({ name, url }, i) => html`${i > 0 && ", "}<a href="${url}" target="_blank" rel="noreferrer">${name}</a>`)}</p>`;

export function settings(state) {
  const theme = document.documentElement.dataset.theme || "", { backup, credits: { covers, codes } = {} } = state;
  return html`<header class="top">${back}</header>${heading("Ajustes", "ajustes")}
    <section><label class="field">Luz<select data-change="theme">${[["", "Como el sistema"], ["claro", "Claro"], ["noche", "Noche"]].map(([v, t]) => html`<option value="${v}" ${raw(v === theme ? "selected" : "")}>${t}</option>`)}</select></label></section>
    <section><h2>Tu lista</h2><p class="row"><a class="btn" href="/api/exportar" download>Descargarla</a>
      ${!state.series.length && html`<label class="btn">Recuperarla de un archivo<input type="file" class="hidden" accept=".json,application/json" data-change="restore"></label>`}</p>
      ${state.series.length > 0 && html`<p class="soft">Para recuperar una que hayas guardado, la estantería tiene que estar vacía.</p>`}</section>
    <section><h2>Copia</h2><p class="soft">Se hace sola cada día que cambias algo. ${backup.last ? `La última, ${when(backup.last)}` : "Aún no hay ninguna"}.</p>
      ${backup.error && html`<p role="alert">${backup.error}</p>`}<p><button class="btn" data-do="backup-now">Hacer una ahora</button></p></section>
    ${(covers?.length || codes?.length) > 0 && html`<section><h2>De dónde sale</h2>${credit("Portadas y cuántos tomos hay", covers)}${credit("Códigos de barras", codes)}</section>`}`;
}
