// Escribir en Añadir: contestar al momento, buscar la portada y preparar lo que se apunta. adding.js pone las cuentas y el HTML.
import * as adding from "./adding.js";
import { codeIn, validISBN } from "./isbn.js";
import { $, api, readOnly } from "./lib.js";
import { closeCamera, countScans, onCode, openCamera, say } from "./scanning.js";
import { state } from "./state.js";

const nothing = { text: "", picked: null, other: false, options: [], done: null, title: "", numbers: [], chosen: undefined };
export let asked = nothing; // lo que se escribe; `chosen` null es una serie nueva sin portada
export const forget = () => { asked = nothing; };
/** Ni has escrito ni has elegido nada: el escáner está libre. */
export const idle = () => !asked.text && asked.chosen === undefined;

let typing = 0;
/** Con el móvil, escribir aparta el escáner. En pantallas anchas caben los dos (app.css). */
const asking = (yes) => $("asking").classList.toggle("asking", yes);
/** Pinta la respuesta mientras se escribe y, si la serie no es tuya, busca su portada. */
export function wireAdding() {
  clearTimeout(typing);
  const ask = $("q");
  asking(!idle());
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
  $("vols").innerHTML = String(adding.grid(text, size));
}

export const actions = {
  rescan: () => { forget(); $("q").value = ""; wireAdding(); openCamera(); },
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
