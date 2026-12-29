// El arranque y lo que se toca: cada botón, formulario o campo dice en su HTML qué hace, y aquí está la lista.
import * as cat from "./cat.js";
import { change, findCovers, note, put } from "./doing.js";
import * as finding from "./finding.js";
import { $, api, blocked, html, plural, readOnly, toast } from "./lib.js";
import { draw, go, refresh, run, setCatalog } from "./pages.js";
import * as scanning from "./scanning.js";
import * as sheets from "./sheets.js";
import { hold, stage } from "./shelf.js";
import { route, seriesOf, setState, state } from "./state.js";

const actions = {
  ...scanning.actions,
  ...finding.actions,
  skip: () => $("view").focus(),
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
  "scan-ok": async (el) => {
    const items = scanning.readyScans();
    if (!items) return;
    el.disabled = true;
    const to = el.value, where = to === "tengo" ? "en la estantería" : "en Quiero";
    const done = await run(() => note(to, items).then((r) => { scanning.clearScans(); return r; }), (r) => `${plural(r.added, "tomo nuevo", "tomos nuevos")} ${where}`, null, () => (to === "tengo" ? "#/" : "#/quiero"));
    if (!done) el.disabled = false;
  },
};

const submits = {
  more: (f, form) => put(seriesOf(form), f.numbers, f.state),
  series(f) {
    const { chosen } = finding.asked, item = { title: f.title, numbers: f.numbers, ...(chosen && { author: chosen.author.slice(0, 200), cover: { id: chosen.id, original: chosen.original.slice(0, 300), lang: chosen.lang } }) };
    return run(() => note(f.state, [item]), `${f.title}, ${f.state === "tengo" ? "a la estantería" : "a Quiero"}`, null, (r) => (f.state === "tengo" ? `#/serie/${r.series[0]}` : "#/quiero"));
  },
  covers: (f, form) => f.q.trim() && findCovers(seriesOf(form), f.q.trim()),
  edit: (f, form) => run(() => api("PATCH", `series/${form.dataset.series}`, { title: f.title, published: Number(f.published) || 0 }), "Guardado"),
};

const changes = {
  ...scanning.changes,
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

// Sin conexión se puede mirar, pero no cambiar: se bloquea antes de abrir selectores, borrar formularios o navegar tras una acción.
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
  if (row) scanning.editScan(row, e.target.name, e.target.value);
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
const install = $("install");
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

const offline = $("offline");
addEventListener("offline", () => { offline.hidden = false; });
let checking = false;
async function reconnect() {
  if (checking || offline.hidden || !navigator.onLine) return;
  checking = true;
  try {
    const latest = await api("GET", "estado");
    if (readOnly()) return;
    setState(latest);
    if (!$("sheet").open && route()[0] !== "anadir") await draw(); // en Añadir se conserva lo que estés haciendo
    toast("Conexión recuperada. Colección actualizada");
  } catch { offline.hidden = false; }
  finally { checking = false; }
}
// La red del service worker puede tardar un poco más que la de la pestaña.
addEventListener("online", () => setTimeout(reconnect, 400));
// Algunos móviles recuperan la red sin emitir online al reactivar una pestaña.
setInterval(() => { if (!offline.hidden && navigator.onLine) reconnect(); }, 5000);
$("retry").onclick = () => navigator.onLine ? reconnect() : toast(blocked);
addEventListener("hashchange", go);
matchMedia("(max-width: 700px)").addEventListener("change", () => { if (state && !route()[0]) draw(); });
document.addEventListener("visibilitychange", () => { // con la app detrás, la cámara se apaga
  if (route()[0] === "anadir" && $("video")) document.hidden ? scanning.watching() && scanning.closeCamera() : scanning.greet(finding.idle);
  else if (!document.hidden && ["", "quiero"].includes(route()[0]) && !$("sheet").open) refresh().catch(() => {});
});

cat.wake();
hold(new Promise(() => {})); // hasta que se sepa qué hay
try {
  await refresh();
  cat.arrive();
  setCatalog(await api("GET", "catalogo").catch(() => []));
} catch {
  hold();
  $("view").innerHTML = String(html`<h1>No llego a MangaDõ</h1><p class="lead">El programa no contesta. Comprueba que está arrancado y recarga.</p>`);
}
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
