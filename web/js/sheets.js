// Hojas que suben desde abajo: un tomo, editar serie y elegir portadas.
import { html, raw } from "./lib.js";
import { ICONS, field } from "./parts.js";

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

export function volume(s, n) {
  const now = s.summary.owned.includes(n) ? "tengo" : s.summary.wanted.includes(n) ? "quiero" : "nada", ids = html`data-series="${s.id}" data-n="${n}"`;
  const own = s.covers?.[n]?.own;
  open(`${s.title} ${n}`, html`<div class="states" role="group" aria-label="Este tomo">${[["tengo", "Lo tengo"], ["quiero", "Lo quiero"], ["nada", "Quitar"]].map(([state, label]) =>
    html`<button type="button" class="btn" data-do="mark" data-state="${state}" ${ids} aria-pressed="${String(state === now)}">${label}</button>`)}</div>
    <fieldset><legend>Portada</legend><div class="row">
      <label class="btn">${own ? "Cambiar mi foto" : "Poner mi foto"}<input class="hidden" type="file" accept="image/*" data-change="cover" ${ids}></label>
      ${own && html`<button type="button" class="btn" data-do="cover-drop" ${ids}>Quitar mi foto</button>`}</div></fieldset>`);
}

/** Series de MangaDex entre las que elegir. `options` es null mientras se buscan; `text`, lo que se busca si no es el título. */
export function covers(s, options, text = "") {
  open("Elegir portadas", options === null ? html`<p class="soft" role="status">Buscando «${text || s.title}» en MangaDex…</p>` : html`
    <p class="soft">${options.length ? "Elige tu serie. Tus fotos no se tocan." : "No sale nada. Prueba con el título original o en inglés."}</p>
    <form data-submit="covers" data-series="${s.id}">${field("Buscar por otro nombre", html`<input name="q" type="search" maxlength="200" required autocomplete="off" enterkeyhint="search" value="${text}">`)}
      <div class="row"><button class="btn">Buscar</button></div></form>
    <div class="options">${options.map((o) => html`<button type="button" data-do="cover-pick" data-series="${s.id}" data-id="${o.id}" data-original="${o.original}" data-lang="${o.lang}">
      <span class="thumb">${o.thumb && html`<img src="${o.thumb}" alt="">`}</span><span><strong>${o.title}</strong><small>${[o.author, o.year].filter(Boolean).join(" · ")}</small></span></button>`)}
      <button type="button" data-do="cover-pick" data-series="${s.id}" data-id=""><span><strong>Sin portadas</strong><small>Se queda con el lomo dibujado</small></span></button></div>`);
}

export function edit(s) {
  open("Editar serie", html`<form data-submit="edit" data-series="${s.id}">
    ${field("Título", html`<input name="title" required maxlength="200" value="${s.title}">`)}
    <label class="check"><input type="checkbox" name="follow" ${raw(s.follow ? "checked" : "")}>Poner en Quiero los que me faltan</label>
    ${field("¿Cuántos tomos hay?", html`<input name="published" inputmode="numeric" pattern="[0-9]{1,3}" maxlength="3" autocomplete="off" placeholder="${s.last || "No lo sé"}" value="${s.published || ""}">`,
      s.last ? `En Japón van ${s.last}. Si tu edición tiene otros, escríbelo.` : "Si lo escribes, los que te falten salen en Quiero.")}
    <fieldset><legend>Portadas</legend><div class="row"><button type="button" class="btn" data-do="covers" data-series="${s.id}">Elegir portadas</button></div>
      <small>${{ lista: "Puestas de MangaDex", dudosa: "No he encontrado esta serie con seguridad", ninguna: "Sin portadas, como pediste" }[s.cover_state] || "Aún sin buscar"}</small></fieldset>
    <div class="row"><button class="btn main">Guardar</button><button type="button" class="btn" data-do="delete" data-series="${s.id}">Borrar serie</button></div></form>`);
}
