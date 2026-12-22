// El dibujo de los lomos. Cada serie tiene una ilustración que CRUZA todos sus tomos, como las colecciones
// japonesas: si te falta uno, al dibujo le falta un trozo. Todo es SVG generado; no hay portadas de nadie.

// [fondo, motivo, detalle, tinta]
export const COLORS = [
  ["#D8352A", "#F4E9DC", "#1D1533", "#FFF8EF"], ["#F2B21B", "#1D1533", "#E2502F", "#1D1533"], ["#5A2BD0", "#FF7FA8", "#C9F0E4", "#FFFFFF"],
  ["#8FD0E8", "#FFFFFF", "#F06A4B", "#14304A"], ["#1F5B4C", "#A9CDA6", "#F0D98A", "#F5F2DC"], ["#2C3E8F", "#93B2F2", "#F6D9A8", "#FFFFFF"],
  ["#F5F1EA", "#E0567B", "#1D1533", "#1D1533"], ["#BFD9CF", "#F7F4EA", "#3F7A74", "#17403F"], ["#26304A", "#C96F3D", "#E9DCC3", "#F3EAD9"],
  ["#F29CB7", "#C7274F", "#FFF1F4", "#5B0F28"], ["#1D1533", "#8E7BFF", "#FF4F7B", "#FFFFFF"], ["#E8642C", "#FFD9A0", "#7A1E12", "#FFFFFF"],
];
export const FONTS = ["Dela Gothic One", "Shippori Mincho B1", "Zen Maru Gothic", "Kaisei Decol", "Potta One", "Yusei Magic"];
/** Ancho medio de una letra, en em: para que el título quepa entero en el lomo. */
export const WIDTHS = [.8, .58, .62, .6, .74, .62];
export const MOTIFS = ["luna", "sol", "rayos", "olas", "montes", "nubes", "puntos", "petalos"];

export function hash(text) {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.codePointAt(0), 16777619);
  return h >>> 0;
}

/** El aspecto de una serie: lo que se haya elegido a mano y, para lo demás, algo estable sacado del título. */
export function lookOf(series) {
  const h = hash(series.title), look = series.look || {};
  return {
    color: (look.color ?? h) % COLORS.length,
    motif: MOTIFS.includes(look.motif) ? look.motif : MOTIFS[(h >>> 8) % MOTIFS.length],
    font: (look.font ?? h >>> 16) % FONTS.length,
  };
}

function dice(seed) {
  let s = seed || 1;
  return (min = 0, max = 1) => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return min + (s / 4294967296) * (max - min); };
}

const DRAW = {
  luna(w, h, a, b, r) {
    const x = w * r(.3, .7), y = h * .4, R = Math.min(w * .3, h * .3);
    let stars = "";
    for (let i = 0; i < w / 9; i++) stars += `<circle cx="${r(0, w)}" cy="${r(0, h * .7)}" r="${r(.5, 1.6)}" fill="${b}"/>`;
    return `${stars}<circle cx="${x}" cy="${y}" r="${R}" fill="${a}"/><path d="M0 ${h * .8}Q${w * .25} ${h * .66} ${w * .5} ${h * .78}T${w} ${h * .72}V${h}H0z" fill="${b}"/>`;
  },
  sol(w, h, a, b, r) {
    const R = Math.min(w * .42, h * .42);
    return `<circle cx="${w / 2}" cy="${h * .46}" r="${R}" fill="${a}"/><path d="M0 ${h * .7}H${w}M0 ${h * .76}H${w}M0 ${h * .84}H${w}" stroke="${b}" stroke-width="${h * .018}"/>`;
  },
  rayos(w, h, a, b, r) {
    const x = w * r(.35, .65), y = h * .55, L = w + h;
    let d = "";
    for (let i = 0; i < 14; i++) { const t = (i / 14) * 6.2832 + .1; d += `M${x} ${y}L${x + Math.cos(t) * L} ${y + Math.sin(t) * L}L${x + Math.cos(t + .2) * L} ${y + Math.sin(t + .2) * L}z`; }
    return `<path d="${d}" fill="${a}"/><circle cx="${x}" cy="${y}" r="${h * .13}" fill="${b}"/>`;
  },
  olas(w, h, a, b) {
    let out = "";
    for (let row = 0; row < 5; row++) for (let x = -1; x < w / 36 + 1; x++) {
      const cx = x * 36 + (row % 2) * 18, cy = h * .58 + row * h * .12;
      out += `<g fill="none" stroke-width="3"><circle cx="${cx}" cy="${cy + 18}" r="18" fill="${row % 2 ? a : b}" stroke="none"/><circle cx="${cx}" cy="${cy + 18}" r="11" stroke="${row % 2 ? b : a}"/><circle cx="${cx}" cy="${cy + 18}" r="4" stroke="${row % 2 ? b : a}"/></g>`;
    }
    return out;
  },
  montes(w, h, a, b, r) {
    const ridge = (base, amp, color) => { let d = `M0 ${h}V${base}`; for (let x = 0; x <= w + 30; x += 30) d += `L${x} ${base - r(0, amp)}`; return `<path d="${d}V${h}z" fill="${color}"/>`; };
    return `<circle cx="${w * r(.2, .8)}" cy="${h * .28}" r="${h * .1}" fill="${b}"/>${ridge(h * .68, h * .26, a)}${ridge(h * .86, h * .14, b)}`;
  },
  nubes(w, h, a, b, r) {
    let out = `<circle cx="${w * r(.2, .8)}" cy="${h * .3}" r="${h * .12}" fill="${b}"/>`;
    for (let i = 0; i < w / 40 + 2; i++) { const x = r(-20, w), y = r(h * .35, h * .85), l = r(40, 90); out += `<path d="M${x} ${y}h${l}M${x + 16} ${y + 13}h${l * .7}" stroke="${a}" stroke-width="13" stroke-linecap="round"/>`; }
    return out;
  },
  puntos(w, h, a, b) {
    let out = "";
    for (let y = 0, row = 0; y < h; y += 9, row++) for (let x = (row % 2) * 4.5; x < w + 5; x += 9) {
      const size = 5.2 * Math.max(0, (y / h - .25) + .28 * Math.sin((x / w) * 6.28));
      if (size > .5) out += `<circle cx="${x}" cy="${y}" r="${size.toFixed(1)}" fill="${a}"/>`;
    }
    return out + `<path d="M0 ${h * .16}H${w}" stroke="${b}" stroke-width="4"/>`;
  },
  petalos(w, h, a, b, r) {
    let out = `<path d="M0 ${h * .25}Q${w * .4} ${h * .5} ${w} ${h * .3}" stroke="${a}" stroke-width="5" fill="none"/>`;
    for (let i = 0; i < w / 14 + 4; i++) out += `<path transform="translate(${r(0, w)} ${r(h * .1, h)}) rotate(${r(0, 360)}) scale(${r(.7, 1.6)})" d="M0 0C8 -10 14 -2 9 7C5 12 -2 8 0 0" fill="${i % 3 ? a : b}"/>`;
    return out;
  },
};

const cache = new Map();
/** Ilustración de `count` lomos de ancho `unit`, como url() para CSS. */
export function artwork(series, count, unit, height) {
  const look = lookOf(series), w = Math.max(1, count) * unit;
  const key = [series.title, look.color, look.motif, w, height].join("|");
  if (!cache.has(key)) {
    const [bg, a, b] = COLORS[look.color];
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${height}"><rect width="100%" height="100%" fill="${bg}"/>${DRAW[look.motif](w, height, a, b, dice(hash(series.title)))}</svg>`;
    cache.set(key, `url("data:image/svg+xml,${encodeURIComponent(svg).replace(/'/g, "%27").replace(/\(/g, "%28").replace(/\)/g, "%29")}")`);
  }
  return cache.get(key);
}
