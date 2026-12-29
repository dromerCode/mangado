// Estado, rutas y acciones. Tras cada cambio se vuelve a pedir el estado entero: es pequeño y así no hay dos verdades.
import { api, blocked, readOnly, html, numbersIn, plural, ranges, settled, toast } from "./lib.js";
import { tabs } from "./parts.js";
import * as cat from "./cat.js";
import * as adding from "./adding.js";
import { ghosts, seriesBooks, volumeBooks } from "./books.js";
import { mount } from "./stage.js";
import * as scan from "./scan.js";
import { byISBN, codeIn, scanPhoto, validISBN } from "./isbn.js";
import * as sheets from "./sheets.js";
import * as views from "./views.js";

const view = document.getElementById("view"), nav = document.getElementById("nav");
let state = null, catalog = [];
const nothing = { text: "", picked: null, other: false, options: [], done: null, title: "", numbers: [], chosen: undefined };
let asked = nothing; // lo que se escribe en Añadir; `chosen` null es una serie nueva sin portada

const TABS = [["", "Tengo"], ["anadir", "Añadir"], ["quiero", "Quiero"]];
const MOVED = { tienda: "anadir", escanear: "anadir", inicio: "anadir", pendiente: "quiero", deseos: "quiero", datos: "ajustes" }; // direcciones de la versión anterior
const narrow = matchMedia("(max-width: 700px)");
const route = () => location.hash.replace(/^#\/?/, "").split("/");
const seriesOf = (el) => state.series.find((s) => s.id === Number(el.dataset.series));

function drawNav(name) {
  const here = ["anadir", "quiero"].includes(name) ? name : "";
  nav.innerHTML = html`${TABS.map(([path, label]) => html`<a href="#/${path}" class="${path === "anadir" && "plus"}" ${path === here && html`aria-current="page"`}>${tabs[path]}<span>${label}</span></a>`)}`;
}

function fillTitles() {
  const list = document.getElementById("titles");
  if (list) list.innerHTML = html`${[...new Set([...state.series.map((s) => s.title), ...scans.map((r) => r.title.trim()).filter(Boolean), ...catalog.map((c) => c.title)])].map((t) => html`<option value="${t}">`)}`;
}

// --- escanear códigos ---------------------------------------------------------------------------------------------
let scans = scan.saved(), camera = null, opening = 0;
const $ = (id) => document.getElementById(id);

function stopCamera() {
  opening++;
  camera?.stop();
  camera = null;
}
/** Lo que se dice bajo la cámara: un aviso suelto o la respuesta en grande. */
function say(text, kind = "") {
  const box = $("scan-says");
  if (!box) return;
  box.className = kind;
  box.innerHTML = String(html`${text}`);
}
function closeCamera() {
  stopCamera();
  $("eye").hidden = $("light").hidden = true;
  $("scan-open").hidden = false;
}
async function openCamera() {
  stopCamera();
  const turn = opening, video = $("video");
  $("scan-open").hidden = true;
  say("Abriendo la cámara…");
  try {
    const opened = await scan.watch(video, onSight);
    if (turn !== opening || !video.isConnected) return opened.stop();
    camera = opened;
    $("eye").hidden = false;
    $("light").hidden = !camera.light;
    say("Apunta al código de la contraportada, el que empieza por 978 o 979.");
  } catch (error) {
    if (turn !== opening || !video.isConnected) return;
    closeCamera();
    $("scan-photo").hidden = false;
    say(`${error.message} Hazle una foto al código o escríbelo.`);
  }
}
/** Si ya le diste permiso, la cámara se abre sola; si no, espera a que la pidas. */
async function greet() {
  const turn = opening, allowed = await navigator.permissions?.query({ name: "camera" }).catch(() => null);
  if (allowed?.state === "granted" && turn === opening && route()[0] === "anadir" && !asked.text && asked.chosen === undefined && !document.hidden) openCamera();
}
function countScans() {
  const n = scans.filter((r) => !r.owned).length;
  $("scan-save").hidden = !n;
  if ($("scan-save").dataset.n !== String(n)) $("scan-save").innerHTML = String(adding.both(n > 1, html`data-do="scan-ok"`));
  $("scan-save").dataset.n = n;
  if ($("rescan")) $("rescan").innerHTML = String(adding.rescan(n));
}
function drawScans() {
  scan.keep(scans);
  if (!$("scans")) return;
  // Si estás escribiendo en una fila, que la respuesta de otra no te quite el sitio.
  const now = document.activeElement, spot = now.closest?.("#scans li") && now.name && { isbn: now.closest("li").dataset.isbn, name: now.name, at: now.selectionStart };
  $("scans").innerHTML = String(scan.rows(scans, state.series));
  countScans();
  fillTitles();
  if (spot) {
    const input = $("scans").querySelector(`[data-isbn="${spot.isbn}"] [name=${spot.name}]`);
    input?.focus({ preventScroll: true });
    input?.setSelectionRange(spot.at, spot.at);
  }
}
let lastCode = null, inSight = null, sightAt = 0;
function onSight(code) {
  const still = code === inSight && Date.now() - sightAt < 2500; // el mismo libro, que sigue delante
  inSight = code;
  sightAt = Date.now();
  if (!still) onCode(code);
}
function onCode(code) {
  lastCode = code;
  if (!validISBN(code)) return say("Ese código no es el del libro. Busca el que empieza por 978 o 979.");
  const seen = scans.find((r) => r.isbn === code);
  if (seen) return tell(seen);
  navigator.vibrate?.(60);
  $("eye").classList.remove("hit");
  void $("eye").offsetWidth; // para que el destello se repita
  $("eye").classList.add("hit");
  say("Leído. Mirando cuál es…");
  cat.cheer();
  scans = [scan.fresh(code), ...scans];
  drawScans();
  lookUp(code);
}
function tell(row) {
  const { kind, body } = scan.heard(row, state.series);
  say(body, kind);
}
async function lookUp(isbn) {
  const put = (change) => { scans = scans.map((r) => (r.isbn === isbn ? { ...r, ...change } : r)); drawScans(); };
  const mine = byISBN(isbn, state.series); // los tuyos se contestan sin red
  if (mine) put({ series_id: mine.series.id, title: mine.series.title, number: mine.number, owned: mine.series.summary.owned.includes(mine.number), step: "listo" });
  else {
    put({ step: "buscando" });
    try { put({ ...(await api("GET", `codigo/${isbn}`)), step: "listo" }); }
    catch { put({ step: "error" }); }
  }
  const now = scans.find((r) => r.isbn === isbn);
  if (now && lastCode === isbn) tell(now);
}

// --- escribir y apuntar -------------------------------------------------------------------------------------------
let typing = 0;
/** Con el móvil, escribir aparta el escáner. En pantallas anchas caben los dos (app.css). */
const asking = (yes) => $("asking").classList.toggle("asking", yes);
/** Pinta la respuesta mientras se escribe y, si la serie no es tuya, busca su portada. */
function wireAdding() {
  clearTimeout(typing);
  const ask = $("q");
  asking(Boolean(asked.text) || asked.chosen !== undefined);
  countScans();
  if (!ask) {
    const numbers = document.querySelector("#finder [name=numbers]");
    numbers.oninput = () => { $("vols").innerHTML = String(adding.grid(numbers.value)); };
    return;
  }
  const show = () => {
    const { body, remote } = adding.local(asked, state.series);
    $("verdict").innerHTML = String(body);
    if (remote !== asked.title) asked = { ...asked, title: remote || "", options: [], done: null };
    $("finds").innerHTML = remote ? String(adding.results(asked.options, remote)) : "";
    if (!remote) $("q-status").textContent = "";
    return remote;
  };
  const look = async () => {
    clearTimeout(typing);
    const title = asked.title, mine = () => ask.isConnected && asked.title === title, status = $("q-status");
    if (!title || asked.done === title) return;
    if (readOnly()) { status.textContent = "Sin conexión no puedo buscar portadas."; return; }
    status.textContent = "Buscando su portada…";
    try {
      const options = await api("GET", `buscar?q=${encodeURIComponent(title)}`);
      if (!mine()) return;
      asked = { ...asked, options, done: title };
      status.textContent = options.length ? "Toca la tuya para apuntarla." : "No encuentro su portada. Prueba con el título original.";
      show();
    } catch (error) { if (mine()) status.textContent = error.message; }
  };
  ask.oninput = () => {
    clearTimeout(typing);
    const text = ask.value.trim(), code = codeIn(text);
    if (code && validISBN(code)) { // un código escrito es como uno escaneado
      ask.value = "";
      asked = nothing;
      asking(false);
      show();
      return onCode(code);
    }
    if (text && !asked.text) { closeCamera(); say(""); } // también si aún se estaba abriendo
    asked = { ...asked, text, picked: null, other: false };
    asking(Boolean(text));
    if (show()) typing = setTimeout(look, 500);
  };
  ask.onkeydown = (event) => { if (event.key === "Enter") { event.preventDefault(); look(); } };
  if (show() && asked.done !== asked.title) look();
}
function drawAdding(chosen) {
  asked = { ...asked, chosen, numbers: adding.asked(asked.text, chosen) };
  $("finder").innerHTML = String(chosen === undefined ? adding.finder(asked.text) : adding.form(chosen, asked.title, asked.numbers));
  wireAdding();
  document.querySelector(chosen === undefined ? "#q" : "#finder h2").focus({ preventScroll: true });
  scrollTo(0, 0);
}
function markVolumes(text, size) {
  document.querySelector("#finder [name=numbers]").value = text;
  document.getElementById("vols").innerHTML = String(adding.grid(text, size));
}

// --- los libros ---------------------------------------------------------------------------------------------------
let stage = null, lastSeries = null; // el carrusel que hay en pantalla y la última serie que miraste

function setStage(name, id, at) {
  const place = document.getElementById("stage");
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
      const now = document.getElementById("caption"), text = String(book.ghost ? views.emptyShelf() : views.caption(book));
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
function hold(until) {
  const turn = ++placing;
  document.body.classList.toggle("placing", Boolean(until));
  if (until) until.then(() => { if (turn === placing) document.body.classList.remove("placing"); });
}
/** La pila del móvil: cuándo está entero lo que cabe en pantalla. Lo de más abajo se pide después. */
function pileShown(pile) {
  const all = [...pile.querySelectorAll("img")], now = all.filter((img) => img.getBoundingClientRect().top < innerHeight);
  const load = (img) => { img.loading = "eager"; return img.decode(); };
  return settled([...now.map(load), document.fonts.ready]).then(() => {
    pile.classList.add("enter");
    all.forEach((img) => load(img).catch(() => {}));
  });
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
        state = { ...state, series: latest.series, covers_busy: latest.covers_busy };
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

async function draw() {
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
  if (name === "anadir") { lastCode = inSight = null; drawScans(); wireAdding(); greet(); }
  document.title = (view.querySelector("h1")?.textContent || "Tengo") + " · MangaDõ";
  fillTitles();
}

async function refresh() {
  const latest = await api("GET", "estado");
  const active = document.activeElement;
  const previous = view.contains(active) && active.dataset.do ? active.dataset : null;
  state = latest;
  await draw();
  if (previous) {
    const next = [...view.querySelectorAll("[data-do]")].find(el =>
      ["do", "series", "n", "id"].every(key => el.dataset[key] === previous[key]));
    (next || view).focus({ preventScroll: true });
  }
}

async function go() {
  sheets.close();
  const [name] = route();
  if (name === "anadir") asked = nothing;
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
async function run(work, message, undo, to) {
  try {
    const result = await work();
    sheets.close();
    const hash = to?.(result);
    if (hash && hash !== location.hash) { state = await api("GET", "estado"); location.hash = hash; }
    else await refresh();
    if (message) toast(typeof message === "function" ? message(result) : message, undo && (() => run(() => undo(result), "Deshecho")));
    return result;
  } catch (error) { toast(error.message); }
}

/** Cómo estaba cada tomo, para poder deshacer. */
const before = (s, n) => { const v = s.volumes.find((x) => x.number === n); return v?.owned ? "tengo" : v?.wanted ? "quiero" : "nada"; };
const note = (state, items) => api("POST", "apuntar", { state, items });
/** Apunta tomos de una serie tuya, tal como los escribes: si algo no se entiende, el servidor lo dice. Querer uno que ya tienes no te lo quita. */
function put(s, text, to) {
  const fresh = numbersIn(text).filter((n) => ![to, to === "quiero" && "tengo"].includes(before(s, n)));
  return change(s, fresh, to, () => note(to, [{ series_id: s.id, numbers: text }]));
}
/** Cambia tomos de una serie. Se puede deshacer, y el gato se alegra. */
async function change(s, numbers, to, work) {
  const was = Map.groupBy(numbers, (n) => before(s, n)), names = `${s.title} ${ranges(numbers)}`;
  const back = async () => {
    for (const [state, list] of was) {
      const items = [{ series_id: s.id, numbers: ranges(list) }];
      if (state === "quiero") await note("nada", items); // querer uno que ya tienes no te lo quita: primero se suelta
      await note(state, items);
    }
  };
  const done = await run(work, numbers.length ? { tengo: `${names}, a la estantería`, quiero: `${names}, a Quiero`, nada: `${names}, quitado` }[to] : "Eso ya estaba apuntado", numbers.length > 0 && back);
  if (done && numbers.length && to === "tengo") cat.cheer();
  return done;
}

/** Busca series de las que sacar las portadas: por el título o por lo que se escriba. */
async function findCovers(s, text = "") {
  const sheet = document.getElementById("sheet");
  sheets.covers(s, null, text);
  const waiting = sheet.firstElementChild;
  try {
    const options = await api("GET", `series/${s.id}/portadas${text && `?q=${encodeURIComponent(text)}`}`);
    if (sheet.open && waiting.isConnected) sheets.covers(s, options, text);
  } catch (error) { if (waiting.isConnected) sheets.close(); toast(error.message); }
}

const actions = {
  skip: () => view.focus(),
  "backup-now": () => run(() => api("POST", "copias"), "Copia hecha"),
  close: () => sheets.close(),
  volume: (el) => sheets.volume(seriesOf(el), Number(el.dataset.n)),
  edit: (el) => sheets.edit(seriesOf(el)),
  mark: (el) => {
    const s = seriesOf(el), n = Number(el.dataset.n), to = el.dataset.state;
    return el.getAttribute("aria-pressed") === "true" ? sheets.close() : change(s, [n], to, () => api("PATCH", `series/${s.id}/tomos/${n}`, { state: to }));
  },
  note: (el) => put(seriesOf(el), el.dataset.numbers, el.value),
  tick: (el) => {
    if (stage?.key.startsWith("serie")) stage.go(Number(el.dataset.i));
    else location.hash = `#/serie/${el.dataset.series}/${el.dataset.n}`;
  },
  covers: (el) => findCovers(seriesOf(el)),
  "cover-pick": (el) => {
    const { series, id, original, lang } = el.dataset;
    return run(() => api("PUT", `series/${series}/portadas`, id ? { id, original, lang } : { id: null }), id ? "Bajando las portadas" : "Sin portadas");
  },
  "cover-drop": (el) => run(() => api("DELETE", `series/${el.dataset.series}/tomos/${el.dataset.n}/portada`), "Foto quitada"),
  delete: (el) => { const s = seriesOf(el); return run(() => api("DELETE", `series/${s.id}`), `«${s.title}» borrada`, () => api("POST", `series/${s.id}/recuperar`), () => "#/"); },
  "scan-camera": () => openCamera(),
  rescan: () => { asked = nothing; $("q").value = ""; wireAdding(); openCamera(); },
  "scan-light": async (el) => {
    const on = el.getAttribute("aria-pressed") !== "true";
    try { await camera.light(on); el.setAttribute("aria-pressed", String(on)); } catch { toast("La luz no responde"); }
  },
  "scan-drop": (el) => {
    scans = scans.filter((r) => r.isbn !== el.dataset.isbn);
    drawScans();
    say("");
    $("scan-says").tabIndex = -1;
    $("scan-says").focus({ preventScroll: true });
  },
  "scan-retry": (el) => lookUp(el.dataset.isbn),
  "scan-ok": async (el) => {
    const { items, bad } = scan.payload(scans);
    if (bad) {
      const row = $("scans").querySelector(`[data-isbn="${bad}"]`), title = row.querySelector("[name=title]");
      row.scrollIntoView({ block: "center" });
      (title.value.trim() ? row.querySelector("[name=number]") : title).focus({ preventScroll: true });
      return toast(title.disabled ? "Espera a que termine de buscar" : title.value.trim() ? "Falta el número de este tomo" : "Falta saber qué es este. Escríbelo o quítalo");
    }
    el.disabled = true;
    const to = el.value, where = to === "tengo" ? "en la estantería" : "en Quiero";
    const done = await run(() => note(to, items).then((r) => { scans = []; scan.keep(scans); return r; }), (r) => `${plural(r.added, "tomo nuevo", "tomos nuevos")} ${where}`, null, () => (to === "tengo" ? "#/" : "#/quiero"));
    if (!done) el.disabled = false;
  },
  pick: (el) => { asked = { ...asked, picked: Number(el.dataset.series) }; wireAdding(); },
  other: () => { asked = { ...asked, other: true }; wireAdding(); },
  "found-pick": (el) => drawAdding(asked.options[Number(el.dataset.i)]),
  "found-back": () => drawAdding(undefined),
  "by-hand": () => drawAdding(null),
  vol: (el) => {
    const { n } = el.dataset, size = document.querySelectorAll("#vols [data-n]").length;
    markVolumes(adding.tap(document.querySelector("#finder [name=numbers]").value, Number(n)), size);
    document.querySelector(`#vols [data-n="${n}"]`).focus({ preventScroll: true });
  },
  "vol-more": (el) => {
    const size = Number(el.dataset.size), before = document.querySelectorAll("#vols [data-n]").length;
    markVolumes(document.querySelector("#finder [name=numbers]").value, size);
    document.querySelector(`#vols [data-n="${before + 1}"]`)?.focus({ preventScroll: true });
  },
};

const submits = {
  more: (f, form) => put(seriesOf(form), f.numbers, f.state),
  series(f) {
    const { chosen } = asked, item = { title: f.title, numbers: f.numbers, ...(chosen && { author: chosen.author.slice(0, 200), cover: { id: chosen.id, original: chosen.original.slice(0, 300), lang: chosen.lang } }) };
    return run(() => note(f.state, [item]), `${f.title}, ${f.state === "tengo" ? "a la estantería" : "a Quiero"}`, null, (r) => (f.state === "tengo" ? `#/serie/${r.series[0]}` : "#/quiero"));
  },
  covers: (f, form) => f.q.trim() && findCovers(seriesOf(form), f.q.trim()),
  edit: (f, form) => run(() => api("PATCH", `series/${form.dataset.series}`, { title: f.title, published: Number(f.published) || 0 }), "Guardado"),
};

const changes = {
  async "scan-photo"(input) {
    const file = input.files[0];
    input.value = "";
    if (!file) return;
    say("Leyendo el código…");
    const code = await scanPhoto(file).catch(() => null);
    if (!input.isConnected) return;
    if (!code) return say("No he leído el código. Acércate más, de frente y con luz.");
    onCode(code);
  },
  restore(input) {
    const file = input.files[0];
    input.value = "";
    if (!file) return;
    run(async () => {
      if (file.size > 20 * 1024 * 1024) throw new Error("El archivo supera los 20 MB");
      let data;
      try { data = JSON.parse(await file.text()); }
      catch { throw new Error("No se ha podido leer el JSON"); }
      return api("POST", "importar", data);
    }, (r) => `Recuperados ${plural(r.volumes, "tomo", "tomos")} de ${plural(r.series, "serie", "series")}`);
  },
  cover(input) {
    const file = input.files[0], { series, n } = input.dataset;
    input.value = "";
    if (!file) return;
    const form = new FormData();
    form.append("series_id", series);
    form.append("number", n);
    form.append("foto", file);
    run(() => api("POST", "portadas", form), "Portada cambiada");
  },
  theme(select) {
    if (select.value) document.documentElement.dataset.theme = select.value; else delete document.documentElement.dataset.theme;
    try { select.value ? localStorage.setItem("mangado.tema", select.value) : localStorage.removeItem("mangado.tema"); } catch { /* da igual */ }
  },
};

// Bloquea antes de abrir selectores, borrar formularios o navegar tras una acción.
// Las flechas mueven los libros aunque el foco esté en otra parte de la página.
document.addEventListener("keydown", (event) => {
  if (!stage || event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented) return;
  if (document.getElementById("sheet").open || event.target.closest("input, select, textarea, [role=radio]")) return;
  const to = { ArrowRight: stage.index + 1, ArrowLeft: stage.index - 1, Home: 0, End: stage.length - 1 }[event.key];
  if (to == null || ((event.key === "Home" || event.key === "End") && !stage.root.contains(event.target))) return;
  event.preventDefault();
  stage.go(Math.max(0, Math.min(stage.length - 1, to)));
});

const localActions = new Set(["tick", "skip", "close", "volume", "pick", "other", "found-pick", "found-back", "by-hand", "vol", "vol-more", "rescan", "scan-camera", "scan-light", "scan-drop"]);
document.addEventListener("click", e => {
  const control = e.target.closest("[data-do], [data-change], [download], button[type=submit]");
  if (!control || !readOnly()) return;
  const { do: action, change } = control.dataset;
  if (localActions.has(action) || ["scan-photo", "theme"].includes(change)) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  toast(blocked);
}, true);
document.addEventListener("click", (e) => { const el = e.target.closest("[data-do]"); if (el) actions[el.dataset.do](el); });
document.addEventListener("change", (e) => { const name = e.target.dataset.change; if (name) changes[name](e.target); });
document.addEventListener("input", (e) => {
  const row = e.target.closest("#scans li");
  if (!row) return;
  scans = scans.map((r) => (r.isbn === row.dataset.isbn ? scan.edit({ ...r, step: "listo" }, e.target.name, e.target.value) : r));
  scan.keep(scans);
  const now = scans.find((r) => r.isbn === row.dataset.isbn);
  row.querySelector(".says").textContent = scan.says(now, state.series);
  row.classList.toggle("ask", !scan.whole(now));
  if (!now.cover) row.querySelector("img")?.remove();
});
document.addEventListener("submit", async (e) => {
  const name = e.target.dataset.submit;
  if (!name) return;
  e.preventDefault();
  if (readOnly()) return toast(blocked);
  const form = e.target, data = Object.fromEntries(new FormData(form)), buttons = form.querySelectorAll("button:not([type=button])");
  if (buttons.length > 1) data.state = (e.submitter || buttons[0]).value;
  buttons.forEach((b) => { b.disabled = true; });
  await submits[name](data, form);
  buttons.forEach((b) => { b.disabled = false; });
});
const install = document.getElementById("install");
addEventListener("beforeinstallprompt", event => {
  if (matchMedia("(display-mode: standalone)").matches) return;
  event.preventDefault();
  install.hidden = false;
  install.onclick = async () => {
    install.hidden = true;
    try { await event.prompt(); }
    catch { toast("Prueba desde el menú del navegador"); }
  };
});
addEventListener("appinstalled", () => { install.hidden = true; });

const offline = document.getElementById("offline");
addEventListener("offline", () => { offline.hidden = false; });
let checking = false;
async function reconnect() {
  if (checking || offline.hidden || !navigator.onLine) return;
  checking = true;
  try {
    const latest = await api("GET", "estado");
    if (readOnly()) return;
    state = latest;
    if (!document.getElementById("sheet").open && route()[0] !== "anadir") await draw(); // en Añadir se conserva lo que estés haciendo
    toast("Conexión recuperada. Colección actualizada");
  } catch { offline.hidden = false; }
  finally { checking = false; }
}
// La red del service worker puede tardar un poco más que la de la pestaña.
addEventListener("online", () => setTimeout(reconnect, 400));
// Algunos móviles recuperan la red sin emitir online al reactivar una pestaña.
setInterval(() => { if (!offline.hidden && navigator.onLine) reconnect(); }, 5000);
document.getElementById("retry").onclick = () => navigator.onLine ? reconnect() : toast(blocked);
addEventListener("hashchange", go);
narrow.addEventListener("change", () => { if (state && !route()[0]) draw(); });
document.addEventListener("visibilitychange", () => { // con la app detrás, la cámara se apaga
  if (route()[0] === "anadir" && $("video")) document.hidden ? camera && closeCamera() : greet();
  else if (!document.hidden && ["", "quiero"].includes(route()[0]) && !$("sheet").open) refresh().catch(() => {});
});

cat.wake();
hold(new Promise(() => {})); // hasta que se sepa qué hay
try {
  await refresh();
  cat.arrive();
  catalog = await api("GET", "catalogo").catch(() => []);
  fillTitles();
} catch {
  hold();
  view.innerHTML = String(html`<h1>No llego a MangaDõ</h1><p class="lead">El programa no contesta. Comprueba que está arrancado y recarga.</p>`);
}
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
