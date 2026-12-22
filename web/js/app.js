// Estado, rutas y acciones. Tras cada cambio se vuelve a pedir el estado entero: es pequeño y así no hay dos verdades.
import { api, html, number, plural, ranges, toast } from "./lib.js";
import { ICONS } from "./parts.js";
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
  nav.innerHTML = html`${TABS.map(([path, label, icon]) => html`<a href="#/${path}" class="${path === "anadir" && "plus"}" ${path === name && html`aria-current="page"`}
    aria-label="${label}${path === "pendiente" && state.notices.length > 0 && `, ${plural(state.notices.length, "aviso", "avisos")}`}">${icon}${path !== "anadir" && html`<span>${label}</span>`}${path === "pendiente" && state.notices.length > 0 && html`<b>${state.notices.length}</b>`}</a>`)}`;
}

function drawShop() {
  document.getElementById("found").innerHTML = html`${views.shopResults(state, shopAsk.text, shopAsk.picked)}`;
}

function fillTitles() {
  const list = document.getElementById("titles");
  if (list) list.innerHTML = html`${[...new Set([...state.series.filter((s) => !s.demo).map((s) => s.title), ...catalog.map((c) => c.title)])].map((t) => html`<option value="${t}">`)}`;
}

async function draw() {
  const [name, id] = route();
  drawNav(name);
  if (name === "foto") {
    try { if (shot?.id !== id) shot = await api("GET", `fotos/${encodeURIComponent(id)}`); }
    catch (error) { toast(error.message); location.hash = "#/anadir"; return; }
  }
  const page = { "": views.home, serie: views.series, pendiente: views.pending, deseos: views.wishes, tienda: views.shop, anadir: views.add, datos: views.data }[name];
  view.innerHTML = String(name === "foto" ? views.photo(state, shot) : (page || views.home)(state, id));
  if (name === "tienda") {
    const ask = document.getElementById("ask");
    ask.value = shopAsk.text;
    ask.oninput = () => { shopAsk = { text: ask.value, picked: null }; drawShop(); };
    ask.focus({ preventScroll: true });
    drawShop();
  }
  fillTitles();
  if (name === "foto") countPhoto();
}

async function refresh() {
  state = await api("GET", "estado");
  await draw();
}

async function go() {
  sheets.close();
  const [name] = route();
  if (name === "tienda") shopAsk = { text: "", picked: null };
  const paint = async () => { await draw(); scrollTo(0, 0); };
  if (document.startViewTransition && name !== "tienda" && !matchMedia("(prefers-reduced-motion: reduce)").matches) document.startViewTransition(paint);
  else await paint();
  if (name !== "tienda") view.focus({ preventScroll: true });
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

const actions = {
  close: () => sheets.close(),
  volume: (el) => sheets.volume(seriesOf(el), Number(el.dataset.n)),
  announce: (el) => sheets.volume(seriesOf(el), Number(el.dataset.n), true),
  edit: (el) => sheets.edit(seriesOf(el), places()),
  own: (el) => { const s = seriesOf(el), n = Number(el.dataset.n); return run(() => own(s.id, n, true), `${s.title} ${n}, a la estantería`, () => own(s.id, n, false)); },
  disown: (el) => { const s = seriesOf(el), n = Number(el.dataset.n); return run(() => own(s.id, n, false), `${s.title} ${n} fuera de la estantería`, () => own(s.id, n, true)); },
  dismiss: (el) => { const path = `series/${el.dataset.series}/tomos/${el.dataset.n}`; return run(() => api("PATCH", path, { dismissed: true }), "Aviso quitado. Sigue en Huecos", () => api("PATCH", path, { dismissed: false })); },
  delete: (el) => { const s = seriesOf(el); location.hash = "#/"; return run(() => api("DELETE", `series/${s.id}`), `«${s.title}» borrada`, () => api("POST", `series/${s.id}/recuperar`)); },
  "wish-new": (el) => { const s = seriesOf(el); sheets.wish(s ? { title: s.title, series_id: s.id, number: Number(el.dataset.n) } : {}); },
  "wish-edit": (el) => sheets.wish(state.wishes.find((w) => w.id === Number(el.dataset.id))),
  "wish-delete": (el) => run(() => api("DELETE", `deseos/${el.dataset.id}`), "Deseo quitado", () => api("POST", `deseos/${el.dataset.id}/recuperar`)),
  "demo-clear": () => confirm("¿Quitar las series y deseos de ejemplo? Lo que hayas añadido tú se queda.") && run(() => api("DELETE", "ejemplo"), "Ejemplo quitado"),
  "demo-load": () => run(() => api("POST", "ejemplo"), "Ejemplo cargado"),
  "shop-pick": (el) => {
    shopAsk.picked = { id: Number(el.dataset.series), n: el.dataset.n ? Number(el.dataset.n) : null };
    document.activeElement.blur();
    drawShop();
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
  button.textContent = n ? `Añadir ${plural(n, "tomo", "tomos")}` : "Añadir";
}

const submits = {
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
  async photo(input) {
    const [file] = input.files;
    if (!file) return;
    const form = new FormData();
    form.append("foto", file);
    view.innerHTML = String(html`<p class="reading" role="status">Leyendo los lomos…</p>`);
    try { shot = await api("POST", "fotos", form); location.hash = `#/foto/${shot.id}`; state = await api("GET", "estado"); }
    catch (error) { await draw(); toast(error.message); }
  },
  theme(select) {
    if (select.value) document.documentElement.dataset.theme = select.value; else delete document.documentElement.dataset.theme;
    try { select.value ? localStorage.setItem("mangado.tema", select.value) : localStorage.removeItem("mangado.tema"); } catch { /* da igual */ }
  },
};

document.addEventListener("click", (e) => { const el = e.target.closest("[data-do]"); if (el) actions[el.dataset.do](el); });
document.addEventListener("change", (e) => { const name = e.target.dataset.change; if (name) changes[name](e.target); else if (e.target.closest(".prop")) countPhoto(); });
document.addEventListener("input", (e) => { if (e.target.closest(".prop")) countPhoto(); });
document.addEventListener("submit", async (e) => {
  const name = e.target.dataset.submit;
  if (!name) return;
  e.preventDefault();
  const button = e.target.querySelector("button:not([type=button])");
  button.disabled = true;
  await submits[name](Object.fromEntries(new FormData(e.target)), e.target);
  button.disabled = false;
});
addEventListener("hashchange", go);
document.addEventListener("visibilitychange", () => { if (!document.hidden && ["", "pendiente"].includes(route()[0]) && !document.getElementById("sheet").open) refresh().catch(() => {}); });

try {
  await refresh();
  catalog = await api("GET", "catalogo");
  fillTitles();
} catch {
  view.innerHTML = String(html`<h1>No llego a MangaDõ</h1><p class="lead">El programa no contesta. Comprueba que está arrancado y recarga.</p>`);
}
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
