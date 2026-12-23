// Hojas que suben desde abajo: un tomo, editar serie, un deseo.
import { labels } from "./reading.js";
import { html, longDay, raw } from "./lib.js";
import { cat } from "./cat.js";
import { ICONS, field } from "./parts.js";
import { COLORS, FONTS, MOTIFS, artwork, lookOf } from "./spine.js";

const sheet = document.getElementById("sheet");
export const close = () => sheet.open && sheet.close();
sheet.addEventListener("click", (e) => { if (e.target === sheet) close(); });

function open(title, body) {
  sheet.innerHTML = html`<div class="head"><h2 id="sheet-title">${title}</h2><button type="button" class="x" autofocus data-do="close" aria-label="Cerrar">${ICONS.close}</button></div><p role="alert" id="sheet-error"></p>${body}`;
  sheet.setAttribute("aria-labelledby", "sheet-title");
  if (!sheet.open) sheet.showModal();
  else sheet.querySelector(".x").focus();
  sheet.scrollTop = 0;
}
const checked = (on) => raw(on ? "checked" : "");

export function volume(s, n, announce = false, today) {
  const v = s.volumes.find((x) => x.number === n) || {}, ids = html`data-series="${s.id}" data-n="${n}"`;
  if (announce) return open(`Próximo tomo de ${s.title}`, html`<form data-submit="announce" data-series="${s.id}"><div class="pair">
    ${field("Tomo", html`<input name="n" type="number" inputmode="numeric" min="0" max="999" required value="${n}">`)}${field("Sale el", html`<input name="release_date" type="date" required>`)}</div>
    <button class="btn main">Apuntar</button></form>`);
  const available = v.owned || s.kavita?.numbers.includes(n);
  const progress = v.progress || "sin_leer";
  const reading = available || progress !== "sin_leer" ? html`
    <fieldset class="read-controls"><legend>Lectura${!v.owned && available && " · Kavita"}</legend>
      <div class="row">${Object.keys(labels).map(key => html`
        <button type="button" class="btn" data-do="read" ${ids} data-progress="${key}"
          aria-pressed="${String(progress === key)}" ${raw(!available && key !== "sin_leer" ? "disabled" : "")}>
          ${ICONS[key]}${labels[key]}</button>`)}</div>
      ${available && field("Fin de lectura · opcional, se guarda al pulsar Leído", html`<input type="date" name="finished_on" max="${today}" value="${progress === "leido" ? v.finished_on || "" : today}">`)}
    </fieldset>` : "";
  if (v.owned) return open(`${s.title} ${n}`, html`${reading}<p class="soft">Lo tienes${v.acquired_on && ` desde el ${longDay(v.acquired_on)}`}.</p>
    ${v.borrower ? html`<p style="overflow-wrap:anywhere">Prestado a ${v.borrower} desde el ${longDay(v.lent_on)}</p>
      <button class="btn pink" data-do="return" ${ids}>Devuelto</button>` : html`
      <form data-submit="lend" ${ids}>
        ${field("Prestar a", html`<input name="borrower" maxlength="100" required placeholder="Nombre o apodo">`)}
        ${field("Fecha del préstamo", html`<input type="date" name="lent_on" value="${today}" max="${today}" required>`)}
        <button class="btn pink">Prestar</button></form>`}
    <form data-submit="volume" ${ids}><div class="pair">${field("Lo que costó", html`<input name="price" inputmode="decimal" value="${v.price ?? ""}" placeholder="9,50">`)}
    ${field("Desde cuándo", html`<input name="acquired_on" type="date" value="${v.acquired_on || ""}">`)}</div>
    ${field("Código de barras (ISBN)", html`<input name="isbn" inputmode="numeric" value="${v.isbn || ""}" placeholder="978…" autocomplete="off">`)}
    <div class="row"><button class="btn main">Guardar</button>${!v.borrower && html`<button type="button" class="btn" data-do="disown" ${ids}>Ya no lo tengo</button>`}</div></form>${ownCover(s, n)}`);
  open(`${s.title} ${n}`, html`${reading}<p class="soft">${s.summary.upcoming.includes(n) ? `Sale el ${longDay(v.release_date)}.` : "Te falta."}</p>
    <div class="row" style="margin-top:14px"><button class="btn pink" data-do="own" ${ids}>Ya lo tengo</button><button class="btn" data-do="wish-new" ${ids}>A deseos</button></div>
    <form data-submit="volume" ${ids}>${field("Fecha de salida", html`<input name="release_date" type="date" value="${v.release_date || ""}">`)}
      ${field("Código de barras (ISBN)", html`<input name="isbn" inputmode="numeric" value="${v.isbn || ""}" placeholder="978…" autocomplete="off">`)}
      <div><button class="btn">Guardar fecha e ISBN</button></div></form>${ownCover(s, n)}`);
}

/** Cambiar la portada de un tomo por una foto tuya. */
const ownCover = (s, n) => html`<fieldset style="margin-top:22px"><legend>Portada</legend><div class="row">
  <label class="btn">${s.covers?.[n]?.own ? "Cambiar mi foto" : "Poner mi foto"}<input class="hidden" type="file" accept="image/*" data-change="cover" data-series="${s.id}" data-n="${n}"></label>
  ${s.covers?.[n]?.own && html`<button type="button" class="btn" data-do="cover-drop" data-series="${s.id}" data-n="${n}">Quitar mi foto</button>`}</div></fieldset>`;

/** Series de MangaDex entre las que elegir. `options` es null mientras se buscan. */
export function covers(s, options) {
  open("Elegir portadas", options === null ? html`<p class="soft" role="status">Buscando «${s.title}» en MangaDex…</p>` : html`
    <p class="soft">${options.length ? "Elige tu serie. Tus fotos no se tocan." : "MangaDex no encuentra ese título. Prueba a cambiarlo por el original."}</p>
    <div class="options">${options.map((o) => html`<button type="button" data-do="cover-pick" data-series="${s.id}" data-id="${o.id}" data-original="${o.original}" data-lang="${o.lang}">
      <span class="thumb">${o.thumb && html`<img src="${o.thumb}" alt="">`}</span><span><strong>${o.title}</strong><small>${[o.author, o.year].filter(Boolean).join(" · ")}</small></span></button>`)}
      <button type="button" data-do="cover-pick" data-series="${s.id}" data-id=""><span><strong>Sin portadas</strong><small>Se queda con el lomo dibujado</small></span></button></div>`);
}

export function edit(s) {
  const look = lookOf(s);
  const radios = (name, items) => html`<div class="swatches">${items}</div>`;
  open("Editar serie", html`<form data-submit="edit" data-series="${s.id}">
    ${field("Título", html`<input name="title" required maxlength="200" value="${s.title}">`)}
    <div class="pair">${field("Publicados", html`<input name="published" type="number" min="0" max="999" value="${s.published ?? ""}">`)}
    ${field("Editorial", html`<input name="publisher" maxlength="100" value="${s.publisher}">`)}</div>
    ${field("Autor", html`<input name="author" maxlength="200" value="${s.author}">`)}
    ${field("La serie", html`<select name="status">${[["abierta", "Sigue saliendo"], ["completa", "Terminada"], ["pausada", "En pausa"]].map(([k, t]) => html`<option value="${k}" ${raw(k === s.status ? "selected" : "")}>${t}</option>`)}</select>`)}
    <label class="check"><input type="checkbox" name="follow" ${checked(s.follow)}>Avisarme cuando salga un tomo</label>
    <fieldset><legend>Portadas</legend><div class="row"><button type="button" class="btn" data-do="covers" data-series="${s.id}">Elegir portadas</button></div>
      <small>${{ lista: "Puestas de MangaDex", dudosa: "No he encontrado esta serie con seguridad", ninguna: "Sin portadas, como pediste" }[s.cover_state] || "Aún sin buscar"}</small></fieldset>
    <fieldset><legend>Color del lomo</legend>${radios("color", [html`<label><input type="radio" name="color" value="" ${checked(s.look?.color == null)} aria-label="El de la portada"><i style="width:auto;padding:0 10px;font-size:14px;background:var(--hole)">Portada</i></label>`, ...COLORS.map(([bg, a], i) => html`<label><input type="radio" name="color" value="${i}" ${checked(i === s.look?.color)} aria-label="Color ${i + 1}"><i style="background:linear-gradient(${bg} 70%, ${a} 70%)"></i></label>`)])}</fieldset>
    <fieldset><legend>Dibujo</legend>${radios("motif", MOTIFS.map((m) => html`<label><input type="radio" name="motif" value="${m}" ${checked(m === look.motif)} aria-label="${m}"><i style="${raw(`background-image:${artwork({ title: s.title, look: { ...look, motif: m } }, 4, 25, 130)}`.replace(/"/g, "&quot;"))}"></i></label>`))}</fieldset>
    <fieldset><legend>Letra</legend>${radios("font", FONTS.map((f, i) => html`<label><input type="radio" name="font" value="${i}" ${checked(i === look.font)} aria-label="${f}"><i style="font-family:'${raw(f)}';background:var(--hole)">Aa</i></label>`))}</fieldset>
    <div class="row"><button class="btn main">Guardar</button><button type="button" class="btn" data-do="delete" data-series="${s.id}">Borrar serie</button></div></form>`);
}

export function wish(w = {}) {
  const linked = w.series_id != null && w.number != null;
  open(w.id ? "Editar deseo" : "Nuevo deseo", html`<form data-submit="wish" data-id="${w.id ?? ""}" data-series="${w.series_id ?? ""}" data-n="${w.number ?? ""}">
    ${linked ? html`<p><strong>${w.title} ${w.number}</strong></p><input type="hidden" name="title" value="${w.title}">` : field("Qué quieres", html`<input name="title" required maxlength="200" value="${w.title || ""}">`)}
    <div class="pair">${field("Lo que pagarías", html`<input name="target_price" inputmode="decimal" value="${w.target_price ?? ""}" placeholder="8">`)}${field("Precio visto", html`<input name="seen_price" inputmode="decimal" value="${w.seen_price ?? ""}">`)}</div>
    ${field("Dónde lo has visto", html`<input name="seen_where" maxlength="100" value="${w.seen_where || ""}">`)}
    <div class="row"><button class="btn main">Guardar</button>${w.id && html`<button type="button" class="btn" data-do="wish-delete" data-id="${w.id}">Quitar</button>`}</div></form>`);
}

// Desde la balda se puede saltar al hueco concreto sin recorrer la serie entera.
export function gaps(series) {
  open(html`Huecos${cat()}`, html`<ul class="list">${series.filter(s => s.summary.missing.length).map(s =>
    html`<li><div class="grow"><strong>${s.title}</strong><div class="chips">
      ${s.summary.missing.map(n => html`<a class="chip" href="#/serie/${s.id}/${n}" aria-label="${s.title}, tomo ${n}">${n}</a>`)}
    </div></div></li>`)}</ul>`);
}
