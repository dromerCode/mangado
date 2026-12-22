// Estado, rutas y acciones. Tras cada cambio se vuelve a pedir el estado entero: es pequeño y así no hay dos verdades.
import { api, blocked, readOnly, html, number, plural, ranges, toast } from "./lib.js";
import { ICONS } from "./parts.js";
import { scanPhoto } from "./isbn.js";
import { plain } from "./search.js";
import * as sheets from "./sheets.js";
import * as views from "./views.js";

const view = document.getElementById("view"), nav = document.getElementById("nav");
let state = null, catalog = [], shot = null, shopAsk = { text: "", picked: null };

const TABS = [["", "Estante", ICONS.shelf], ["pendiente", "Pendiente", ICONS.pending], ["anadir", "Añadir", ICONS.add], ["deseos", "Deseos", ICONS.wish], ["tienda", "Tienda", ICONS.shop]];
const route = () => location.hash.replace(/^#\/?/, "").split("/");
const seriesOf = (el) => state.series.find((s) => s.id === Number(el.dataset.series));
const places = () => [...new Set(state.series.map((s) => s.location).filter(Boolean))];

function drawNav(name) {
  const count = state.notices.length + views.loans(state).filter(item => item.overdue).length;
  if (name === "estante" || name === "lectura") name = "";
  if (name === "prestados") name = "pendiente";
  nav.innerHTML = html`${TABS.map(([path, label, icon]) => html`<a href="#/${path}" class="${path === "anadir" && "plus"}" ${path === name && html`aria-current="page"`}
    aria-label="${label}${path === "pendiente" && count > 0 && `, ${plural(count, "aviso", "avisos")}`}">${icon}${path !== "anadir" && html`<span>${label}</span>`}${path === "pendiente" && count > 0 && html`<b>${count}</b>`}</a>`)}`;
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
  if (list) list.innerHTML = html`${[...new Set([...state.series.filter((s) => !s.demo).map((s) => s.title), ...catalog.map((c) => c.title)])].map((t) => html`<option value="${t}">`)}`;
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

async function draw() {
  firstDraft = null;
  kavitaDraft = null;
  const [name, id] = route();
  drawNav(name);
  if (name === "foto") {
    try { if (shot?.id !== id) shot = await api("GET", `fotos/${encodeURIComponent(id)}`); }
    catch (error) { toast(error.message); location.hash = "#/anadir"; return; }
  }
  const page = { "": views.home, inicio: views.first, guardado: views.completeFirst, salud: views.health, serie: views.series, lectura: views.reading, pendiente: views.pending, prestados: views.borrowed, deseos: views.wishes, tienda: views.shop, anadir: views.add, datos: views.data }[name];
  view.innerHTML = String(name === "foto" ? views.photo(state, shot, route()[2] === "inicio") : (page || views.home)(state, id));
  if (name === "tienda") {
    const ask = document.getElementById("ask");
    ask.value = shopAsk.text;
    ask.oninput = () => {
      document.getElementById("scan-status").textContent = "";
      shopAsk = { text: ask.value, picked: null }; drawShop(); };
    if (!ask.value) ask.focus({ preventScroll: true });
    drawShop();
  }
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
  const paint = async () => {
    await draw();
    if (name !== "tienda") {
      const heading = view.querySelector("h1") || view;
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
    scrollTo(0, 0);
  };
  if (document.startViewTransition && name !== "tienda" && !matchMedia("(prefers-reduced-motion: reduce)").matches) document.startViewTransition(paint);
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
  edit: (el) => sheets.edit(seriesOf(el), places()),
  own: (el) => { const s = seriesOf(el), n = Number(el.dataset.n); return run(() => own(s.id, n, true), `${s.title} ${n}, a la estantería`, () => own(s.id, n, false)); },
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
    const location_ = document.getElementById("place").value;
    const items = rows.map((r) => ({ title: r.title, numbers: r.numbers, author: r.author, location: location_, ...(r.series_id && { series_id: r.series_id }), ...(r.isbn && { isbn: r.isbn }) }));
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
    const mine = state.series.find((s) => !s.demo && plain(s.title) === plain(f.title));
    if (mine) {
      if (!f.numbers) { location.hash = `#/serie/${mine.id}`; return toast("Esa ya la tenías"); }
      return run(() => api("PUT", `series/${mine.id}/tomos`, { numbers: f.numbers }).then((r) => { location.hash = `#/serie/${mine.id}`; return r; }), (r) => `Ya tenías la serie. Añadidos: ${ranges(r.numbers)}`);
    }
    return run(() => api("POST", "series", { ...f, published: number(f.published) }).then((r) => { location.hash = `#/serie/${r.id}`; return r; }), `${f.title}, a la estantería`);
  },
  announce: (f, form) => run(() => api("PATCH", `series/${form.dataset.series}/tomos/${f.n}`, { release_date: f.release_date }), "Apuntado. Te aviso cuando salga"),
  volume(f, form) {
    const body = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, k === "price" ? number(v) : v || null]));
    return run(() => api("PATCH", `series/${form.dataset.series}/tomos/${form.dataset.n}`, body), "Guardado");
  },
  edit(f, form) {
    const { color, motif, font, follow, published, ...rest } = f;
    return run(() => api("PATCH", `series/${form.dataset.series}`, { ...rest, published: number(published), follow: follow === "on", look: { color: Number(color), motif, font: Number(font) } }), "Guardado");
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
// Una parada de Tab por serie en la estantería, incluso con cientos de tomos.
view.addEventListener("focusin", event => {
  const run = event.target.closest(".run");
  if (!run) return;
  for (const book of run.querySelectorAll(".spine")) book.tabIndex = book === event.target ? 0 : -1;
});
view.addEventListener("keydown", event => {
  const book = event.target.closest(".run .spine");
  if (!book || event.altKey || event.ctrlKey || event.metaKey) return;
  const target = { ArrowRight: book.nextElementSibling, ArrowLeft: book.previousElementSibling,
    Home: book.parentElement.firstElementChild, End: book.parentElement.lastElementChild }[event.key];
  if (target) { event.preventDefault(); target.focus(); }
});

const localActions = new Set(["skip", "first-back", "close", "volume", "shop-clear", "shop-pick", "kavita-cancel"]);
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
document.addEventListener("input", (e) => { if (e.target.closest(".prop")) countPhoto(); });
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
    if (!document.getElementById("sheet").open && !["anadir", "foto"].includes(route()[0]) && !kavitaDraft && !firstDraft) await draw();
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
document.addEventListener("visibilitychange", () => { if (!document.hidden && ["", "estante", "pendiente", "prestados", "lectura"].includes(route()[0]) && !document.getElementById("sheet").open) refresh().catch(() => {}); });

try {
  await refresh();
  catalog = await api("GET", "catalogo").catch(() => []);
  fillTitles();
} catch {
  view.innerHTML = String(html`<h1>No llego a MangaDõ</h1><p class="lead">El programa no contesta. Comprueba que está arrancado y recarga.</p>`);
}
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
