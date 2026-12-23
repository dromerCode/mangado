// El gato de los huecos: su dibujo, por piezas sueltas, y lo que hace. Cómo se mueve cada pieza está en cat.css.
import { raw } from "./lib.js";

// El juguete de cada sección. El gato apoya las patas en la línea del título y le da con la zarpa.
const toys = {
  deseos: '<path class="sun" d="m14 8 3 8 9 2-7 6 1 9-7-5-8 4 2-9-5-7 9-1z"/><path class="spark" d="M26 5v6m-3-3h6"/><path class="spark late" d="M3 2v6m-3-3h6"/>',
  pendiente: '<path class="sun" d="M2 44V24l17-4 5 24z"/><path d="M8 29l8-2m-7 7 7-2"/><path class="spark" d="M6 17 2 11m10 4 1-7m6 7 5-5"/>',
  anadir: '<path class="sun" d="M8 17h8v8h8v8h-8v8H8v-8H0v-8h8z"/>',
  datos: '<path class="sun bar" d="M0 44V32h6v12"/><path class="sun bar" d="M9 44V14h6v30"/><path class="sun bar" d="M18 44V24h6v20"/>',
  lectura: '<path class="sun" d="M2 22q8 0 12 4 4-4 12-4v18q-8 0-12 4-4-4-12-4z"/><path class="sun leaf" d="M14 26q4-4 12-4v18q-8 0-12 4z"/><path class="spark" d="M6 14l-2-4m9 2V6m7 8 3-5"/>',
  tienda: '<path class="sun" d="M1 44l2-21h18l3 21z"/><path d="M8 28v-9a4 4 0 1 1 8 0v9"/>',
  escanear: '<path d="M0 22v-6h6m12 0h6v6M0 36v6h6m12 0h6v-6M5 22v14m4-14v14m6-14v14m4-14v14"/><path class="laser" stroke="var(--obi)" d="M-1 29h26"/>',
};
const tilt = { deseos: 14, escanear: -12 };

export function cat(scene = "") {
  const toy = toys[scene] || "", resting = scene === "siesta", curled = resting || scene === "lectura";
  return raw(`<svg class="cat${resting ? " resting" : ""}" data-scene="${scene}" viewBox="${toy ? "-2" : "22"} 0 ${toy ? 147 : 123} 55" aria-hidden="true">
    ${toy && `<g class="toy" stroke-width="2.3">${toy}</g>`}
    <g class="whole">
    <path class="tail${curled ? " curled" : ""}" d="${curled ? "M94 37Q120 44 131 35C146 20 119 11 123 26" : "M94 37C113 36 109 9 122 10c8 0 13 14 18 0"}" stroke-width="9"/>
    <g class="body"><path fill="currentColor" d="M45 43C48 34 62 18 85 18c17 0 24 11 22 20q-1 6-9 6H44Z"/>
    <path stroke="var(--paper)" stroke-width="2.5" d="M65 24q6 10-4 17"/></g>
    <g transform="rotate(${tilt[scene] || 0} 48 32)"><g class="face">
    <path class="ear" fill="currentColor" d="M31 27 32 9q0-3 3-1l9 9Z"/><path class="ear right" fill="currentColor" d="m53 17 10-9q2-2 2 1l-1 16Z"/>
    <path fill="currentColor" d="M31 27q3-8 13-10 5-1 9 0 9 2 11 8c6 19-9 18-17 18-12 0-21-3-16-16Z"/>
    <g class="open"><g fill="var(--gold)"><ellipse cx="40" cy="30" rx="5" ry="5.6"/><ellipse cx="55" cy="30" rx="5" ry="5.6"/></g><path class="pupils" stroke="#102e39" stroke-width="3" d="M39 28v4m15-4v4"/></g>
    <path class="shut" stroke="var(--gold)" stroke-width="3" d="M36 31q4-6 8 0m7 0q4-6 8 0"/>
    <path d="M46 35h3l-1.5 1Z" stroke="var(--paper)" stroke-width="1.4"/>
    <path class="whiskers" d="M33 33l-9-2m9 6-9 1m40-6 8-2m-8 6 9 1" stroke-width="1.6"/></g></g>
    <path d="M85 40h8" stroke-width="10"/><path d="M84 33q-8 0-8 8" stroke="var(--paper)" stroke-width="1.5"/>
    <g class="paw back"><path d="M59 42v4" stroke-width="10"/><path d="M57 46v2m4-2v2" stroke="var(--paper)" stroke-width="1.5"/></g>
    <g class="paw"><path d="M36 42v6" stroke-width="10"/><path d="M33 48v2m4-2v3" stroke="var(--paper)" stroke-width="1.5"/></g>
    </g>
    <g class="zeds" stroke-width="2.5"${resting ? "" : ' transform="translate(66 -4)"'}><path d="M28 12h-7l7-7h-7"/><path d="M15 7H5L15-4H5"/></g>
    <path class="heart" fill="var(--obi)" stroke="none" d="M48 4c-3-3-8-6-8-10a4 4 0 0 1 8-2 4 4 0 0 1 8 2c0 4-5 7-8 10z"/>
  </svg>`);
}

// --- lo que hace --------------------------------------------------------------------------------------------------
const NAP = 40000, LOOK = 2500;
const all = () => document.querySelectorAll(".cat");

/** Le pone un gesto que dura `ms` y se le pasa. Repetirlo lo vuelve a empezar. */
function gesture(el, name, ms) {
  clearTimeout(el[name]);
  el.classList.remove(name);
  void el.getBoundingClientRect();
  el.classList.add(name);
  el[name] = setTimeout(() => el.classList.remove(name), ms);
}
/** Entra andando por la derecha. Solo al cambiar de pantalla. */
export const arrive = () => document.querySelectorAll("#view .cat").forEach((el) => gesture(el, "arriving", 1000));
/** Salta de alegría: hay un tomo nuevo, o le has acariciado. */
export const cheer = () => all().forEach((el) => gesture(el, "happy", 1300));

/** Mira hacia un punto de la pantalla, o al frente si no hay. */
function lookAt(point) {
  for (const el of all()) {
    let x = 0, y = 0;
    if (point) {
      const box = el.querySelector(".open").getBoundingClientRect();
      const dx = point.x - box.x - box.width / 2, dy = point.y - box.y - box.height / 2, far = Math.hypot(dx, dy);
      const pull = Math.min(1, far / 60) / (far || 1);
      x = dx * pull;
      y = dy * pull;
    }
    el.style.setProperty("--x", x.toFixed(2));
    el.style.setProperty("--y", y.toFixed(2));
  }
}

/** Se queda atento a la página. Se llama una vez. */
export function wake() {
  let nap = 0, calm = 0, frame = 0, asleep = false;
  const awake = () => {
    clearTimeout(nap);
    nap = setTimeout(() => { asleep = true; all().forEach((el) => el.classList.add("dozing")); }, NAP);
    if (!asleep) return;
    asleep = false;
    document.querySelectorAll(".cat.dozing").forEach((el) => { el.classList.remove("dozing"); gesture(el, "startled", 500); });
  };
  const watch = (point) => {
    awake();
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => lookAt(point));
    clearTimeout(calm);
    calm = setTimeout(() => lookAt(null), LOOK);
  };
  const quiet = { passive: true };
  for (const name of ["pointermove", "pointerdown"]) addEventListener(name, (e) => watch({ x: e.clientX, y: e.clientY }), quiet);
  for (const name of ["scroll", "keydown"]) addEventListener(name, awake, quiet);
  // Al escribir, mira lo que escribes.
  addEventListener("input", (e) => {
    const box = e.target.getBoundingClientRect?.();
    if (box) watch({ x: box.x + Math.min(box.width, 40 + (e.target.value?.length || 0) * 10), y: box.y + box.height / 2 });
  });
  addEventListener("click", (e) => {
    const el = e.target.closest?.(".cat");
    if (!el || el.closest("button")) return;
    navigator.vibrate?.(15);
    gesture(el, "happy", 1300);
  });
  awake();
}
