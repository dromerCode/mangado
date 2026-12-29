// La estantería en pantalla: qué carrusel toca, conservarlo entre cambios y no enseñarlo a medias.
import { ghosts, seriesBooks, volumeBooks } from "./books.js";
import { $, settled } from "./lib.js";
import * as sheets from "./sheets.js";
import { mount } from "./stage.js";
import { state } from "./state.js";
import * as views from "./views.js";

export let stage = null; // el carrusel que hay en pantalla
let lastSeries = null; // la última serie que miraste

export function setStage(name, id, at) {
  const place = $("stage");
  const empty = !seriesBooks(state).length, key = place && (name === "serie" ? `serie-${id}` : empty ? "vacia" : "estante");
  const books = place && (name === "serie" ? volumeBooks(state.series.find((s) => s.id === Number(id))) : empty ? ghosts() : seriesBooks(state));
  if (stage && stage.key !== key) { stage.destroy(); stage = null; }
  if (!place) return;
  if (stage) { // la misma pantalla: se conserva tal cual, con su tomo delante
    stage.root.setAttribute("aria-label", place.getAttribute("aria-label"));
    if (place !== stage.root) place.replaceWith(stage.root); // recolocarlo sobre sí mismo quitaría el foco
    stage.update(books);
    return;
  }
  const find = (test, fallback) => { const i = books.findIndex(test); return i < 0 ? fallback : i; };
  const start = name === "serie" ? find((b) => (at ? b.n === Number(at) : b.state === "tienes"), 0)
    : empty ? 3 : find((b) => b.s.id === lastSeries, Math.min(2, Math.floor((books.length - 1) / 2)));
  stage = mount(place, books, {
    start,
    onMove(book) {
      if (!book.ghost) lastSeries = book.s.id;
      const now = $("caption"), text = String(book.ghost ? views.emptyShelf() : views.caption(book));
      if (!now || now.shown === text) return;
      const focused = now.contains(document.activeElement) && document.activeElement.dataset.do;
      now.innerHTML = now.shown = text;
      const here = now.querySelector(".tick.here");
      if (here) {
        const strip = here.parentElement, visible = Math.floor(strip.clientWidth / here.offsetWidth);
        strip.scrollLeft = here.offsetLeft - Math.floor(visible / 2) * here.offsetWidth;
      }
      if (focused) now.querySelector(`[data-do="${focused}"]`)?.focus({ preventScroll: true });
    },
    onOpen: (book) => (book.ghost ? (location.hash = "#/anadir") : book.home ? (location.hash = `#/serie/${book.s.id}`) : sheets.volume(book.s, book.n)),
  });
  stage.key = key;
}

let placing = 0;
/** Lo que haya que esperar se espera sin enseñar nada a medias. Sin nada que esperar, se ve ya. */
export function hold(until) {
  const turn = ++placing;
  document.body.classList.toggle("placing", Boolean(until));
  if (until) until.then(() => { if (turn === placing) document.body.classList.remove("placing"); });
}
/** La pila del móvil: cuándo está entero lo que cabe en pantalla. Lo de más abajo se pide después. */
export function pileShown(pile) {
  const all = [...pile.querySelectorAll("img")], now = all.filter((img) => img.getBoundingClientRect().top < innerHeight);
  const load = (img) => { img.loading = "eager"; return img.decode(); };
  return settled([...now.map(load), document.fonts.ready]).then(() => {
    pile.classList.add("enter");
    all.forEach((img) => load(img).catch(() => {}));
  });
}

// Las flechas mueven los libros aunque el foco esté en otra parte de la página.
document.addEventListener("keydown", (event) => {
  if (!stage || event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented) return;
  if ($("sheet").open || event.target.closest("input, select, textarea, [role=radio]")) return;
  const to = { ArrowRight: stage.index + 1, ArrowLeft: stage.index - 1, Home: 0, End: stage.length - 1 }[event.key];
  if (to == null || ((event.key === "Home" || event.key === "End") && !stage.root.contains(event.target))) return;
  event.preventDefault();
  stage.go(Math.max(0, Math.min(stage.length - 1, to)));
});
