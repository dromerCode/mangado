// Las pantallas: pintar la que toca, ir a otra y volver a pedir el estado tras cada cambio. Se pide entero: es pequeño y así no hay dos verdades.
import * as cat from "./cat.js";
import { asked, forget, idle, wireAdding } from "./finding.js";
import { $, api, html, readOnly, toast } from "./lib.js";
import { tabs } from "./parts.js";
import { drawScans, forgetSight, greet, scans, stopCamera, whenScanned } from "./scanning.js";
import * as sheets from "./sheets.js";
import { hold, pileShown, setStage, stage } from "./shelf.js";
import { route, setState, state } from "./state.js";
import * as views from "./views.js";

const view = $("view"), nav = $("nav");
let catalog = []; // títulos conocidos, para sugerirlos al corregir un escaneado
export const setCatalog = (list) => { catalog = list; fillTitles(); };
whenScanned(fillTitles);

const TABS = [["", "Tengo"], ["anadir", "Añadir"], ["quiero", "Quiero"]];
const MOVED = { tienda: "anadir", escanear: "anadir", inicio: "anadir", pendiente: "quiero", deseos: "quiero", datos: "ajustes" }; // direcciones de la versión anterior
const narrow = matchMedia("(max-width: 700px)");

function drawNav(name) {
  const here = ["anadir", "quiero"].includes(name) ? name : "";
  nav.innerHTML = html`${TABS.map(([path, label]) => html`<a href="#/${path}" class="${path === "anadir" && "plus"}" ${path === here && html`aria-current="page"`}>${tabs[path]}<span>${label}</span></a>`)}`;
}

function fillTitles() {
  const list = $("titles");
  if (list) list.innerHTML = html`${[...new Set([...state.series.map((s) => s.title), ...scans.map((r) => r.title.trim()).filter(Boolean), ...catalog.map((c) => c.title)])].map((t) => html`<option value="${t}">`)}`;
}

const coversSign = (s) => JSON.stringify(s.series.map((x) => [x.id, x.covers, x.original, x.cover_state, x.last]));
let waiting = 0;
/** Mientras el servidor baja portadas, se van poniendo sin mover nada de sitio. */
function watchCovers() {
  clearTimeout(waiting);
  if (state?.covers_busy) waiting = setTimeout(async () => {
    try {
      if (!document.hidden && !readOnly()) {
        const before = coversSign(state), latest = await api("GET", "estado");
        const [name, id] = route();
        setState({ ...state, series: latest.series, covers_busy: latest.covers_busy });
        const here = name === "serie" && state.series.find((s) => s.id === Number(id));
        if (here && $("missing")) $("missing").innerHTML = String(views.missing(here));
        if (coversSign(latest) !== before) {
          if (stage) setStage(...route());
          else if (!route()[0] && document.querySelector(".pile")) await draw();
        }
      }
    } catch { /* se intenta en la siguiente */ }
    watchCovers();
  }, 2500);
}

export async function draw() {
  stopCamera();
  const [name, id, at] = route();
  if (MOVED[name]) return location.replace(`#/${MOVED[name]}`);
  drawNav(name);
  const page = { serie: views.series, quiero: views.want, anadir: views.add, ajustes: views.settings }[name];
  const first = !view.querySelector(".pile"), inStage = stage?.root.contains(document.activeElement);
  view.innerHTML = String(page ? page(state, name === "anadir" ? asked : id) : views.home(state, narrow.matches));
  const pile = view.querySelector(".pile");
  document.body.dataset.page = view.querySelector("#stage") ? (name === "serie" ? "serie" : "estante") : pile ? "pila" : name || "vacia";
  setStage(name, id, at);
  const waits = document.body.classList.contains("placing");
  hold(pile ? (first || waits) && pileShown(pile) : stage && !stage.root.classList.contains("on") && stage.shown);
  if (inStage && stage) stage.root.querySelector('[tabindex="0"]')?.focus({ preventScroll: true });
  watchCovers();
  if (name === "anadir") { forgetSight(); drawScans(); wireAdding(); greet(idle); }
  document.title = (view.querySelector("h1")?.textContent || "Tengo") + " · MangaDõ";
  fillTitles();
}

export async function refresh() {
  const latest = await api("GET", "estado");
  const active = document.activeElement;
  const previous = view.contains(active) && active.dataset.do ? active.dataset : null;
  setState(latest);
  await draw();
  if (previous) {
    const next = [...view.querySelectorAll("[data-do]")].find(el =>
      ["do", "series", "n", "id"].every(key => el.dataset[key] === previous[key]));
    (next || view).focus({ preventScroll: true });
  }
}

export async function go() {
  sheets.close();
  const [name] = route();
  if (name === "anadir") forget();
  const paint = async () => {
    await draw();
    cat.arrive();
    const heading = view.querySelector("h1") || view;
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    scrollTo(0, 0);
  };
  if (document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const change = document.startViewTransition(paint);
    change.ready.catch(() => {}); // si navegas otra vez antes de que acabe, el navegador se la salta
  }
  else await paint();
}

/** Hace algo, refresca y lo cuenta; con `to`, además va allí, ya con los datos nuevos. Si falla, lo dice y no toca la pantalla. */
export async function run(work, message, undo, to) {
  try {
    const result = await work();
    sheets.close();
    const hash = to?.(result);
    if (hash && hash !== location.hash) { setState(await api("GET", "estado")); location.hash = hash; }
    else await refresh();
    if (message) toast(typeof message === "function" ? message(result) : message, undo && (() => run(() => undo(result), "Deshecho")));
    return result;
  } catch (error) { toast(error.message); }
}
