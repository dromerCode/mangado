// Las pantallas. Cada una recibe el estado y devuelve HTML; no guardan nada.
import { day, daysTo, euros, html, longDay, month, plural, ranges, raw } from "./lib.js";
import { ICONS, demoTag, field, run, spine } from "./parts.js";
import { readingSummary } from "./reading.js";
import { byISBN } from "./isbn.js";
import { plain, search, verdict } from "./search.js";
import { COLORS, FONTS, lookOf } from "./spine.js";

const top = (extra) => html`<header class="top"><a class="brand" href="#/">MangaDõ</a>${extra}</header>`;
const back = (href, label) => html`<a class="link" href="${href}">${ICONS.back}${label}</a>`;
const STATUS = { abierta: "Sigue saliendo", completa: "Terminada", pausada: "En pausa" };

const size = (items) => items.reduce((n, s) => n + s.summary.owned.length, 0);
/** Los sitios con más tomos primero; lo que no tiene sitio, al final. */
function byPlace(series) {
  const places = new Map();
  for (const s of series) if (s.summary.owned.length) {
    if (!places.has(s.location)) places.set(s.location, []);
    places.get(s.location).push(s);
  }
  return [...places].sort(([a, x], [b, y]) => !a - !b || size(y) - size(x) || a.localeCompare(b));
}

// Páginas por espacio ocupado, sin partir una serie entre dos páginas.
export function shelfPages(series) {
  const pages = [[]];
  let used = 0;
  for (const s of series) {
    const owned = s.summary.owned;
    const width = owned.length ? owned.at(-1) - owned[0] + 1 : 1;
    if (used && used + width > 200) { pages.push([]); used = 0; }
    pages.at(-1).push(s);
    used += width;
  }
  return pages;
}

export function home(state, page) {
  const { stats, series } = state;
  if (!series.length) return html`${top(html`<a class="link" href="#/datos">Datos</a>`)}
    <h1>La estantería está vacía</h1>
    <p class="lead">Hazle una foto a la tuya o apunta la primera serie a mano.</p>
    <p class="row" style="margin-top:22px">${!state.wishes.length && html`<a class="btn pink" href="#/inicio">Primera balda</a>`}<a class="btn" href="#/anadir">Añadir a mano</a><button class="btn" data-do="demo-load">Ver con datos de ejemplo</button></p>`;
  const ordered = byPlace(series).flatMap(([, items]) => items).concat(series.filter(s => !s.summary.owned.length));
  const pages = shelfPages(ordered);
  const current = Math.min(pages.length, Math.max(1, parseInt(page, 10) || 1));
  const visible = pages[current - 1];
  const none = visible.filter(s => !s.summary.owned.length);
  const pager = pages.length > 1 && html`<div class="row pager" role="group" aria-label="Páginas de la estantería">
    ${current > 1 && html`<a class="btn" href="#/estante/${current - 1}">Anterior</a>`}
    <span>Página ${current} de ${pages.length}</span>
    ${current < pages.length && html`<a class="btn" href="#/estante/${current + 1}">Siguiente</a>`}
    <a class="link" href="#/tienda">Buscar en toda la colección</a></div>`;
  return html`${top(html`<a class="link" href="#/datos">Datos</a>`)}
    <h1>${plural(stats.volumes, "tomo", "tomos")} en ${plural(stats.series, "serie", "series")}</h1>
    <p class="lead">${stats.missing ? html`Para ponerte al día te faltan <a href="#/pendiente">${plural(stats.missing, "tomo", "tomos")}</a>.` : "No te falta ninguno. Disfrútalo mientras dure."}</p>
    <p class="row"><a class="btn" href="#/lectura">Sigue leyendo</a><a class="link" href="#/salud">Salud</a></p>
    ${readingKey}
    ${state.demo && html`<div class="sample"><span>Hay datos inventados de ejemplo</span><button class="link" data-do="demo-clear">Quitarlos</button></div>`}
    ${pager}
    ${byPlace(visible).map(([place, items]) => html`<section aria-label="${place || "Sin sitio"}">
      <div class="place"><h2>${place || "Sin sitio apuntado"}</h2><small>${plural(size(items), "tomo", "tomos")}</small></div>
      <div class="shelf">${items.map((s) => html`<div class="run" role="group" aria-label="${s.title}, usa las flechas para cambiar de tomo">${run(s, 158)}</div>`)}</div>
      <div class="names">${items.map((s) => html`<a href="#/serie/${s.id}" aria-label="${s.title}, en papel ${ranges(s.summary.owned)}${s.summary.missing.length ? `, faltan ${ranges(s.summary.missing)}` : ""}"><b>${s.title}</b> ${ranges(s.summary.owned)}</a>`)}</div>
    </section>`)}
    ${none.length > 0 && html`<section><h2>Sin tomos en papel</h2><div class="names">${none.map((s) => html`<a href="#/serie/${s.id}"><b>${s.title}</b>${s.kavita && ` · Digital ${ranges(s.kavita.numbers)}`}</a>`)}</div></section>`}
    ${pager}`;
}

export function series(state, id) {
  const s = state.series.find((x) => x.id === Number(id));
  if (!s) return html`${top("")}<h1>Esa serie no está</h1><p class="lead"><a href="#/">Volver a la estantería</a></p>`;
  const { owned, missing, upcoming, published } = s.summary, look = lookOf(s);
  const dates = Object.fromEntries(s.volumes.map((v) => [v.number, v.release_date]));
  const all = [...new Set([...owned, ...missing, ...upcoming, ...(s.kavita?.numbers || [])])].sort((a, b) => a - b);
  const unit = all.length > 30 ? 26 : 32;
  const paid = s.volumes.filter((v) => v.owned && v.price != null);
  return html`<div class="hero" style="--bg:${COLORS[look.color][0]};--font:'${raw(FONTS[look.font])}'">
      <header class="top">${back("#/", "Estantería")}<button class="link" data-do="edit" data-series="${s.id}">Editar</button></header>
      <h1>${s.title}</h1>
      <p class="lead">${s.author}${s.author && s.publisher && ", "}${s.publisher} ${demoTag(s)}</p>
      <div class="shelf" role="group" aria-label="Tomos de ${s.title}">${all.map((n) => spine(s, n, { unit, height: 184, state: owned.includes(n) ? "tienes" : upcoming.includes(n) ? "viene" : "falta", note: upcoming.includes(n) ? day(dates[n]) : "" }))}</div>
    </div>
    <div class="obi"><span>${missing.length ? html`Te ${missing.length === 1 ? "falta el" : "faltan"} ${ranges(missing)}` : s.summary.complete ? "Colección completa" : owned.length ? "Estás al día" : "Aún no tienes ninguno en papel"}${upcoming.length > 0 && html`. El ${upcoming[0]} sale el ${day(dates[upcoming[0]])}`}</span></div>
    ${readingKey}
    <a class="link" href="#/lectura">Sigue leyendo</a>
    ${s.volumes.some(v => v.lent_on) && html`<p><a href="#/prestados">Prestados · ${ranges(s.volumes.filter(v => v.lent_on).map(v => v.number))}</a></p>`}
    <form data-submit="numbers" data-series="${s.id}" style="margin-top:16px;grid-template-columns:1fr auto;align-items:end">
      ${field("Añadir varios de golpe", html`<input name="numbers" placeholder="1-12, 14" autocomplete="off" required>`)}<button class="btn main">Los tengo</button></form>
    <p class="row" style="margin-top:14px"><button class="btn" data-do="announce" data-series="${s.id}" data-n="${Math.max(published, ...upcoming) + 1}">Apuntar próximo tomo</button></p>
    <dl class="facts">
      ${s.kavita && html`<div><dt>Digital · Kavita</dt><dd>${ranges(s.kavita.numbers)}</dd></div>`}
      <div><dt>Dónde está</dt><dd>${s.location || "Sin apuntar"}</dd></div>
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
  const mini = (s, n, kind) => html`<div class="mini">${spine(s, n, { unit: 22, height: 74, state: kind, link: true })}</div>`;
  return html`${top("")}<h1>Pendiente</h1>
    <p class="row"><a class="btn" href="#/prestados">Prestados · ${items.length}</a></p>
    ${late > 0 && html`<div class="obi"><a href="#/prestados">Revisa ${plural(late, "préstamo", "préstamos")} de ${LOAN_DAYS} días o más</a></div>`}
    ${state.notices.length > 0 && html`<div class="obi notices">${state.notices.map((n) => html`<div><span>Ya ha salido ${n.title} ${n.number}</span><span class="row" style="gap:18px">
      <button class="link" data-do="own" aria-label="Lo tengo, ${n.title} ${n.number}" data-series="${n.series_id}" data-n="${n.number}">Lo tengo</button>
      <button class="link" data-do="dismiss" aria-label="Quitar aviso de ${n.title} ${n.number}" data-series="${n.series_id}" data-n="${n.number}">Quitar aviso</button></span></div>`)}</div>`}
    <div class="two"><section><h2>Próximos</h2>
      ${upcoming.length ? [...months].map(([name, items]) => html`<h3 class="soft" style="margin-top:16px;font-size:16px">${name}</h3><ul class="list">${items.map(({ s, v }) => html`<li>${mini(s, v.number, "viene")}
        <a class="grow" href="#/serie/${s.id}"><strong>${s.title} ${v.number}</strong><small>${longDay(v.release_date)}</small></a><span class="price">${when(v.release_date)}</span></li>`)}</ul>`)
    : html`<p class="empty">Nada anunciado. Entra en una serie y usa «Apuntar próximo tomo» para que te avise cuando salga.</p>`}</section>
    <section aria-labelledby="gaps-title"><h2 id="gaps-title">Huecos</h2>
      ${gaps.length ? html`<ul class="list">${gaps.map((s) => html`<li><div class="grow"><a href="#/serie/${s.id}"><strong>${s.title}</strong></a>
        <div class="chips">${s.summary.missing.slice(0, 12).map((n) => html`<button class="chip" data-do="volume" data-series="${s.id}" data-n="${n}" aria-label="${s.title}, tomo ${n}, te falta">${n}</button>`)}
        ${s.summary.missing.length > 12 && html`<a class="link" href="#/serie/${s.id}">y ${s.summary.missing.length - 12} más</a>`}</div></div></li>`)}</ul>`
    : html`<p class="empty">Ni un hueco en la estantería.</p>`}</section></div>`;
}

export function wishes(state) {
  return html`${top(html`<button class="btn" data-do="wish-new">Apuntar deseo</button>`)}<h1>Deseos</h1>
    <p class="lead">Lo que quieres y lo que pagarías. El precio visto lo apuntas tú: MangaDõ no vigila tiendas.</p>
    ${state.wishes.length ? html`<ul class="list" style="margin-top:20px">${state.wishes.map((w) => {
    const s = state.series.find((x) => x.id === w.series_id), hit = w.target_price != null && w.seen_price != null && w.seen_price <= w.target_price;
    return html`<li>${s && w.number != null && html`<div class="mini">${spine(s, w.number, { unit: 22, height: 74, link: true })}</div>`}
        <button class="grow" style="text-align:left" data-do="wish-edit" data-id="${w.id}"><strong>${w.title}${w.number != null && ` ${w.number}`} ${demoTag(w)}</strong>
          <small>${w.seen_price != null ? html`Visto a ${euros(w.seen_price)}${w.seen_where && ` en ${w.seen_where}`}` : "Sin precio visto"}</small></button>
        <span class="price">${w.target_price != null && html`<small>quiero</small><br>${euros(w.target_price)}`}${hit && html`<br><span class="good">a tiro</span>`}</span></li>`;
  })}</ul>` : html`<p class="empty">Nada por ahora. También puedes tocar un hueco de una serie y mandarlo aquí.</p>`}`;
}

export function shop() {
  return html`<div class="shop"><h1 class="hidden">Modo tienda</h1><header class="top">${back("#/", "Salir")}<a class="link" href="#/pendiente">Ver huecos</a></header>
    <label class="hidden" for="ask">Título y tomo o ISBN de 13 cifras</label>
    <input class="ask" id="ask" aria-controls="found" type="search" placeholder="Título, tomo o ISBN" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search">
    <p class="soft" id="scan-status" role="status">Pega el ISBN o fotografía las barras de frente.</p>
    <div class="hidden" id="shop-status" role="status"></div><div id="found" role="region" aria-label="Resultados de tienda"></div>
    <div class="shop-tools"><label class="btn pink">Escanear código<input class="hidden" type="file" accept="image/*" capture="environment" data-change="barcode"></label>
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
  if (!items.length) return html`<div class="answer falta"><span class="big">No la tienes</span><p>«${text.trim()}» no está en tu colección.</p></div>`;
  return items.map((x) => html`<button class="pick" data-do="shop-pick" data-series="${x.id}" data-n="${number ?? ""}">${x.title}<small>${x.summary.missing.length ? `te faltan ${x.summary.missing.length}` : x.summary.owned.length ? "al día" : "ninguno"}</small></button>`);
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
  if (says === "tienes") return html`<div class="answer"><span class="big">Lo tienes</span><p>${s.title} ${n}${volume?.borrower ? `. Prestado a ${volume.borrower}` : s.location && `. Está en: ${s.location}`}</p></div>`;
  if (says === "no-ha-salido") return html`<div class="answer viene"><span class="big">No ha salido</span><p>${s.title} ${n} está apuntado para el ${longDay(date)}</p>${buy}</div>`;
  return html`<div class="answer falta"><span class="big">Te falta${digital && " en papel"}</span><p>${digital && "Disponible en Kavita · "}${gap && "Hueco · "}${s.title} ${n}${wish && `. Lo querías por ${euros(wish.target_price)}`}</p>
    ${!digital && says === "falta-sin-datos" && html`<p style="font-size:16px">Tengo apuntados ${s.summary.published} publicados, así que no sé si el ${n} existe.</p>`}${buy}</div>`;
}

export function add(state) {
  const { reads } = state.recognizer, places = [...new Set(state.series.map((s) => s.location).filter(Boolean))];
  const what = reads.includes("texto") ? "Leo los títulos y números de los lomos y los códigos de barras, aquí mismo, sin enviar la foto a nadie. Me equivoco a menudo: nada entra hasta que lo confirmas."
    : reads.length ? "Solo leo códigos de barras. Los lomos los escribes tú mirando la foto."
      : "Ahora mismo no hay reconocimiento activo: la foto te sirve de guía y tú escribes los tomos.";
  return html`${top("")}<h1>Añadir</h1>
    <div class="two"><div class="lens"><h2>Con una foto</h2><p class="soft">${what}</p>
      <div class="row"><label class="btn pink">${ICONS.camera}Hacer foto<input class="hidden" type="file" accept="image/*" capture="environment" data-change="photo"></label>
      <label class="btn">Elegir una<input class="hidden" type="file" accept="image/*" data-change="photo"></label></div>
      ${state.photos.length > 0 && html`<ul class="list" style="margin-top:16px">${state.photos.map((p) => html`<li><a class="grow link" href="#/foto/${p.id}">Foto del ${day(p.created_at.slice(0, 10))} a las ${p.created_at.slice(11, 16)}, sin confirmar</a></li>`)}</ul>`}</div>
    <section><h2>A mano</h2><form data-submit="series" style="margin-top:14px">
      ${field("Serie", html`<input name="title" list="titles" required maxlength="200" autocomplete="off" placeholder="Título">`)}
      ${field("Tomos que tienes", html`<input name="numbers" autocomplete="off" placeholder="1-12, 14">`, "Vacío si aún no tienes ninguno")}
      <div class="pair">${field("Cuántos hay publicados", html`<input name="published" type="number" inputmode="numeric" min="0" max="999">`)}
      ${field("Dónde está", html`<input name="location" list="places" maxlength="100" autocomplete="off" placeholder="Salón">`)}</div>
      <details><summary>Más datos</summary><div class="pair">${field("Editorial", html`<input name="publisher" maxlength="100">`)}${field("Autor", html`<input name="author" maxlength="200">`)}
        ${field("La serie", html`<select name="status">${Object.entries(STATUS).map(([k, v]) => html`<option value="${k}">${v}</option>`)}</select>`)}</div></details>
      <button class="btn main">Guardar serie</button></form></section></div>
    <datalist id="titles"></datalist><datalist id="places">${places.map((p) => html`<option value="${p}">`)}</datalist>`;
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
  const places = [...new Set(state.series.map((s) => s.location).filter(Boolean))];
  return html`<header class="top">${guided ? back("#/inicio", "Primera balda") : html`${back("#/anadir", "Añadir")}<button class="link" data-do="photo-drop" data-id="${shot.id}">Descartar foto</button>`}</header>
    <h1>${found ? "¿Es esto?" : "No he reconocido nada"}</h1>
    <p class="lead">${found ? "Corrige lo que haga falta. Solo se guarda lo marcado." : reads.length ? "Prueba con más luz, de frente y con menos lomos por foto. O escríbelos tú mirando la imagen." : "No hay reconocimiento activo. Escríbelos tú mirando la imagen."}</p>
    <div class="shot"><img src="/api/fotos/${shot.id}/imagen" alt="La foto que has subido">
      ${proposals.flatMap((p) => p.evidence.map((e) => rect(e.box, e.number != null && p.owned_already.includes(e.number) ? "mine" : "", e.text)))}
      ${codes.map((c) => rect(c.box, "", c.isbn))}${texts.map((t) => rect(t.box, "what", t.text))}</div>
    <div id="props">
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
    <div style="margin-top:20px">${field("Dónde están (para las series nuevas)", html`<input id="place" list="places" maxlength="100" autocomplete="off" placeholder="Salón">`)}</div>
    <div class="confirm"><button class="btn pink" data-do="photo-ok" data-id="${shot.id}">Confirmar</button></div>
    <datalist id="titles"></datalist><datalist id="places">${places.map((p) => html`<option value="${p}">`)}</datalist>`;
}

export function data(state) {
  const { stats: s } = state, theme = document.documentElement.dataset.theme || "";
  const bars = (items) => { const max = Math.max(1, ...items.map((i) => i.count)); return html`<ul class="bars">${items.map((i) => html`<li><span>${i.label}</span><span>${i.count}</span><i style="--v:${i.count / max}"></i></li>`)}</ul>`; };
  const top12 = Math.max(1, ...s.by_month.map((m) => m.count));
  return html`<header class="top">${back("#/", "Estantería")}</header><h1>Tu colección en números</h1>
    <div class="sums"><div><b>${s.volumes}</b>tomos</div><div><b>${s.complete}</b>series completas</div><div><b>${s.missing}</b>huecos</div>
      <div><b>${euros(s.spent)}</b>${s.priced === s.volumes ? "gastado" : `en ${s.priced} de ${s.volumes} tomos con precio`}</div></div>
    <section><h2>Lectura</h2>${readingStats(readingSummary(state))}<a class="link" href="#/lectura">Sigue leyendo</a></section>
    ${s.volumes > 0 && html`<section><h2>Tomos que entraron cada mes</h2><ul class="months">${s.by_month.map((m) => html`<li title="${month(m.month)}: ${m.count}"><b>${m.count || ""}</b><i style="--v:${m.count / top12}"></i><span><span class="hidden">${month(m.month)}: ${m.count}</span><span aria-hidden="true" style="border:0">${month(m.month)[0]}</span></span></li>`)}</ul>
      ${s.undated > 0 && html`<p class="soft">${plural(s.undated, "tomo", "tomos")} sin fecha no ${s.undated === 1 ? "sale" : "salen"} aquí.</p>`}</section>
    <div class="two"><section><h2>Por editorial</h2>${bars(s.by_publisher)}</section><section><h2>Por sitio</h2>${bars(s.by_location)}</section></div>`}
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
      ${state.backup.error && html`<p role="alert">Falló la copia. ${state.backup.error}</p>`}`}</section>`;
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
  return html`${top(back("#/pendiente", "Pendiente"))}<h1>Prestados</h1>
    <p class="lead">Te avisamos en Pendiente a partir de ${LOAN_DAYS} días.</p>
    ${items.length ? html`<ul class="list">${items.map(({ s, v, age, overdue }) => html`
      <li><div class="grow" style="overflow-wrap:anywhere;min-width:0">
        <a href="#/serie/${s.id}"><strong>${s.title} · ${v.number}</strong></a>
        <small>${v.borrower} · ${longDay(v.lent_on)}</small>
        <strong>${overdue && "Revisar · "}${age ? plural(age, "día", "días") : "Hoy"}</strong></div>
        <button class="btn" data-do="return" aria-label="Devuelto, ${s.title} ${v.number}" data-series="${s.id}" data-n="${v.number}">Devuelto</button>
      </li>` )}</ul>` : html`<p class="empty">No tienes tomos prestados.</p>`}`;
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

const readingKey = html`<p class="soft read-key">Toca un tomo para marcarlo. ○ Sin leer · ▶ Leyendo · ✓ Leído</p>`;

function readingStats({ read, active, dated, recent }) {
  return html`<p class="lead">${plural(read, "tomo leído", "tomos leídos")} · ${active} en curso</p>
    ${dated > 0 && html`<p>${plural(recent, "tomo terminado", "tomos terminados")} en los últimos 30 días.</p>`}
    ${read > dated && html`<p class="soft">Sin fecha de fin · ${read - dated}. No cuentan para el ritmo.</p>`}`;
}

export function reading(state) {
  const stats = readingSummary(state);
  return html`${top(back("#/", "Estantería"))}<h1>Sigue leyendo</h1>
    ${readingStats(stats)}
    ${stats.next.length ? html`<ul class="list">${stats.next.map(({ series, n, availability, started }) => html`
      <li><div class="grow"><a href="#/serie/${series.id}"><strong>${series.title} · ${n}</strong></a>
        <small>${started ? "▶ Leyendo" : "Siguiente"} · ${availability}</small></div>
        <button class="btn" data-do="volume" data-series="${series.id}" data-n="${n}" aria-label="Abrir ${series.title}, tomo ${n}">Abrir</button></li>`)}</ul>`
      : html`<p class="empty">${stats.read ? "No hay más tomos pendientes conocidos en tus series empezadas." : "Toca un tomo en la estantería y marca Leyendo o Leído para empezar."}</p>`}`;
}

export function first(state) {
  if (state.series.length || state.wishes.length) return html`${top("")}
    <h1>Tu primera balda</h1><p class="lead">Ya hay datos. La guía no los sustituye.</p>
    <a class="link" href="#/salud">Revisar la colección</a>`;
  return html`${top(back("#/", "Salir"))}<h1>Tu primera balda</h1>
    <p class="lead">1 de 3 · Elige una foto o una exportación de MangaDõ. Podrás revisar los huecos antes de guardar.</p>
    <section><h2>Una fila cada vez</h2><p>De frente, con luz difusa y todos los números visibles. Corrige los títulos y las cifras que falten.</p>
    <div class="row"><label class="btn pink">Hacer foto<input class="hidden" type="file" accept="image/*" capture="environment" data-change="photo"></label>
    <label class="btn">Elegir foto<input class="hidden" type="file" accept="image/*" data-change="photo"></label></div>
    ${state.photos.map(p => html`<a class="link" href="#/foto/${p.id}/inicio">Retomar foto del ${p.created_at.replace("T"," ")}</a>`)}
    <p class="soft">La guía conserva la foto en el servidor para poder deshacer.</p></section>
    <section><h2>Desde un archivo</h2><label class="btn">Revisar JSON<input type="file" class="hidden" accept=".json,application/json" data-change="first"></label></section>`;
}

export function reviewFirst(plan) {
  return html`<h1 tabindex="-1">Revisa los huecos</h1>
    <p class="lead">2 de 3 · Comprueba los números con tu balda. No rellenamos los huecos. Aún no se ha guardado la colección.</p>
    <ul class="list">${plan.rows.map(r => html`<li><div class="grow"><strong>${r.title}</strong>
      <p>En papel · ${r.owned || "ninguno"}</p><p>${r.missing ? "Faltan · " + r.missing : "Sin huecos conocidos"}</p>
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
  return html`${top("")}<h1>Primera balda guardada</h1><p class="lead">3 de 3 · Comprueba la copia</p>
    ${backupControls(state)}<p>Guarda el JSON en otro dispositivo. Tras las 04:00 comprueba también la copia de pocketpanel en OMV.</p>
    <p class="soft">Puedes deshacer mientras no cambies la colección.</p>
    <a class="link" href="#/salud">Revisar la salud de la colección</a>`;
}

export function healthReport(state) {
  const gaps = [], places = [], names = new Map();
  for (const s of state.series) {
    if (s.summary.missing.length) gaps.push(s);
    if (s.summary.owned.length && !s.location?.trim()) places.push(s);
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
  return { gaps, places, overdue: loans(state).filter(x => x.overdue), duplicates: [...duplicates.values()] };
}

export function health(state) {
  const { gaps, places, overdue, duplicates } = healthReport(state);
  const link = s => html`<a href="#/serie/${s.id}"><strong>${s.title}</strong></a>`;
  const list = rows => rows.length ? html`<ul class="list">${rows}</ul>` : html`<p class="soft">Sin incidencias.</p>`;
  return html`${top(back("#/", "Estantería"))}<h1>Salud de la colección</h1>
    <section><h2>Series con huecos · ${gaps.length}</h2>
    ${list(gaps.map(s => html`<li><div class="grow">${link(s)}<p>Faltan · ${ranges(s.summary.missing)}</p></div>
      <button class="btn" data-do="volume" data-series="${s.id}" data-n="${s.summary.missing[0]}" aria-label="Revisar ${s.title} ${s.summary.missing[0]}">Revisar ${s.summary.missing[0]}</button></li>`))}</section>
    <section><h2>Tomos sin ubicación · ${size(places)}</h2>
    ${list(places.map(s => html`<li><div class="grow">${link(s)}<p>${ranges(s.summary.owned)}</p></div>
      <button class="btn" data-do="edit" data-series="${s.id}" aria-label="Ubicar ${s.title}">Ubicar</button></li>`))}</section>
    <section><h2>Préstamos de ${LOAN_DAYS} días o más · ${overdue.length}</h2>
    ${list(overdue.map(({s,v,age}) => html`<li><div class="grow">${link(s)}<p>Tomo ${v.number} · ${v.borrower} · ${age} días</p></div>
      <button class="btn" data-do="volume" data-series="${s.id}" data-n="${v.number}" aria-label="Ver préstamo de ${s.title} ${v.number}">Ver préstamo</button></li>`))}</section>
    <section><h2>Posibles duplicados · ${duplicates.length}</h2>
    <p class="soft">Coinciden títulos o alias. Revisa las ediciones antes de cambiar nada.</p>
    ${list(duplicates.map(group => html`<li><div class="grow">${group.map(s => html`<p>${link(s)} ${s.publisher}</p>`)}</div></li>`))}</section>
    <section><h2>Copias</h2>${backupControls(state)}</section>`;
}
