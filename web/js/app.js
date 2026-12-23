// Estado, rutas y acciones. Tras cada cambio se vuelve a pedir el estado entero: es pequeño y así no hay dos verdades.
import { api, blocked, readOnly, html, number, plural, ranges, toast } from "./lib.js";
import { tabs } from "./parts.js";
import * as cat from "./cat.js";
import * as adding from "./adding.js";
import { ghosts, seriesBooks, volumeBooks } from "./books.js";
import { mount } from "./stage.js";
import * as scan from "./scan.js";
import { scanPhoto, validISBN } from "./isbn.js";
import { plain } from "./search.js";
import * as sheets from "./sheets.js";
import * as views from "./views.js";

const view = document.getElementById("view"), nav = document.getElementById("nav");
let state = null, catalog = [], shot = null, shopAsk = { text: "", picked: null };
let asked = { text: "", options: [], chosen: undefined }; // lo que se busca en Añadir; `chosen` null es a mano

const TABS = [["", "Estante"], ["pendiente", "Pendiente"], ["anadir", "Añadir"], ["deseos", "Deseos"], ["tienda", "Tienda"]];
const narrow = matchMedia("(max-width: 700px)");
const route = () => location.hash.replace(/^#\/?/, "").split("/");
const seriesOf = (el) => state.series.find((s) => s.id === Number(el.dataset.series));

function drawNav(name) {
  const count = state.notices.length + views.loans(state).filter(item => item.overdue).length;
  if (["estante", "lectura", "serie", "datos", "salud"].includes(name)) name = "";
  if (["foto", "escanear", "inicio", "guardado"].includes(name)) name = "anadir";
  if (name === "prestados") name = "pendiente";
  nav.innerHTML = html`${TABS.map(([path, label]) => html`<a href="#/${path}" class="${path === "anadir" && "plus"}" ${path === name && html`aria-current="page"`}
    aria-label="${label}${path === "pendiente" && count > 0 && `, ${plural(count, "aviso", "avisos")}`}">${tabs[path]}<span class="${path === "anadir" && "short"}">${label}${path === "anadir" && html`<span class="long"> tomos</span>`}</span>${path === "pendiente" && count > 0 && html`<b>${count}</b>`}</a>`)}`;
}

function drawShop() {
  const found = document.getElementById("found");
  found.innerHTML = html`${views.shopResults(state, shopAsk.text, shopAsk.picked)}`;
  const result = found.querySelector(".answer") || found.querySelector("h2");
  document.getElementById("shop-status").textContent = result
    ? [...result.childNodes].filter(node => node.nodeName !== "BUTTON").map(node => node.textContent).join(" ")
    : plural(found.childElementCount, "serie", "series");
}

function fillTitles() {
  const list = document.getElementById("titles");
  if (list) list.innerHTML = html`${[...new Set([...state.series.filter((s) => !s.demo).map((s) => s.title), ...scans.map((r) => r.title.trim()).filter(Boolean), ...catalog.map((c) => c.title)])].map((t) => html`<option value="${t}">`)}`;
}

// --- escanear códigos ---------------------------------------------------------------------------------------------
let scans = scan.saved(), camera = null, opening = 0;
const $ = (id) => document.getElementById(id);

function stopCamera() {
  opening++;
  camera?.stop();
  camera = null;
}
async function openCamera() {
  stopCamera();
  const turn = opening, video = $("video");
  $("scan-again").hidden = true;
  $("scan-says").textContent = "Abriendo la cámara…";
  try {
    const opened = await scan.watch(video, onSight);
    if (turn !== opening || !video.isConnected) return opened.stop();
    camera = opened;
    $("eye").hidden = false;
    $("light").hidden = !camera.light;
    $("scan-says").textContent = "Apunta al código de la contraportada, el que empieza por 978 o 979.";
  } catch (error) {
    if (turn !== opening || !video.isConnected) return;
    $("eye").hidden = true;
    $("scan-again").hidden = false;
    $("scan-says").textContent = `${error.message} Hazle una foto al código o escribe las cifras.`;
  }
}
function countScans() {
  const n = scans.filter((r) => !r.owned).length;
  $("scan-save").hidden = !n;
  $("scan-save").firstElementChild.textContent = `Añadir ${plural(n, "tomo", "tomos")}`;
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
  const text = $("scan-says");
  if (!validISBN(code)) { text.textContent = "Ese código no es el del libro. Busca el que empieza por 978 o 979."; return; }
  if (scans.some((r) => r.isbn === code)) { text.textContent = "Ese ya está en la lista."; return; }
  navigator.vibrate?.(60);
  $("eye").classList.remove("hit");
  void $("eye").offsetWidth; // para que el destello se repita
  $("eye").classList.add("hit");
  text.textContent = "Leído. Mirando cuál es…";
  cat.cheer();
  scans = [scan.fresh(code), ...scans];
  drawScans();
  lookUp(code);
}
async function lookUp(isbn) {
  const put = (change) => { scans = scans.map((r) => (r.isbn === isbn ? { ...r, ...change } : r)); drawScans(); };
  put({ step: "buscando" });
  try { put({ ...(await api("GET", `codigo/${isbn}`)), step: "listo" }); }
  catch { put({ step: "error" }); }
  const now = scans.find((r) => r.isbn === isbn);
  if (now && lastCode === isbn && $("scan-says")) $("scan-says").textContent = scan.heard(now);
}

let firstDraft = null;
async function reviewFirst(payload) {
  const page = view.firstElementChild;
  const plan = await api("POST", "inicio", payload);
  if (!page?.isConnected || firstDraft) return;
  firstDraft = { payload: { ...payload, review: plan.review }, nodes: [...view.childNodes] };
  view.innerHTML = String(views.reviewFirst(plan));
  view.querySelector("h1").focus();
  scrollTo(0, 0);
}

// --- apuntar una serie --------------------------------------------------------------------------------------------
let typing = 0;
/** Pinta el buscador o el formulario y, si toca, busca mientras se escribe. */
function wireAdding() {
  clearTimeout(typing);
  const ask = document.getElementById("q");
  if (!ask) {
    const numbers = document.querySelector("#finder [name=numbers]");
    numbers.oninput = () => { document.getElementById("vols").innerHTML = String(adding.grid(numbers.value)); };
    return;
  }
  const box = document.getElementById("finds"), status = document.getElementById("q-status");
  const show = () => { box.innerHTML = String(adding.results(asked.options, asked.text)); };
  const look = async () => {
    clearTimeout(typing);
    const { text } = asked, mine = () => ask.isConnected && asked.text === text;
    if (text.length < 2 || asked.done === text) return;
    if (readOnly()) { status.textContent = "Sin conexión no puedo buscar portadas."; return; }
    status.textContent = "Buscando…";
    try {
      const options = await api("GET", `buscar?q=${encodeURIComponent(text)}`);
      if (!mine()) return;
      asked = { ...asked, options, done: text };
      status.textContent = options.length ? "Toca la tuya." : "No la encuentro. Prueba con el título original o apúntala a mano.";
      show();
    } catch (error) { if (mine()) { asked.options = []; status.textContent = error.message; show(); } }
  };
  ask.oninput = () => {
    asked = { ...asked, text: ask.value.trim(), done: null };
    clearTimeout(typing);
    if (asked.text.length < 2) { asked.options = []; status.textContent = ""; }
    else if (asked.text.length > 2) typing = setTimeout(look, 500);
    show();
  };
  ask.onkeydown = (event) => { if (event.key === "Enter") { event.preventDefault(); look(); } };
  show();
}
function drawAdding(chosen) {
  asked = { ...asked, chosen };
  document.getElementById("finder").innerHTML = String(chosen === undefined ? adding.finder(asked.text) : adding.form(chosen, asked.text));
  wireAdding();
  const target = document.querySelector(chosen === undefined ? "#q" : "#finder h2");
  target.focus({ preventScroll: true });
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
  const empty = !state.series.length, key = place && (name === "serie" ? `serie-${id}` : empty ? "vacia" : "estante");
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
  const start = name === "serie" ? (at ? find((b) => b.n === Number(at), 0) : find((b) => b.read === "leyendo", 0))
    : empty ? 3 : find((b) => b.s.id === lastSeries, Math.min(2, Math.floor((books.length - 1) / 2)));
  stage = mount(place, books, {
    start,
    onMove(book) {
      if (!book.ghost) lastSeries = book.s.id;
      const now = document.getElementById("caption"), text = String(book.ghost ? views.emptyShelf(state) : views.caption(book));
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
    onOpen: (book) => (book.ghost ? (location.hash = "#/anadir") : book.home ? (location.hash = `#/serie/${book.s.id}`) : sheets.volume(book.s, book.n, false, state.today)),
  });
  stage.key = key;
}

const coversSign = (s) => JSON.stringify(s.series.map((x) => [x.id, x.covers, x.original, x.cover_state]));
let waiting = 0;
/** Mientras el servidor baja portadas, se van poniendo sin mover nada de sitio. */
function watchCovers() {
  clearTimeout(waiting);
  if (state?.covers_busy) waiting = setTimeout(async () => {
    try {
      if (!document.hidden && !readOnly()) {
        const before = coversSign(state), latest = await api("GET", "estado");
        state = { ...state, series: latest.series, covers_busy: latest.covers_busy };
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
  firstDraft = null;
  kavitaDraft = null;
  stopCamera();
  const [name, id, at] = route();
  drawNav(name);
  if (name === "foto") {
    try { if (shot?.id !== id) shot = await api("GET", `fotos/${encodeURIComponent(id)}`); }
    catch (error) { toast(error.message); location.hash = "#/anadir"; return; }
  }
  const page = { inicio: views.first, guardado: views.completeFirst, salud: views.health, serie: views.series, lectura: views.reading, pendiente: views.pending, prestados: views.borrowed, deseos: views.wishes, tienda: views.shop, anadir: views.add, escanear: views.scan, datos: views.data }[name];
  const first = !view.querySelector(".pile"), inStage = stage?.root.contains(document.activeElement);
  view.innerHTML = String(name === "foto" ? views.photo(state, shot, at === "inicio") : page ? page(state, name === "anadir" ? asked : id) : views.home(state, narrow.matches));
  const pile = view.querySelector(".pile");
  document.body.dataset.page = view.querySelector("#stage") ? (name === "serie" ? "serie" : "estante") : pile ? "pila" : name || "vacia";
  if (pile && first) pile.classList.add("enter");
  setStage(name, id, at);
  if (inStage && stage) stage.root.querySelector('[tabindex="0"]')?.focus({ preventScroll: true });
  watchCovers();
  if (name === "tienda") {
    const ask = document.getElementById("ask");
    ask.value = shopAsk.text;
    ask.oninput = () => {
      document.getElementById("scan-status").textContent = "";
      shopAsk = { text: ask.value, picked: null }; drawShop(); };
    if (!ask.value) ask.focus({ preventScroll: true });
    drawShop();
  }
  if (name === "anadir") wireAdding();
  if (name === "escanear") { lastCode = inSight = null; drawScans(); openCamera(); }
  document.title = (view.querySelector("h1")?.textContent || "Estante") + " · MangaDõ";
  fillTitles();
  if (name === "foto") countPhoto();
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
  if (name === "tienda") shopAsk = { text: "", picked: null };
  if (name === "anadir") asked = { text: "", options: [], chosen: undefined };
  const paint = async () => {
    await draw();
    cat.arrive();
    if (name !== "tienda") {
      const heading = view.querySelector("h1") || view;
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
    scrollTo(0, 0);
  };
  if (document.startViewTransition && name !== "tienda" && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const change = document.startViewTransition(paint);
    change.ready.catch(() => {}); // si navegas otra vez antes de que acabe, el navegador se la salta
  }
  else await paint();

}

/** Hace algo, refresca y lo cuenta. Si falla, lo dice y no toca la pantalla. */
async function run(work, message, undo) {
  try {
    const result = await work();
    sheets.close();
    await refresh();
    if (message) toast(typeof message === "function" ? message(result) : message, undo && (() => run(() => undo(result), "Deshecho")));
    return result;
  } catch (error) { toast(error.message); }
}

const own = (sid, n, owned) => api("PATCH", `series/${sid}/tomos/${n}`, { owned });

let kavitaDraft = null;
const actions = {
  gaps: () => sheets.gaps(state.series),
  skip: () => view.focus(),
  "first-back": () => {
    view.replaceChildren(...firstDraft.nodes);
    firstDraft = null;
    view.querySelector("[data-do=photo-ok], [data-change=first]")?.focus();
  },
  "first-save": async el => {
    el.disabled = true;
    try {
      await api("POST", "inicio", firstDraft.payload);
      state = await api("GET", "estado");
      location.hash = "#/guardado";
    } catch (error) { toast(error.message); el.disabled = false; }
  },
  "first-undo": async () => {
    if (!confirm("¿Archivar esta primera carga y volver a la colección vacía? Antes se guardará una copia.")) return;
    const result = await run(() => api("POST", "inicio/deshacer"), "Primera carga archivada");
    if (result) location.hash = "#/inicio";
  },
  "backup-now": () => run(() => api("POST", "copias"), "Copia local al día"),
  "kavita-cancel": () => {
    kavitaDraft = null;
    document.getElementById("kavita-preview").replaceChildren();
  },
  "kavita-apply": async el => {
    if (!kavitaDraft || el.disabled) return;
    el.disabled = true;
    try {
      await run(() => api("POST", "kavita/apply", kavitaDraft),
        r => `Kavita · ${plural(r.added, "tomo digital añadido", "tomos digitales añadidos")}`);
    } finally { el.disabled = false; }
  },
  close: () => sheets.close(),
  read: el => {
    const { series, n, progress } = el.dataset;
    const finished_on = progress === "leido" ? document.querySelector("#sheet [name=finished_on]").value || null : null;
    return run(() => api("PUT", `series/${series}/tomos/${n}/lectura`, { progress, finished_on }), "Lectura guardada");
  },
  volume: (el) => sheets.volume(seriesOf(el), Number(el.dataset.n), false, state.today),
  announce: (el) => sheets.volume(seriesOf(el), Number(el.dataset.n), true),
  edit: (el) => sheets.edit(seriesOf(el)),
  tick: (el) => {
    if (stage?.key.startsWith("serie")) stage.go(Number(el.dataset.i));
    else location.hash = `#/serie/${el.dataset.series}/${el.dataset.n}`;
  },
  covers: async (el) => {
    const s = seriesOf(el), sheet = document.getElementById("sheet");
    sheets.covers(s, null);
    const waiting = sheet.firstElementChild;
    try {
      const options = await api("GET", `series/${s.id}/portadas`);
      if (sheet.open && waiting.isConnected) sheets.covers(s, options);
    } catch (error) { if (waiting.isConnected) sheets.close(); toast(error.message); }
  },
  "cover-pick": (el) => {
    const { series, id, original, lang } = el.dataset;
    return run(() => api("PUT", `series/${series}/portadas`, id ? { id, original, lang } : { id: null }), id ? "Bajando las portadas" : "Sin portadas");
  },
  "cover-drop": (el) => run(() => api("DELETE", `series/${el.dataset.series}/tomos/${el.dataset.n}/portada`), "Foto quitada"),
  own: (el) => { const s = seriesOf(el), n = Number(el.dataset.n); return run(() => own(s.id, n, true), `${s.title} ${n}, a la estantería`, () => own(s.id, n, false)).then((done) => done && cat.cheer()); },
  return: el => run(() => api("DELETE", `series/${el.dataset.series}/tomos/${el.dataset.n}/prestamo`), "Tomo devuelto"),
  disown: (el) => { const s = seriesOf(el), n = Number(el.dataset.n); return run(() => own(s.id, n, false), `${s.title} ${n} fuera de la estantería`, () => own(s.id, n, true)); },
  dismiss: (el) => { const path = `series/${el.dataset.series}/tomos/${el.dataset.n}`; return run(() => api("PATCH", path, { dismissed: true }), "Aviso quitado. Sigue en Huecos", () => api("PATCH", path, { dismissed: false })); },
  delete: (el) => { const s = seriesOf(el); location.hash = "#/"; return run(() => api("DELETE", `series/${s.id}`), `«${s.title}» borrada`, () => api("POST", `series/${s.id}/recuperar`)); },
  "wish-new": (el) => { const s = seriesOf(el); sheets.wish(s ? { title: s.title, series_id: s.id, number: Number(el.dataset.n) } : {}); },
  "wish-edit": (el) => sheets.wish(state.wishes.find((w) => w.id === Number(el.dataset.id))),
  "wish-delete": (el) => run(() => api("DELETE", `deseos/${el.dataset.id}`), "Deseo quitado", () => api("POST", `deseos/${el.dataset.id}/recuperar`)),
  "demo-clear": () => confirm("¿Quitar las series y deseos de ejemplo? Lo que hayas añadido tú se queda.") && run(() => api("DELETE", "ejemplo"), "Ejemplo quitado"),
  "demo-load": () => run(() => api("POST", "ejemplo"), "Ejemplo cargado"),
  "shop-clear": () => {
    const ask = document.getElementById("ask");
    ask.value = "";
    ask.oninput();
    ask.focus();
    scrollTo(0, 0);
  },
  "shop-pick": (el) => {
    shopAsk.picked = { id: Number(el.dataset.series), n: el.dataset.n ? Number(el.dataset.n) : null };
    drawShop();
    const target = view.querySelector(".answer, #found h2");
    if (target) { target.tabIndex = -1; target.focus({ preventScroll: true }); }
    scrollTo({ top: 0 });
  },
  "scan-camera": () => openCamera(),
  "scan-light": async (el) => {
    const on = el.getAttribute("aria-pressed") !== "true";
    try { await camera.light(on); el.setAttribute("aria-pressed", String(on)); } catch { toast("La luz no responde"); }
  },
  "scan-drop": (el) => {
    scans = scans.filter((r) => r.isbn !== el.dataset.isbn);
    drawScans();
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
    const done = await run(() => api("POST", "escaneo", { items }).then((r) => { scans = []; scan.keep(scans); location.hash = "#/"; return r; }), (r) => `${plural(r.added, "tomo nuevo", "tomos nuevos")} en la estantería`);
    if (!done) el.disabled = false;
  },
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
  "prop-add": (el) => {
    const box = document.getElementById("props");
    box.insertAdjacentHTML("beforeend", String(views.proposal({ title: el.dataset.title || "" })));
    box.lastElementChild.querySelector(el.dataset.title ? "[name=numbers]" : "[name=title]").focus();
    countPhoto();
  },
  "photo-drop": async (el) => {
    if (!confirm("¿Descartar esta foto? No se añade nada.")) return;
    await run(() => api("DELETE", `fotos/${el.dataset.id}`).then(() => { location.hash = "#/anadir"; }), "Foto descartada");
  },
  "photo-ok": async (el) => {
    const rows = readProps().filter((r) => r.on);
    const bad = rows.find((r) => !r.title || !r.numbers);
    document.querySelectorAll(".prop .bad").forEach((i) => i.classList.remove("bad"));
    if (bad) {
      const input = bad.el.querySelector(bad.title ? "[name=numbers]" : "[name=title]");
      input.classList.add("bad");
      input.focus();
      return toast(bad.title ? `¿Qué tomos de ${bad.title}? Si no quieres añadirla, desmárcala` : "A esta le falta el título");
    }
    const items = rows.map((r) => ({ title: r.title, numbers: r.numbers, author: r.author, ...(r.series_id && { series_id: r.series_id }), ...(r.isbn && { isbn: r.isbn }) }));
    el.disabled = true;
    if (route()[2] === "inicio") {
      try { await reviewFirst({ photo_id: el.dataset.id, items }); }
      catch (error) { toast(error.message); }
      finally { el.disabled = false; }
      return;
    }
    const done = await run(() => api("POST", `fotos/${el.dataset.id}/confirmar`, { items }).then((r) => { location.hash = "#/"; return r; }), (r) => `${plural(r.added, "tomo nuevo", "tomos nuevos")} en la estantería`);
    if (!done) el.disabled = false;
  },
};

function readProps() {
  return [...document.querySelectorAll(".prop")].map((el) => {
    const title = el.querySelector("[name=title]").value.trim(), id = Number(el.dataset.series), mine = state.series.find((s) => s.id === id);
    // Si has cambiado el título, ya no es aquella serie: que decida el nombre.
    return { el, title, numbers: el.querySelector("[name=numbers]").value.trim(), on: el.querySelector("[type=checkbox]").checked, isbn: el.dataset.isbn,
      series_id: mine && plain(mine.title) === plain(title) ? id : null, author: el.dataset.author };
  });
}

/** Cuenta «1-12, 14» sin validar: la última palabra la tiene el servidor. */
const count = (text) => text.split(/[,;\s]+/).filter(Boolean).reduce((n, part) => { const [a, b = a] = part.split("-").map(Number); return n + (b >= a ? b - a + 1 : 0); }, 0);
function countPhoto() {
  const rows = readProps(), n = rows.filter((r) => r.on).reduce((sum, r) => sum + count(r.numbers.replace(/\s*-\s*/g, "-")), 0), button = document.querySelector("[data-do=photo-ok]");
  rows.forEach((r) => r.el.classList.toggle("off", !r.on));
  button.disabled = !rows.some((r) => r.on);
  button.textContent = route()[2] === "inicio" ? "Revisar huecos" : n ? `Añadir ${plural(n, "tomo", "tomos")}` : "Añadir";
}

const submits = {
  lend: (f, form) => run(() => api("POST", `series/${form.dataset.series}/tomos/${form.dataset.n}/prestamo`, f), "Préstamo apuntado"),
  numbers: (f, form) => run(() => api("PUT", `series/${form.dataset.series}/tomos`, { numbers: f.numbers }), (r) => `Apuntados: ${ranges(r.numbers)}`),
  async series(f) {
    const { chosen } = asked;
    const mine = state.series.find((s) => !s.demo && plain(s.title) === plain(f.title));
    if (mine) {
      if (!f.numbers) { location.hash = `#/serie/${mine.id}`; return toast("Esa ya la tenías"); }
      return run(() => api("PUT", `series/${mine.id}/tomos`, { numbers: f.numbers }).then((r) => { location.hash = `#/serie/${mine.id}`; return r; }), (r) => `Ya tenías la serie. Añadidos: ${ranges(r.numbers)}`);
    }
    return run(() => api("POST", "series", { ...f, published: number(f.published), ...(chosen && { cover: { id: chosen.id, original: chosen.original.slice(0, 300), lang: chosen.lang } }) }).then((r) => { location.hash = `#/serie/${r.id}`; return r; }), `${f.title}, a la estantería`);
  },
  "scan-code"(f, form) {
    const code = f.code.replace(/[\s-]/g, "");
    if (!validISBN(code)) return toast("Revisa las cifras: son 13 y empiezan por 978 o 979");
    form.reset();
    onCode(code);
  },
  announce: (f, form) => run(() => api("PATCH", `series/${form.dataset.series}/tomos/${f.n}`, { release_date: f.release_date }), "Apuntado. Te aviso cuando salga"),
  volume(f, form) {
    const body = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, k === "price" ? number(v) : v || null]));
    return run(() => api("PATCH", `series/${form.dataset.series}/tomos/${form.dataset.n}`, body), "Guardado");
  },
  edit(f, form) {
    const { color, motif, font, follow, published, ...rest } = f;
    return run(() => api("PATCH", `series/${form.dataset.series}`, { ...rest, published: number(published), follow: follow === "on", look: { color: number(color), motif, font: Number(font) } }), "Guardado");
  },
  wish(f, form) {
    const { id, series, n } = form.dataset, body = { ...f, target_price: number(f.target_price), seen_price: number(f.seen_price), series_id: number(series), number: number(n) };
    return run(() => (id ? api("PUT", `deseos/${id}`, body) : api("POST", "deseos", body)), id ? "Guardado" : "En la lista de deseos");
  },
};

const changes = {
  async first(input) {
    const file = input.files[0];
    input.value = "";
    if (!file) return;
    input.disabled = true;
    try {
      if (file.size > 20 * 1024 * 1024) throw new Error("El archivo supera los 20 MB");
      const backup = JSON.parse(await file.text());
      if (input.isConnected) await reviewFirst({ backup });
    } catch (error) { toast(error instanceof SyntaxError ? "No se ha podido leer el JSON" : error.message); }
    finally { input.disabled = false; }
  },
  async kavita(input) {
    const file = input.files[0];
    input.value = "";
    if (!file) return;
    const panel = document.getElementById("kavita-preview");
    kavitaDraft = null;
    panel.textContent = "Revisando…";
    input.disabled = true;
    try {
      if (file.size > 400000) throw new Error("Máximo 400 kB por archivo de prueba");
      const snapshot = JSON.parse(await file.text());
      const rows = await api("POST", "kavita/preview", snapshot);
      if (!panel.isConnected) return;
      kavitaDraft = { snapshot, rows };
      panel.innerHTML = String(views.kavitaPreview(rows));
      panel.scrollIntoView({ block: "start" });
    } catch (error) {
      panel.textContent = error instanceof SyntaxError ? "No se ha podido leer el JSON" : error.message;
    } finally { input.disabled = false; }
  },
  async "scan-photo"(input) {
    const file = input.files[0];
    input.value = "";
    if (!file) return;
    $("scan-says").textContent = "Leyendo el código…";
    const code = await scanPhoto(file).catch(() => null);
    if (!input.isConnected) return;
    if (!code) { $("scan-says").textContent = "No he leído el código. Acércate más, de frente y con luz."; return; }
    onCode(code);
  },
  async barcode(input) {
    const file = input.files[0];
    if (!file) return;
    input.value = "";
    const ask = document.getElementById("ask"), status = document.getElementById("scan-status");
    ask.value = "";
    ask.oninput();
    const pending = shopAsk;
    status.textContent = "Leyendo el código…";
    const code = await scanPhoto(file).catch(() => null);
    if (!input.isConnected || pending !== shopAsk) return;
    if (!code) {
      status.textContent = "No he leído un ISBN claro. Acerca las barras o pega las 13 cifras.";
      return;
    }
    ask.value = code;
    ask.oninput();
    ask.blur();
    scrollTo(0, 0);
  },
  restore(input) {
    const file = input.files[0];
    input.value = "";
    if (!file || !confirm("¿Importar la colección? Se sustituirán los datos de ejemplo.")) return;
    run(async () => {
      if (file.size > 20 * 1024 * 1024) throw new Error("El archivo supera los 20 MB");
      let data;
      try { data = JSON.parse(await file.text()); }
      catch { throw new Error("No se ha podido leer el JSON"); }
      return api("POST", "importar", data);
    }, r => `Importados ${r.volumes} tomos y ${r.wishes} deseos`);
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
  async photo(input) {
    const guided = route()[0] === "inicio";
    const [file] = input.files;
    if (!file) return;
    const form = new FormData();
    form.append("foto", file);
    view.innerHTML = String(html`<p class="reading" role="status">Leyendo los lomos…</p>`);
    try { shot = await api("POST", "fotos", form); location.hash = `#/foto/${shot.id}${guided ? "/inicio" : ""}`; state = await api("GET", "estado"); }
    catch (error) { await draw(); toast(error.message); }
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

const localActions = new Set(["gaps", "tick", "skip", "first-back", "close", "volume", "shop-clear", "shop-pick", "kavita-cancel", "found-pick", "found-back", "by-hand", "vol", "vol-more", "scan-camera", "scan-light", "scan-drop"]);
document.addEventListener("click", e => {
  const control = e.target.closest("[data-do], [data-change], [download], button[type=submit]");
  if (!control || !readOnly()) return;
  const { do: action, change } = control.dataset;
  if (localActions.has(action) || ["barcode", "theme"].includes(change)) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  toast(blocked);
}, true);
document.addEventListener("click", (e) => { const el = e.target.closest("[data-do]"); if (el) actions[el.dataset.do](el); });
document.addEventListener("change", (e) => { const name = e.target.dataset.change; if (name) changes[name](e.target); else if (e.target.closest(".prop")) countPhoto(); });
document.addEventListener("input", (e) => {
  if (e.target.closest(".prop")) countPhoto();
  const row = e.target.closest("#scans li");
  if (!row) return;
  scans = scans.map((r) => (r.isbn === row.dataset.isbn ? scan.edit({ ...r, step: "listo" }, e.target.name, e.target.value) : r));
  scan.keep(scans);
  const now = scans.find((r) => r.isbn === row.dataset.isbn);
  row.querySelector(".says").textContent = scan.says(now);
  row.classList.toggle("ask", !scan.whole(now));
  if (!now.cover) row.querySelector("img")?.remove();
});
document.addEventListener("submit", async (e) => {
  const name = e.target.dataset.submit;
  if (!name) return;
  e.preventDefault();
  if (readOnly()) return toast(blocked);
  const button = e.target.querySelector("button:not([type=button])");
  button.disabled = true;
  await submits[name](Object.fromEntries(new FormData(e.target)), e.target);
  button.disabled = false;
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
    // Conserva cualquier formulario abierto y la consulta de Tienda.
    if (!document.getElementById("sheet").open && !["anadir", "foto", "escanear"].includes(route()[0]) && !kavitaDraft && !firstDraft) await draw();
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
narrow.addEventListener("change", () => { if (state && ["", "estante"].includes(route()[0])) draw(); });
document.addEventListener("visibilitychange", () => { // con la app detrás, la cámara se apaga
  if (route()[0] === "escanear" && $("video")) document.hidden ? stopCamera() : openCamera();
});
document.addEventListener("visibilitychange", () => { if (!document.hidden && ["", "estante", "pendiente", "prestados", "lectura"].includes(route()[0]) && !document.getElementById("sheet").open) refresh().catch(() => {}); });

cat.wake();
try {
  await refresh();
  cat.arrive();
  catalog = await api("GET", "catalogo").catch(() => []);
  fillTitles();
} catch {
  view.innerHTML = String(html`<h1>No llego a MangaDõ</h1><p class="lead">El programa no contesta. Comprueba que está arrancado y recarga.</p>`);
}
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
