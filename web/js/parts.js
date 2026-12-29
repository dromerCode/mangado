// Piezas que se repiten: miniaturas, iconos y campos.
import { look } from "./books.js";
import { cat } from "./cat.js";
import { html, raw } from "./lib.js";

const icon = (d) => raw(`<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`);
const HEART = '<path d="M12 21C9 18 2 14 2 8a5.5 5.5 0 0 1 10-3 5.5 5.5 0 0 1 10 3c0 6-7 10-10 13z"/>';
export const ICONS = {
  back: icon('<path d="M11 5l-7 7 7 7M4 12h16"/>'),
  camera: icon('<path d="M3 8h4l2-3h6l2 3h4v11H3z"/><circle cx="12" cy="13" r="3.500"/>'),
  bars: icon('<path d="M4 5v14M8 5v14M11 5v14M15 5v14M20 5v14"/>'),
  arrow: icon('<path d="M13 5l7 7-7 7M20 12H4"/>'),
  search: icon('<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>'),
  gear: icon('<path d="M3 7h9m6 0h3M3 17h3m6 0h9"/><circle cx="15" cy="7" r="3"/><circle cx="9" cy="17" r="3"/>'),
  heart: icon(HEART),
  close: icon('<path d="M6 6l12 12M18 6L6 18"/>'),
};

// Guía de encuadre para el modo sin cámara. Las barras no codifican un ISBN.
export const scanGuide = raw(`<svg class="scan-guide" viewBox="0 0 320 118" aria-hidden="true">
  <path d="M75 31V13h18m134 0h18v18M75 85v18h18m134 0h18V85" stroke-width="3"/>
  <path fill="var(--card)" d="M86 24h148v68H86z"/>
  <path d="M102 36v43m4-43v43m10-43v37m14-37v37m4-37v37m9-37v37m13-37v43m7-43v43m12-43v37m8-37v37m13-37v37m8-37v37m10-37v43m4-43v43" stroke-linecap="butt"/>
  <path d="M111 38v33m12-33v33m26-33v33m20-33v33m20-33v33m19-33v33" stroke-width="5"/>
  <path d="M69 57h182" stroke="var(--obi)" stroke-width="3"/>
  ${[0, 1].map(side => `<g transform="${side ? "translate(320 0) scale(-1 1)" : ""}">
    <path d="M5 118Q23 77 69 70C94 65 104 89 83 99Q55 109 53 118" fill="currentColor"/>
    <path d="M80 86q7-3 12 0m-9 5q6-2 7 2" stroke="var(--hole)"/>
  </g>`).join("")}
</svg>`);

/** Un tomo en pequeño, para las listas. `state`: tienes | falta. */
export function thumb(s, n, state = "tienes") {
  const face = look(s, n);
  return html`<span class="thumb ${state}" aria-hidden="true" style="--bg:${face.bg};--on:${face.ink}">${face.image && html`<img src="${face.image}" alt="" loading="lazy">`}<b>${n}</b></span>`;
}

export const field = (label, control, hint) => html`<label class="field"><span>${label}</span>${control}${hint && html`<small>${hint}</small>`}</label>`;

export const tabs = {
  "": icon('<path d="M2 21h20M3 3h4v15H3zM8 6h4v12H8zM13 5l4-1 4 13-4 1zM4 7h2m4 8h1"/>'),
  anadir: icon('<path d="M12 4v16M4 12h16" stroke-width="2.7"/>'),
  quiero: icon(HEART),
};

export const heading = (title, scene) => html`<div class="ledge"><h1 tabindex="-1">${title}</h1>${cat(scene)}</div>`;
