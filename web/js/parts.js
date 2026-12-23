// Piezas que se repiten: miniaturas, iconos y campos.
import { look } from "./books.js";
import { html, raw } from "./lib.js";

const icon = (d) => raw(`<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`);
export const ICONS = {
  back: icon('<path d="M11 5l-7 7 7 7M4 12h16"/>'),
  camera: icon('<path d="M3 8h4l2-3h6l2 3h4v11H3z"/><circle cx="12" cy="13" r="3.500"/>'),
  bars: icon('<path d="M4 5v14M8 5v14M11 5v14M15 5v14M20 5v14"/>'),
  arrow: icon('<path d="M13 5l7 7-7 7M20 12H4"/>'),
  down: icon('<path d="m6 9 6 6 6-6"/>'),
  search: icon('<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>'),
  reading: icon('<path d="M12 7Q8 4 2 5v14q6-1 10 2 4-3 10-2V5q-6-1-10 2v14M18 5v7l-2-1-2 1V6"/>'),
  data: icon('<path d="M3 20h18M5 16v-4h3v4m3 0V4h3v12m3 0V8h3v8"/>'),
  sin_leer: icon('<circle cx="12" cy="12" r="8"/>'),
  leyendo: icon('<path d="M6 3h12v18l-6-4-6 4z" fill="currentColor"/>'),
  leido: icon('<path d="m3 13 6 6L21 5" stroke-width="3"/>'),
  pencil: icon('<path d="M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4"/>'),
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

/** Un tomo en pequeño, para las listas. `state`: tienes | falta | viene. */
export function thumb(s, n, state = "tienes") {
  const face = look(s, n);
  return html`<span class="thumb ${state}" aria-hidden="true" style="--bg:${face.bg};--on:${face.ink}">${face.image && html`<img src="${face.image}" alt="" loading="lazy">`}<b>${n}</b></span>`;
}

export const field = (label, control, hint) => html`<label class="field"><span>${label}</span>${control}${hint && html`<small>${hint}</small>`}</label>`;
export const demoTag = (item) => item.demo ? html`<span class="tag">ejemplo</span>` : "";

export const tabs = {
  "": icon('<path d="M2 21h20M3 3h4v15H3zM8 6h4v12H8zM13 5l4-1 4 13-4 1zM4 7h2m4 8h1"/>'),
  pendiente: icon('<path d="M4 4h16v16H4zM8 2v4m8-4v4M4 9h16m-12 5 3 3 5-5"/>'),
  anadir: icon('<path d="M12 4v16M4 12h16" stroke-width="2.7"/>'),
  deseos: icon('<path d="M12 21C9 18 2 14 2 8a5.5 5.5 0 0 1 10-3 5.5 5.5 0 0 1 10 3c0 6-7 10-10 13z"/>'),
  tienda: icon('<path d="M2 10l2-7h16l2 7q-2.5 5-5 0-2.5 5-5 0-2.5 5-5 0-2.5 5-5 0zM4 13v8h16v-8M9 21v-6h5v6M8 3l-1 7m10 0-1-7"/>'),
};

// El gato apoya las patas en la línea del título. Los ojos siguen al objeto de cada sección.
const toys = {
  deseos: '<path class="sun" d="m14 8 3 8 9 2-7 6 1 9-7-5-8 4 2-9-5-7 9-1z"/><path d="M26 5v6m-3-3h6M3 2v6m-3-3h6"/>',
  pendiente: '<path class="sun" d="M2 44V24l17-4 5 24z"/><path d="M6 17 2 11m10 4 1-7m6 7 5-5M8 29l8-2m-7 7 7-2"/>',
  anadir: '<path class="sun" d="M8 17h8v8h8v8h-8v8H8v-8H0v-8h8z"/>',
  datos: '<path class="sun" d="M0 44V32h6v12m3 0V14h6v30m3 0V24h6v20"/>',
  lectura: '<path class="sun" d="M2 22q8 0 12 4 4-4 12-4v18q-8 0-12 4-4-4-12-4z"/><path d="M14 26v18M6 14l-2-4m9 2V6m7 8 3-5"/>',
  tienda: '<path class="sun" d="M1 44l2-21h18l3 21z"/><path d="M8 28v-9a4 4 0 1 1 8 0v9"/>',
  escanear: '<path d="M0 22v-6h6m12 0h6v6M0 36v6h6m12 0h6v-6M5 22v14m4-14v14m6-14v14m4-14v14"/><path stroke="var(--obi)" d="M-1 29h26"/>',
};
export function cat(scene = "") {
  const toy = toys[scene] || "";
  const resting = scene === "siesta" || scene === "lectura";
  const tail = resting ? "M94 37Q120 44 131 35C146 20 119 11 123 26" : "M94 37C113 36 109 9 122 10c8 0 13 14 18 0";
  const eyes = resting ? '<path stroke="var(--gold)" stroke-width="3" d="M36 31q4-6 8 0m7 0q4-6 8 0"/>'
    : '<g fill="var(--gold)"><ellipse cx="40" cy="30" rx="5" ry="5.6"/><ellipse cx="55" cy="30" rx="5" ry="5.6"/></g><path stroke="#102e39" stroke-width="3" d="M38.5 28v4m15-4v4"/>';
  return raw(`<svg class="cat${scene === "siesta" ? " resting" : ""}" viewBox="${toy ? "-2" : "22"} 0 ${toy ? 147 : 123} 55" aria-hidden="true">
    <g stroke-width="2.3">${toy}</g>
    <path d="${tail}" stroke-width="9"/>
    ${scene === "siesta" ? '<path stroke-width="2.5" d="M28 12h-7l7-7h-7m-6 2H5L15-4H5"/>' : ""}
    <path fill="currentColor" d="M45 43C48 34 62 18 85 18c17 0 24 11 22 20q-1 6-9 6H44Z"/>
    <path stroke="var(--paper)" stroke-width="2.5" d="M65 24q6 10-4 17"/>
    <g transform="rotate(${scene === "deseos" ? 14 : scene === "escanear" ? -12 : 0} 48 32)">
    <path fill="currentColor" d="M31 27 32 9q0-3 3-1l9 9q5-1 9 0l10-9q2-2 2 1l-1 16c6 19-9 18-17 18-12 0-21-3-16-16Z"/>
    ${eyes}<path d="M46 35h3l-1.5 1Z" stroke="var(--paper)" stroke-width="1.4"/>
    <path d="M33 33l-9-2m9 6-9 1m40-6 8-2m-8 6 9 1" stroke-width="1.6"/></g>
    <path d="M36 42v6m23-6v4m26-6h8" stroke-width="10"/>
    <path d="M84 33q-8 0-8 8m-43 7v2m4-2v3m20-5v2m4-2v2" stroke="var(--paper)" stroke-width="1.5"/>
  </svg>`);
}

export const heading = (title, scene) => html`<div class="ledge"><h1 tabindex="-1">${title}</h1>${cat(scene)}</div>`;
