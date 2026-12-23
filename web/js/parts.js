// Piezas que se repiten: miniaturas, iconos y campos.
import { look } from "./books.js";
import { html, raw } from "./lib.js";

const icon = (d) => raw(`<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`);
export const ICONS = {
  back: icon('<path d="M15 5l-7 7 7 7"/>'),
  camera: icon('<path d="M3 8h4l2-3h6l2 3h4v11H3z"/><circle cx="12" cy="13" r="3.500"/>'),
  bars: icon('<path d="M4 5v14M8 5v14M11 5v14M15 5v14M20 5v14"/>'),
  close: icon('<path d="M6 6l12 12M18 6L6 18"/>'),
};

/** Un tomo en pequeño, para las listas. `state`: tienes | falta | viene. */
export function thumb(s, n, state = "tienes") {
  const face = look(s, n);
  return html`<span class="thumb ${state}" aria-hidden="true" style="--bg:${face.bg};--on:${face.ink}">${face.image && html`<img src="${face.image}" alt="" loading="lazy">`}<b>${n}</b></span>`;
}

export const field = (label, control, hint) => html`<label class="field"><span>${label}</span>${control}${hint && html`<small>${hint}</small>`}</label>`;
export const demoTag = (item) => item.demo ? html`<span class="tag">ejemplo</span>` : "";
