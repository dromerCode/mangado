// Los libros en 3D: qué cara tiene cada uno y dónde va. Solo cuentas; quien los mueve es stage.js.
import { ranges } from "./lib.js";
import { labels } from "./reading.js";
import { COLORS, WIDTHS, lookOf } from "./spine.js";

const FLAT = .66; // proporción de un tomo sin portada
const TURN = { left: -76, right: -86 };

const light = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4));
  return .2126 * r + .7152 * g + .0722 * b;
};
/** Blanco o negro, lo que más contraste: con uno de los dos siempre se llega a 4,5. */
export const inkOn = (hex) => (light(hex) > .179 ? "#000000" : "#ffffff");

/** La cara de un tomo. El color elegido a mano manda; si no, el de su portada; si no tiene, el del dibujo. */
export function look(s, n) {
  const drawn = lookOf(s), cover = s.covers?.[n], [paint, , , ink] = COLORS[drawn.color];
  const picked = s.look?.color != null || !cover;
  const bg = picked ? paint : cover.color;
  return { bg, ink: picked ? ink : inkOn(bg), font: drawn.font, image: cover ? `/api/portadas/${cover.id}` : null, ratio: cover?.ratio || FLAT };
}

const SAYS = { tienes: "lo tienes", falta: "te falta", viene: "no ha salido", digital: "solo en Kavita" };

export function volumeBooks(s) {
  const { owned, missing, upcoming } = s.summary, digital = s.kavita?.numbers || [];
  const mine = new Set(owned), late = new Set(missing), soon = new Set(upcoming), files = new Set(digital);
  return [...new Set([...owned, ...missing, ...upcoming, ...digital])].sort((a, b) => a - b).map((n) => {
    const state = mine.has(n) ? "tienes" : late.has(n) ? "falta" : soon.has(n) ? "viene" : "digital";
    const v = s.volumes.find((x) => x.number === n), read = v?.progress || "sin_leer";
    const reads = state === "tienes" || files.has(n) || read !== "sin_leer";
    const label = [`Tomo ${n}`, SAYS[state], s.title, state !== "digital" && files.has(n) && "en Kavita", reads && labels[read], v?.borrower && `prestado a ${v.borrower}`].filter(Boolean).join(", ");
    return { key: `${s.id}-${n}`, s, n, state, read, label };
  });
}

/** Un libro por serie. Enseña el tomo que estés leyendo o el primero que tenga portada. */
export function seriesBooks(state) {
  const books = state.series.map((s) => {
    const { owned, missing } = s.summary, seen = (n) => s.covers?.[n];
    const reading = s.volumes.find((v) => v.progress === "leyendo" && seen(v.number))?.number;
    const n = reading ?? owned.find(seen) ?? Object.keys(s.covers || {}).map(Number)[0] ?? owned[0] ?? 1;
    const label = owned.length ? `${s.title}, en papel ${ranges(owned)}${missing.length ? `, faltan ${ranges(missing)}` : ""}` : `${s.title}, ninguno en papel`;
    return { key: `s${s.id}`, s, n, state: owned.length ? "tienes" : "viene", home: true, label };
  });
  return [...books.filter((b) => b.s.summary.owned.length), ...books.filter((b) => !b.s.summary.owned.length)];
}

/** Huecos para la estantería vacía: tocar el del centro lleva a Añadir. */
export function ghosts() {
  const summary = { owned: [], missing: [], upcoming: [], published: 1 };
  return Array.from({ length: 7 }, (_, i) => ({ key: `hueco-${i}`, s: { id: null, title: "", look: {}, covers: {}, volumes: [], summary }, n: 1, state: "viene", read: "sin_leer", ghost: true, label: "Añadir la primera serie" }));
}

/** Medidas de cada libro para un alto dado. `x` es su sitio en la fila de lomos, sin contar el hueco del centro. */
export function layout(books, height, narrow) {
  const home = books[0]?.home, gap = narrow ? 4 : home ? 16 : 7;
  let x = 0;
  const out = books.map((b) => {
    const thick = home ? Math.min(.2, .115 + b.s.summary.owned.length * .0045) : narrow ? .1 : .098;
    const t = Math.round(height * thick), w = Math.round(height * look(b.s, b.n).ratio), at = x + t / 2;
    x += t + gap;
    return { ...b, t, w, x: at };
  });
  return { books: out, height, gap, air: narrow ? 20 : 74 };
}

const between = (a, b, k) => a + (b - a) * k;
/** Punto de la fila que queda en el centro para una posición con decimales. */
export function centre(books, pos) {
  const i = Math.max(0, Math.min(books.length - 1, Math.floor(pos))), j = Math.min(books.length - 1, i + 1);
  return between(books[i].x, books[j].x, pos - i);
}
/** Ancho del libro abierto en esa posición: entre dos libros, una mezcla. */
function open(books, pos) {
  const i = Math.max(0, Math.min(books.length - 1, Math.floor(pos))), j = Math.min(books.length - 1, i + 1);
  return between(books[i].w - books[i].t, books[j].w - books[j].t, pos - i);
}

export function place(book, i, pos, x0, g) {
  const d = i - pos, near = Math.min(1, Math.abs(d)), k = near * near * (3 - 2 * near), side = Math.sign(d);
  return {
    x: k ? book.x - x0 + side * k * (open(g.books, pos) / 2 + g.air) : 0,
    z: between(60, -book.w / 2, k),
    turn: k ? k * (side < 0 ? TURN.left : TURN.right) : 0,
    focus: Math.max(0, 1 - k * 2.2),
  };
}

export const windowOf = (length, pos, reach) => [Math.max(0, Math.round(pos) - reach), Math.min(length - 1, Math.round(pos) + reach)];

/** Letra del lomo para que el título quepa. Las letras japonesas ocupan un cuadrado entero. */
export function titleSize(title, font, t, h) {
  const ems = [...title].reduce((sum, c) => sum + (c > "\u2e7f" ? 1.05 : WIDTHS[font]), 0);
  return Math.max(7, Math.min(t * .62, (h * .55) / ems));
}
