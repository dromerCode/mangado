// Las pantallas. Cada una recibe el estado y devuelve HTML; no guardan nada.
import { day, daysTo, euros, html, longDay, month, plural, ranges, raw } from "./lib.js";
import { look, seriesBooks, titleSize, volumeBooks } from "./books.js";
import { STATUS, finder, form } from "./adding.js";
import { cat } from "./cat.js";
import { ICONS, heading, scanGuide, demoTag, field, thumb } from "./parts.js";
import { labels, readingSummary } from "./reading.js";
import { byISBN } from "./isbn.js";
import { plain, search, verdict } from "./search.js";
import { FONTS } from "./spine.js";

const top = (extra) => html`<header class="top"><a class="brand" href="#/">MangaDõ</a>${extra}</header>`;
const back = (href, label) => html`<a class="link" href="${href}">${ICONS.back}${label}</a>`;

/** Cuándo sale un tomo apuntado. */
const release = (s, n) => s.volumes.find((v) => v.number === n)?.release_date;

/** Una marca por tomo. Con el ratón es un atajo; con teclado se usan las flechas de los libros. */
const ticks = (books, here) => html`<div class="ticks${books.length > 70 ? " many" : ""}" aria-hidden="true">${books.map((b, i) =>
  html`<button type="button" tabindex="-1" class="tick ${b.state}${b.n === here ? " here" : ""}" data-do="tick" data-series="${b.s.id}" data-n="${b.n}" data-i="${i}" title="${b.n}"><i></i>${b.n}</button>`)}</div>`;
const by = (s) => (s.original || s.author) && html`<p class="by">${s.original && s.original !== s.title && html`<b lang="ja">${s.original}</b>${s.author && " · "}`}${s.author}</p>`;

/** Lo que se lee debajo del libro que tienes delante. */
export function caption(book) {
  const { s, n, state, home } = book, { owned, missing } = s.summary;
  if (home) {
    const reading = s.volumes.filter((v) => v.progress === "leyendo").map((v) => v.number), digital = s.kavita?.numbers || [];
    return html`<h2>${s.title}</h2>${by(s)}
      <p class="how">${owned.length ? plural(owned.length, "tomo", "tomos") : "Aún no tienes ninguno en papel"}${missing.length > 0 && owned.length > 0 ? html` · <em>${missing.length === 1 ? "te falta" : "te faltan"} ${short(missing)}</em>` : s.summary.complete ? " · completa" : ""}${reading.length > 0 && ` · leyendo el ${ranges(reading)}`}${!owned.length && digital.length > 0 && ` · en Kavita ${short(digital)}`}</p>
      ${ticks(volumeBooks(s), null)}
      <p class="row"><a class="link" href="#/serie/${s.id}">Abrir serie${ICONS.arrow}</a></p>`;
  }
  const v = s.volumes.find((x) => x.number === n), ids = html`data-series="${s.id}" data-n="${n}"`;
  const how = { tienes: "Lo tienes", falta: html`<em>Te falta</em>`, viene: `Sale el ${day(release(s, n) || "2000-01-01")}`, digital: "Solo en Kavita" }[state];
  return html`<h1 tabindex="-1">${s.title} ${n}</h1>${by(s)}
    <p class="how">${how}${book.read !== "sin_leer" && ` · ${labels[book.read]}`}${v?.borrower && ` · Prestado a ${v.borrower}`}</p>
    ${ticks(volumeBooks(s), n)}
    <p class="row">${state === "falta" && html`<button class="btn pink" data-do="own" ${ids}>Ya lo tengo</button>`}<button class="link" data-do="volume" ${ids}>Ver tomo${ICONS.arrow}</button></p>`;
}
/** Los huecos de una serie larga no caben en una línea. */
const short = (numbers) => { const parts = ranges(numbers).split(", "); return parts.length > 6 ? `${parts.slice(0, 6).join(", ")}…` : parts.join(", "); };

/** El estante del móvil: las series tumbadas, una encima de otra. */
function pile(state) {
  return html`<div class="pile">${seriesBooks(state).map(({ s, n, label }, i) => {
    const face = look(s, n), { owned, missing } = s.summary;
    return html`<a class="lying${owned.length ? "" : " none"}" href="#/serie/${s.id}" aria-label="${label}" style="--k:${Math.min(i, 14)};--bg:${face.bg};--on:${face.ink};--font:'${raw(FONTS[face.font])}';--title:${Math.max(12, Math.min(25, titleSize(s.title, face.font, 42, 390))).toFixed(1)}px">
      <span class="art">${face.image && html`<img src="${face.image}" alt="" loading="lazy">`}</span><span class="name">${s.title}</span>
      <span class="many">${owned.length}${missing.length > 0 && owned.length > 0 && html`<small>−${missing.length}</small>`}</span></a>`;
  })}</div>`;
}

/** Lo que se lee bajo los huecos cuando aún no hay nada. */
export const emptyShelf = (state) => html`<h1 tabindex="-1">La estantería está vacía</h1>
  <p class="how">Busca tu primera serie y ponla en su sitio.</p>
  <p class="row"><a class="btn pink" href="#/anadir">Añadir una serie</a><a class="btn" href="#/escanear">Escanear códigos</a></p>
  <p class="row">${!state.wishes.length && html`<a class="link" href="#/inicio">Primera balda</a>`}<button class="link" data-do="demo-load">Ver con datos de ejemplo</button></p>`;

export function home(state, narrow) {
  const { stats, series } = state;
  if (!series.length) return html`${top(html`${cat("siesta")}<a class="link" href="#/datos">Datos</a>`)}
    <div id="stage" class="stage" role="group" aria-label="Estantería vacía"></div><div id="caption"></div>`;
  const count = html`<span class="totals">${plural(stats.volumes, "tomo", "tomos")} · ${plural(stats.series, "serie", "series")}</span>`;
  return html`<header class="top shelf-head"><a class="brand" href="#/">MangaDõ</a>
      <span class="row"><a class="link" href="#/lectura">Leyendo${ICONS.reading}</a><a class="link" href="#/datos">Datos${ICONS.data}</a></span>
      ${count}
      ${stats.missing ? html`<button class="watch" data-do="gaps" aria-haspopup="dialog">${cat()}<span>${plural(stats.missing, "hueco", "huecos")}</span>${ICONS.down}</button>`
        : html`<span class="watch">${cat("siesta")}</span>`}</header>
    <h1 class="hidden">Estantería, ${plural(stats.volumes, "tomo", "tomos")} en ${plural(stats.series, "serie", "series")}</h1>
    ${narrow ? pile(state) : html`<div id="stage" class="stage" role="group" aria-label="Estantería. Usa las flechas para cambiar de serie"></div><div id="caption"></div>`}
    ${state.demo && html`<div class="sample"><span>Hay datos inventados de ejemplo</span><button class="link" data-do="demo-clear">Quitarlos</button></div>`}`;
}

export function series(state, id) {
  const s = state.series.find((x) => x.id === Number(id));
  if (!s) return html`${top("")}<h1>Esa serie no está</h1><p class="lead"><a href="#/">Volver a la estantería</a></p>`;
  const { owned, missing, upcoming, published } = s.summary;
  const dates = Object.fromEntries(s.volumes.map((v) => [v.number, v.release_date]));
  const paid = s.volumes.filter((v) => v.owned && v.price != null);
  return html`<header class="top">${back("#/", "Estantería")}<span>${demoTag(s)} <button class="link" data-do="edit" data-series="${s.id}">Editar</button></span></header>
    ${volumeBooks(s).length ? html`<div id="stage" class="stage" role="group" aria-label="Tomos de ${s.title}. Usa las flechas para cambiar de tomo"></div><div id="caption"></div>`
      : html`<h1>${s.title}</h1>${by(s)}<p class="empty">Aún no hay ningún tomo apuntado.</p>`}
    <div class="obi${missing.length ? "" : " settled"}"><span>${missing.length ? html`Te ${missing.length === 1 ? "falta el" : "faltan"} ${ranges(missing)}` : s.summary.complete ? "Colección completa" : owned.length ? "Estás al día" : "Aún no tienes ninguno en papel"}${upcoming.length > 0 && html`. El ${upcoming[0]} sale el ${day(dates[upcoming[0]])}`}</span></div>
    ${s.volumes.some(v => v.lent_on) && html`<p><a href="#/prestados">Prestados · ${ranges(s.volumes.filter(v => v.lent_on).map(v => v.number))}</a></p>`}
    <form data-submit="numbers" data-series="${s.id}" style="margin-top:16px;grid-template-columns:1fr auto;align-items:end">
      ${field("Añadir varios de golpe", html`<input name="numbers" placeholder="1-12, 14" autocomplete="off" required>`)}<button class="btn main">Los tengo</button></form>
    <p class="row" style="margin-top:14px"><button class="btn" data-do="announce" data-series="${s.id}" data-n="${Math.max(published, ...upcoming) + 1}">Apuntar próximo tomo</button></p>
    <dl class="facts">
      ${s.kavita && html`<div><dt>Digital · Kavita</dt><dd>${ranges(s.kavita.numbers)}</dd></div>`}
      ${s.publisher && html`<div><dt>Editorial</dt><dd>${s.publisher}</dd></div>`}
      <div><dt>La serie</dt><dd>${STATUS[s.status]}</dd></div>
      <div><dt>Publicados</dt><dd>${published}</dd></div>
      <div><dt>Avisos</dt><dd>${s.follow ? "La sigues" : "No la sigues"}</dd></div>
      ${paid.length > 0 && html`<div><dt>Gastado (${paid.length} con precio)</dt><dd>${euros(paid.reduce((n, v) => n + v.price, 0))}</dd></div>`}
    </dl>`;
}

export function pending(state) {
  const items = loans(state), late = items.filter(item => item.overdue).length;
  const upcoming = state.series.flatMap((s) => s.volumes.filter((v) => s.summary.upcoming.includes(v.number)).map((v) => ({ s, v })))
    .sort((a, b) => a.v.release_date.localeCompare(b.v.release_date));
  const months = Map.groupBy(upcoming, ({ v }) => month(v.release_date));
  const gaps = state.series.filter((s) => s.summary.missing.length);
  const when = (iso) => { const d = daysTo(iso, state.today); return d === 1 ? "mañana" : `en ${d} días`; };
  return html`${top("")}${heading("Pendiente", "pendiente")}
    <p class="row"><a class="btn" href="#/prestados">Prestados · ${items.length}</a>
      ${state.stats.missing > 0 && html`<button class="btn lack" data-do="gaps" aria-haspopup="dialog">${plural(state.stats.missing, "hueco", "huecos")}${ICONS.down}</button>`}</p>
    ${late > 0 && html`<div class="obi"><a href="#/prestados">Revisa ${plural(late, "préstamo", "préstamos")} de ${LOAN_DAYS} días o más</a></div>`}
    ${state.notices.length > 0 && html`<div class="obi notices">${state.notices.map((n) => html`<div><span>Ya ha salido ${n.title} ${n.number}</span><span class="row" style="gap:18px">
      <button class="link" data-do="own" aria-label="Lo tengo, ${n.title} ${n.number}" data-series="${n.series_id}" data-n="${n.number}">Lo tengo</button>
      <button class="link" data-do="dismiss" aria-label="Quitar aviso de ${n.title} ${n.number}" data-series="${n.series_id}" data-n="${n.number}">Quitar aviso</button></span></div>`)}</div>`}
    <div class="two"><section><h2>Próximos</h2>
      ${upcoming.length ? [...months].map(([name, items]) => html`<h3 class="soft" style="margin-top:16px;font-size:16px">${name}</h3><ul class="list">${items.map(({ s, v }) => html`<li>${thumb(s, v.number, "viene")}
        <a class="grow" href="#/serie/${s.id}"><strong>${s.title} ${v.number}</strong><small>${longDay(v.release_date)}</small></a><span class="price">${when(v.release_date)}</span></li>`)}</ul>`)
    : html`<p class="empty">Nada anunciado. Entra en una serie y usa «Apuntar próximo tomo» para que te avise cuando salga.</p>`}</section>
    <section aria-labelledby="gaps-title"><h2 id="gaps-title">Huecos</h2>
      ${gaps.length ? html`<ul class="list">${gaps.map((s) => html`<li>${thumb(s, s.summary.missing[0], "falta")}<div class="grow"><a href="#/serie/${s.id}"><strong>${s.title}</strong></a>
        <div class="chips">${s.summary.missing.slice(0, 12).map((n) => html`<button class="chip" data-do="volume" data-series="${s.id}" data-n="${n}" aria-label="${s.title}, tomo ${n}, te falta">${n}</button>`)}
        ${s.summary.missing.length > 12 && html`<a class="link" href="#/serie/${s.id}">y ${s.summary.missing.length - 12} más</a>`}</div></div></li>`)}</ul>`
    : html`<p class="empty">Ni un hueco en la estantería.</p>`}</section></div>`;
}

export function wishes(state) {
  return html`${top(html`<button class="btn main" data-do="wish-new">Apuntar deseo</button>`)}${heading("Deseos", "deseos")}
    <p class="lead">Lo que quieres y lo que pagarías. El precio visto lo apuntas tú: MangaDõ no vigila tiendas.</p>
    ${state.wishes.length ? html`<ul class="list" style="margin-top:20px">${state.wishes.map((w) => {
    const s = state.series.find((x) => x.id === w.series_id), hit = w.target_price != null && w.seen_price != null && w.seen_price <= w.target_price;
    return html`<li>${s && w.number != null && thumb(s, w.number, s.summary.owned.includes(w.number) ? "tienes" : "falta")}
        <button class="grow wish" data-do="wish-edit" data-id="${w.id}"><strong>${w.title}${w.number != null && ` ${w.number}`} <span class="edit-mark">${demoTag(w)} ${ICONS.pencil}</span></strong>
          <small>${w.seen_price != null ? html`Visto a ${euros(w.seen_price)}${w.seen_where && ` en ${w.seen_where}`}` : "Sin precio visto"}</small></button>
        <span class="price">${w.target_price != null && html`<small>quiero</small><br>${euros(w.target_price)}`}${hit && html`<br><span class="good">a tiro</span>`}</span></li>`;
  })}</ul>` : html`<p class="empty">Nada por ahora. También puedes tocar un hueco de una serie y mandarlo aquí.</p>`}`;
}

export function scan() {
  return html`<header class="top">${back("#/anadir", "Añadir")}<button class="link" id="light" data-do="scan-light" aria-pressed="false" hidden>Luz</button></header>
    ${heading("Escanear", "escanear")}
    <div class="two scanner"><div>
      ${scanGuide}
      <div class="eye" id="eye" hidden><video id="video" playsinline muted aria-label="Lo que ve la cámara"></video><i aria-hidden="true"></i></div>
      <p id="scan-says" role="status">Abriendo la cámara…</p>
      <button type="button" class="btn" id="scan-again" data-do="scan-camera" hidden>Abrir la cámara</button>
    </div><div class="read"><h2 id="scan-count">Escaneados</h2><ul class="scans" id="scans" aria-labelledby="scan-count"></ul>
      <div class="confirm" id="scan-save" hidden><button class="btn pink" data-do="scan-ok">Añadir</button></div></div>
    <div><h2>Si no lo lee</h2>
      <div class="row"><label class="btn">${ICONS.camera}Foto del código<input class="hidden" type="file" accept="image/*" capture="environment" data-change="scan-photo"></label></div>
      <form data-submit="scan-code" class="typed">${field("O escribe las 13 cifras", html`<input name="code" inputmode="numeric" autocomplete="off" maxlength="20" placeholder="978…" required>`)}<button class="btn">Buscar</button></form></div></div>
    <datalist id="titles"></datalist>`;
}

export function shop() {
  return html`<div class="shop"><header class="top">${back("#/", "Salir")}<a class="link" href="#/pendiente">Ver huecos</a></header>
    ${heading("Modo tienda", "tienda")}
    <label class="hidden" for="ask">Título y tomo o ISBN de 13 cifras</label>
    <input class="ask" id="ask" aria-controls="found" type="search" placeholder="Título, tomo o ISBN" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search">
    <p class="soft" id="scan-status" role="status">Pega el ISBN o fotografía las barras de frente.</p>
    <div class="hidden" id="shop-status" role="status"></div><div id="found" role="region" aria-label="Resultados de tienda"></div>
    <div class="shop-tools"><label class="btn pink">${ICONS.bars}Escanear código<input class="hidden" type="file" accept="image/*" capture="environment" data-change="barcode"></label>
      <button class="btn" data-do="shop-clear">Limpiar</button></div>
    </div>`;
}

/** Lo que va bajo el buscador de la tienda: respuesta, tomos de una serie o lista para elegir. */
export function shopResults(state, text, picked) {
  const isbn = byISBN(text, state.series);
  if (isbn?.invalid) return html`<div class="answer viene"><p>Comprueba el ISBN. Debe tener 13 cifras y empezar por 978 o 979.</p></div>`;
  if (isbn?.unknown) return html`<div class="answer viene"><p>ISBN sin asociar. Busca el título y el tomo para comprobar si lo tienes.</p>
    <button class="btn" data-do="shop-clear">Buscar por título</button></div>`;
  const { results, number } = isbn ? { results: [isbn.series], number: isbn.number } : search(text, state.series);
  const s = picked ? state.series.find((x) => x.id === picked.id) : results.length === 1 ? results[0] : null;
  const n = picked ? picked.n : number;
  if (s) return html`${n != null && answer(state, s, n)}${volumes(s)}`;
  const items = text.trim() ? results : [...state.series].sort((a, b) => b.summary.missing.length - a.summary.missing.length);
  if (!items.length && !text.trim()) return html`<p class="soft">Aún no has apuntado ninguna serie.</p>`;
  if (!items.length) return html`<div class="answer falta"><span class="big">No la tienes</span><p>«${text.trim()}» no está en tu colección.</p></div>`;
  return items.map((x) => html`<button class="pick" data-do="shop-pick" data-series="${x.id}" data-n="${number ?? ""}">${x.title}<small class="${x.summary.missing.length ? "lack" : ""}">${x.summary.missing.length ? `te faltan ${x.summary.missing.length}` : x.summary.owned.length ? "al día" : "ninguno"}</small>${ICONS.arrow}</button>`);
}

function volumes(s) {
  const { owned, missing, upcoming } = s.summary;
  const all = [...new Set([...owned, ...missing, ...upcoming, ...(s.kavita?.numbers || [])])].sort((a, b) => a - b);
  return html`<h2 style="margin-top:22px;font-size:30px">${s.title}</h2>
    ${missing.length > 0 && html`<p class="soft">Faltan en papel · ${ranges(missing)}</p>`}
    <div class="grid" role="group" aria-label="Tomos de ${s.title}">${all.map((n) => { const kind = owned.includes(n) ? "tienes" : upcoming.includes(n) ? "viene" : "falta"; return html`<button class="${kind}" data-do="shop-pick" data-series="${s.id}" data-n="${n}" aria-label="${s.title}, tomo ${n}, ${{ tienes: "lo tienes", viene: "no ha salido", falta: "te falta" }[kind]}">${n}</button>`; })}</div>
    <p class="key"><span><i></i>lo tienes</span><span><i class="falta"></i>te falta</span>${upcoming.length > 0 && html`<span><i class="viene"></i>no ha salido</span>`}</p>`;
}

function answer(state, s, n) {
  const volume = s.volumes.find(v => v.number === n);
  const says = verdict(s, n), date = volume?.release_date;
  const digital = s.kavita?.numbers.includes(n);
  const gap = n > 0 && s.summary.owned.some(x => x > n);
  const wish = state.wishes.find((w) => w.series_id === s.id && w.number === n && w.target_price != null);
  const buy = html`<button class="btn" data-do="own" data-series="${s.id}" data-n="${n}">Me lo llevo</button>`;
  if (says === "tienes") return html`<div class="answer"><span class="big">Lo tienes</span><p>${s.title} ${n}${volume?.borrower ? `. Prestado a ${volume.borrower}` : ""}</p>${thumb(s, n)}</div>`;
  if (says === "no-ha-salido") return html`<div class="answer viene"><span class="big">No ha salido</span><p>${s.title} ${n} está apuntado para el ${longDay(date)}</p>${buy}</div>`;
  return html`<div class="answer falta"><span class="big">Te falta${digital && " en papel"}</span><p>${digital && "Disponible en Kavita · "}${gap && "Hueco · "}${s.title} ${n}${wish && `. Lo querías por ${euros(wish.target_price)}`}</p>${s.covers?.[n] && thumb(s, n)}
    ${!digital && says === "falta-sin-datos" && html`<p style="font-size:16px">Tengo apuntados ${s.summary.published} publicados, así que no sé si el ${n} existe.</p>`}${buy}</div>`;
}

export function add(state, { text = "", chosen } = {}) {
  const { reads } = state.recognizer;
  const what = reads.includes("texto") ? "Leo los títulos y números de los lomos y los códigos de barras, aquí mismo, sin enviar la foto a nadie. Me equivoco a menudo: nada entra hasta que lo confirmas."
    : reads.length ? "Solo leo códigos de barras. Los lomos los escribes tú mirando la foto."
      : "Ahora mismo no hay reconocimiento activo: la foto te sirve de guía y tú escribes los tomos.";
  return html`${top("")}${heading("Añadir", "anadir")}
    <div class="two"><section class="finder" id="finder">${chosen === undefined ? finder(text) : form(chosen, text)}</section>
    <div class="lens"><h2>Con el código de barras</h2><p class="soft">Pasa los tomos por la cámara uno tras otro. Es lo que menos falla.</p>
      <p><a class="btn pink" href="#/escanear">${ICONS.bars}Escanear códigos</a></p>
      <h2>Con una foto</h2><p class="soft">${what}</p>
      <div class="row"><label class="btn">${ICONS.camera}Hacer foto<input class="hidden" type="file" accept="image/*" capture="environment" data-change="photo"></label>
      <label class="btn">Elegir una<input class="hidden" type="file" accept="image/*" data-change="photo"></label></div>
      ${state.photos.length > 0 && html`<ul class="list" style="margin-top:16px">${state.photos.map((p) => html`<li><a class="grow link" href="#/foto/${p.id}">Foto del ${day(p.created_at.slice(0, 10))} a las ${p.created_at.slice(11, 16)}, sin confirmar</a></li>`)}</ul>`}</div>
    </div>
    <datalist id="titles"></datalist>`;
}

export function proposal({ title = "", numbers = "", series_id = "", isbn = "", note = "", on = true, author = "" }) {
  return html`<div class="prop" data-series="${series_id}" data-isbn="${isbn}" data-author="${author}"><input type="checkbox" ${raw(on ? "checked" : "")} aria-label="Incluir ${title || "esta serie"}">
    <div>${field("Serie", html`<input name="title" list="titles" value="${title}" maxlength="200" autocomplete="off">`)}
      ${field(isbn ? "Tomo" : "Tomos", html`<input name="numbers" value="${numbers}" autocomplete="off" placeholder="${isbn ? "7" : "1-12, 14"}">`)}${note && html`<small>${note}</small>`}</div></div>`;
}

export function photo(state, shot, guided = false) {
  const { proposals, unknown_codes: codes, unknown_text: texts } = shot.result, reads = state.recognizer.reads;
  const rect = (box, kind, text) => html`<i class="${kind}" title="${text}" style="left:${box[0] * 100}%;top:${box[1] * 100}%;width:${(box[2] - box[0]) * 100}%;height:${(box[3] - box[1]) * 100}%"></i>`;
  const found = proposals.length + codes.length;
  return html`<header class="top">${guided ? back("#/inicio", "Primera balda") : html`${back("#/anadir", "Añadir")}<button class="link" data-do="photo-drop" data-id="${shot.id}">Descartar foto</button>`}</header>
    ${heading(found ? "¿Es esto?" : "No he reconocido nada", "escanear")}
    <p class="lead">${found ? "Corrige lo que haga falta. Solo se guarda lo marcado." : reads.length ? "Prueba con más luz, de frente y con menos lomos por foto. O escríbelos tú mirando la imagen." : "No hay reconocimiento activo. Escríbelos tú mirando la imagen."}</p>
    <div class="comparison"><div class="shot"><img src="/api/fotos/${shot.id}/imagen" alt="La foto que has subido">
      ${proposals.flatMap((p) => p.evidence.map((e) => rect(e.box, e.number != null && p.owned_already.includes(e.number) ? "mine" : "", e.text)))}
      ${codes.map((c) => rect(c.box, "", c.isbn))}${texts.map((t) => rect(t.box, "what", t.text))}</div>
    <div><div id="props">
      ${proposals.map((p) => {
    const unsure = p.evidence.filter(e => e.source === "ocr" && e.confidence < .85);
    const check = [...new Set(unsure.map(e => e.number).filter(n => p.numbers.includes(n)))].sort((a, b) => a - b);
    const notes = [unsure.length > 0 && `Lectura dudosa. Revisa el título${check.length ? " y los tomos " + ranges(check) : ""} antes de confirmar.`,
      `Leído en ${plural(p.evidence.length, "sitio", "sitios")}.`,
      p.unnumbered > 0 && `En ${plural(p.unnumbered, "lomo", "lomos")} no he visto el número: complétalo tú.`, p.owned_already.length > 0 && `Ya tenías: ${ranges(p.owned_already)}.`].filter(Boolean);
    return proposal({ ...p, series_id: p.series_id ?? "", numbers: ranges(p.numbers), note: notes.join(" "), on: p.numbers.length > 0 || p.unnumbered > 0, isbn: "" });
  })}
      ${codes.map((c) => proposal({ isbn: c.isbn, note: `Código ${c.isbn}. No lo conozco: dime qué es y la próxima vez lo sabré.` }))}
      ${!found && proposal({})}
    </div>
    <p style="margin-top:14px"><button class="btn" data-do="prop-add">Añadir otra serie</button></p>
    ${texts.length > 0 && html`<details style="margin-top:14px"><summary>Texto que no sé qué es (${texts.length})</summary><p class="soft">Toca uno para usarlo como título.</p>
      <div class="chips">${texts.map((t) => html`<button class="chip" style="font-weight:700" data-do="prop-add" data-title="${t.text}">${t.text}</button>`)}</div></details>`}
    <div class="confirm"><button class="btn pink" data-do="photo-ok" data-id="${shot.id}">Confirmar</button></div></div></div>
    <datalist id="titles"></datalist>`;
}

export function data(state) {
  const { stats: s } = state, theme = document.documentElement.dataset.theme || "";
  const bars = (items) => { const max = Math.max(1, ...items.map((i) => i.count)); return html`<ul class="bars">${items.map((i) => html`<li><span>${i.label}</span><span>${i.count}</span><i style="--v:${i.count / max}"></i></li>`)}</ul>`; };
  const top12 = Math.max(1, ...s.by_month.map((m) => m.count));
  return html`<header class="top">${back("#/", "Estantería")}</header>${heading("Tu colección en números", "datos")}
    <div class="sums"><div><b>${s.volumes}</b>tomos</div><div><b>${s.complete}</b>series completas</div><div>${s.missing ? html`<button data-do="gaps" aria-haspopup="dialog"><b>${s.missing}</b>huecos ${ICONS.down}</button>` : html`<b>0</b>huecos`}</div>
      <div><b>${euros(s.spent)}</b>${s.priced === s.volumes ? "gastado" : `en ${s.priced} de ${s.volumes} tomos con precio`}</div></div>
    <div class="report"><section><h2>Lectura</h2>${readingStats(readingSummary(state))}<a class="link" href="#/lectura">Sigue leyendo</a></section>
    ${s.volumes > 0 && html`<section><h2>Tomos que entraron cada mes</h2><ul class="months">${s.by_month.map((m) => html`<li title="${month(m.month)}: ${m.count}"><b>${m.count || ""}</b><i style="--v:${m.count / top12}"></i><span><span class="hidden">${month(m.month)}: ${m.count}</span><span aria-hidden="true">${month(m.month).slice(0, 3)}</span></span></li>`)}</ul>
      ${s.undated > 0 && html`<p class="soft">${plural(s.undated, "tomo", "tomos")} sin fecha no ${s.undated === 1 ? "sale" : "salen"} aquí.</p>`}</section>
    <section><h2>Por editorial</h2>${bars(s.by_publisher)}</section>`}
    <section><h2>Salud de la colección</h2><p class="soft">Huecos, préstamos viejos, posibles duplicados y copias.</p><a class="link" href="#/salud">Ver la salud</a></section>
    <section><h2>Kavita · digital</h2>
      <p class="soft">Usa un JSON de prueba de Kavita. Revisa antes de añadir. Tu colección en papel se conserva.</p>
      <label class="btn">Revisar archivo de Kavita<input type="file" class="hidden" accept=".json,application/json" data-change="kavita"></label>
      <div id="kavita-preview" aria-live="polite"></div></section>
    <section><h2>Ajustes</h2><div class="row" style="margin-top:12px">
      <label class="field">Luz<select data-change="theme">${[["", "Como el sistema"], ["claro", "Claro"], ["noche", "Noche"]].map(([v, t]) => html`<option value="${v}" ${raw(v === theme ? "selected" : "")}>${t}</option>`)}</select></label></div>
      <p class="row" style="margin-top:16px"><a class="btn" href="/api/exportar" download>Descargar mis datos</a>
      <label class="btn">Importar JSON<input type="file" class="hidden" accept=".json,application/json" data-change="restore"></label>${state.demo && html`<button class="btn" data-do="demo-clear">Quitar el ejemplo</button>`}</p>
      <p class="soft">Solo puedes importar en una colección vacía o con el ejemplo. Las fotos pendientes no van en el JSON.</p>
      ${state.backup && html`<p>Última copia local · ${state.backup.last?.replace("T", " ") || "pendiente"} (${state.backup.count} de ${state.backup.keep})</p>
      ${state.backup.error && html`<p role="alert">Falló la copia. ${state.backup.error}</p>`}`}</section></div>`;
}

const LOAN_DAYS = 30;

export function loans(state) {
  return state.series.flatMap(s => s.volumes.filter(v => v.lent_on).map(v => {
    const age = daysTo(state.today, v.lent_on);
    return { s, v, age, overdue: age >= LOAN_DAYS };
  })).sort((a, b) => b.age - a.age);
}

export function borrowed(state) {
  const items = loans(state);
  return html`${top(back("#/pendiente", "Pendiente"))}${heading("Prestados", items.length ? "pendiente" : "siesta")}
    <p class="lead">Te avisamos en Pendiente a partir de ${LOAN_DAYS} días.</p>
    ${items.length ? html`<ul class="list">${items.map(({ s, v, age, overdue }) => html`
      <li>${thumb(s, v.number)}<div class="grow" style="overflow-wrap:anywhere;min-width:0">
        <a href="#/serie/${s.id}"><strong>${s.title} · ${v.number}</strong></a>
        <small>${v.borrower} · ${longDay(v.lent_on)}</small>
        <strong class="${overdue ? "lack" : ""}">${overdue && "Revisar · "}${age ? plural(age, "día", "días") : "Hoy"}</strong></div>
        <button class="btn" data-do="return" aria-label="Devuelto, ${s.title} ${v.number}" data-series="${s.id}" data-n="${v.number}">Devuelto</button>
      </li>` )}</ul>` : html`<p class="empty">No tienes tomos prestados.</p><a class="link" href="#/">Ir al estante${ICONS.arrow}</a>`}`;
}

export function kavitaPreview(rows) {
  const count = rows.reduce((total, row) => total + row.add.length, 0);
  return html`<h3>Vista previa de Kavita</h3>
    <p>${count ? plural(count, "tomo digital nuevo", "tomos digitales nuevos") : "Nada nuevo que importar"}</p>
    <ul class="list">${rows.map(row => html`<li><div class="grow" style="overflow-wrap:anywhere;min-width:0">
      <strong>${row.name}</strong>
      ${row.reason ? html`<small>Omitida · ${row.reason}</small>` : html`
        <small>${row.target ? `Serie local · ${row.title}` : "Serie nueva"}</small>
        ${row.add.length > 0 && html`<small>Añadir en digital · ${ranges(row.add)}</small>`}
        ${row.existing.length > 0 && html`<small>Ya en digital · ${ranges(row.existing)}</small>`}`}
      ${row.ignored > 0 && html`<small>Duplicados o sin número válido · ${row.ignored}</small>`}
    </div></li>`)}</ul>
    <div class="row">${count > 0 && html`<button class="btn main" data-do="kavita-apply">Aplicar importación</button>`}
    <button class="btn" data-do="kavita-cancel">Cerrar vista previa</button></div>`;
}

function readingStats({ read, active, dated, recent }) {
  return html`<p class="lead">${plural(read, "tomo leído", "tomos leídos")} · ${active} en curso</p>
    ${dated > 0 && html`<p>${plural(recent, "tomo terminado", "tomos terminados")} en los últimos 30 días.</p>`}
    ${read > dated && html`<p class="soft">Sin fecha de fin · ${read - dated}. No cuentan para el ritmo.</p>`}`;
}

export function reading(state) {
  const stats = readingSummary(state);
  return html`${top(back("#/", "Estantería"))}${heading("Sigue leyendo", "lectura")}
    ${readingStats(stats)}
    ${stats.next.length ? html`<ul class="list">${stats.next.map(({ series, n, availability, started }) => html`
      <li>${thumb(series, n, series.summary.owned.includes(n) || series.kavita?.numbers.includes(n) ? "tienes" : series.summary.upcoming.includes(n) ? "viene" : "falta")}<div class="grow"><a href="#/serie/${series.id}/${n}"><strong>${series.title} · ${n}</strong></a>
        <small class="${availability === "Te falta" && "lack"}">${started ? "▶ Leyendo" : "Siguiente"} · ${availability}</small></div>
        <button class="btn" data-do="volume" data-series="${series.id}" data-n="${n}" aria-label="Abrir ${series.title}, tomo ${n}">Abrir</button></li>`)}</ul>`
      : html`<p class="empty">${stats.read ? "No hay más tomos pendientes conocidos en tus series empezadas." : "Toca un tomo en la estantería y marca Leyendo o Leído para empezar."}</p><a class="link" href="#/">Ir al estante${ICONS.arrow}</a>`}`;
}

export function first(state) {
  if (state.series.length || state.wishes.length) return html`${top("")}
    ${heading("Tu primera balda", "lectura")}<p class="lead">Ya hay datos. La guía no los sustituye.</p>
    <a class="link" href="#/salud">Revisar la colección</a>`;
  return html`${top(back("#/", "Salir"))}${heading("Tu primera balda", "lectura")}
    <p class="lead"><b class="step">1 de 3</b> · Elige una foto o una exportación de MangaDõ. Podrás revisar los huecos antes de guardar.</p>
    <section><h2>Una fila cada vez</h2><p>De frente, con luz difusa y todos los números visibles. Corrige los títulos y las cifras que falten.</p>
    <div class="row"><label class="btn pink">${ICONS.camera}Hacer foto<input class="hidden" type="file" accept="image/*" capture="environment" data-change="photo"></label>
    <label class="btn">Elegir foto<input class="hidden" type="file" accept="image/*" data-change="photo"></label></div>
    ${state.photos.map(p => html`<a class="link" href="#/foto/${p.id}/inicio">Retomar foto del ${p.created_at.replace("T"," ")}</a>`)}
    <p class="soft">La guía conserva la foto en el servidor para poder deshacer.</p></section>
    <section><h2>Desde un archivo</h2><label class="btn">Revisar JSON<input type="file" class="hidden" accept=".json,application/json" data-change="first"></label></section>`;
}

export function reviewFirst(plan) {
  return html`${heading("Revisa los huecos", "pendiente")}
    <p class="lead"><b class="step">2 de 3</b> · Comprueba los números con tu balda. No rellenamos los huecos. Aún no se ha guardado la colección.</p>
    <ul class="list">${plan.rows.map(r => html`<li><div class="grow"><strong>${r.title}</strong>
      <p>En papel · ${r.owned || "ninguno"}</p><p class="${r.missing && "lack"}">${r.missing ? "Faltan · " + r.missing : "Sin huecos conocidos"}</p>
      ${r.digital && html`<small>Digital · ${r.digital}</small>`}</div></li>`)}</ul>
    <p>${plural(plan.wishes,"deseo","deseos")}</p>
    <div class="row"><button class="btn" data-do="first-back">Volver a corregir</button>
    <button class="btn main" data-do="first-save">Confirmar y hacer copia</button></div>`;
}

function backupControls(state) {
  return html`<p role="status">${state.backup.error || !state.backup.last ? "Copia local pendiente. Reintenta antes de seguir." : "Última copia local · " + state.backup.last.replace("T", " ")}</p>
    <div class="row"><button class="btn" data-do="backup-now">Hacer copia local</button>
    <a class="btn" href="/api/exportar" download>Descargar JSON</a></div>
    ${state.can_undo_start && html`<button class="link" data-do="first-undo">Deshacer primera carga</button>`}`;
}

export function completeFirst(state) {
  if (!state.can_undo_start) return first(state);
  return html`${top("")}${heading("Primera balda guardada", "lectura")}<p class="lead"><b class="step">3 de 3</b> · Comprueba la copia</p>
    ${backupControls(state)}<p>Guarda el JSON en otro dispositivo. Tras las 04:00 comprueba también la copia de pocketpanel en OMV.</p>
    <p class="soft">Puedes deshacer mientras no cambies la colección.</p>
    <a class="link" href="#/salud">Revisar la salud de la colección</a>`;
}

export function healthReport(state) {
  const gaps = [], names = new Map();
  for (const s of state.series) {
    if (s.summary.missing.length) gaps.push(s);
    for (const title of [s.title, ...(s.alt || [])]) {
      const key = plain(title).replace(/ (?:edicion )?(?:deluxe|integral|kanzenban|coleccionista|especial)$/, "").replaceAll(" ", "");
      if (!key) continue;
      if (!names.has(key)) names.set(key, new Set());
      names.get(key).add(s);
    }
  }
  const duplicates = new Map();
  for (const group of names.values()) if (group.size > 1) {
    duplicates.set([...group].map(s => s.id).join(","), [...group]);
  }
  return { gaps, overdue: loans(state).filter(x => x.overdue), duplicates: [...duplicates.values()] };
}

export function health(state) {
  const { gaps, overdue, duplicates } = healthReport(state);
  const link = s => html`<a href="#/serie/${s.id}"><strong>${s.title}</strong></a>`;
  const list = rows => rows.length ? html`<ul class="list">${rows}</ul>` : html`<p class="soft">Sin incidencias.</p>`;
  return html`${top(back("#/datos", "Datos"))}${heading("Salud de la colección", "datos")}
    <div class="report"><section><h2>Series con huecos · ${gaps.length}</h2>
    ${list(gaps.map(s => html`<li><div class="grow">${link(s)}<p class="lack">Faltan · ${ranges(s.summary.missing)}</p></div>
      <button class="btn" data-do="volume" data-series="${s.id}" data-n="${s.summary.missing[0]}" aria-label="Revisar ${s.title} ${s.summary.missing[0]}">Revisar ${s.summary.missing[0]}</button></li>`))}</section>
    <section><h2>Préstamos de ${LOAN_DAYS} días o más · ${overdue.length}</h2>
    ${list(overdue.map(({s,v,age}) => html`<li><div class="grow">${link(s)}<p>Tomo ${v.number} · ${v.borrower} · ${age} días</p></div>
      <button class="btn" data-do="volume" data-series="${s.id}" data-n="${v.number}" aria-label="Ver préstamo de ${s.title} ${v.number}">Ver préstamo</button></li>`))}</section>
    <section><h2>Posibles duplicados · ${duplicates.length}</h2>
    <p class="soft">Coinciden títulos o alias. Revisa las ediciones antes de cambiar nada.</p>
    ${list(duplicates.map(group => html`<li><div class="grow">${group.map(s => html`<p>${link(s)} ${s.publisher}</p>`)}</div></li>`))}</section>
    <section><h2>Copias</h2>${backupControls(state)}</section></div>`;
}
