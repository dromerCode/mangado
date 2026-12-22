// Piezas que se repiten: lomos, estantes, iconos.
import { labels, marks } from "./reading.js";
import { html, raw } from "./lib.js";
import { COLORS, FONTS, WIDTHS, artwork, hash, lookOf } from "./spine.js";

const icon = (d) => raw(`<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`);
export const ICONS = {
  shelf: icon('<path d="M5 4v14M9.500 7v11M14 4v14M17.500 5.500l3 12.500M3 21h18"/>'),
  pending: icon('<path d="M5 5v13M19 5v13M3 21h18"/><path d="M9.500 5h5v13h-5z" stroke-dasharray="2.500 2.500"/>'),
  add: icon('<path d="M12 5v14M5 12h14"/>'),
  wish: icon('<path d="M7 3h10v18l-5-4.500L7 21z"/>'),
  shop: icon('<path d="M4 9l1.500-5h13L20 9M4 9v11h16V9M4 9h16M9.500 20v-6h5v6"/>'),
  back: icon('<path d="M15 5l-7 7 7 7"/>'),
  camera: icon('<path d="M3 8h4l2-3h6l2 3h4v11H3z"/><circle cx="12" cy="13" r="3.500"/>'),
  close: icon('<path d="M6 6l12 12M18 6L6 18"/>'),
};

const total = (s) => Math.max(1, s.summary.published, ...s.summary.owned, ...s.summary.upcoming);

/** Un tomo de pie. `state`: tienes | falta | viene. */
export function spine(series, n, { unit, height, state = "tienes", extra = "", tilt = false, link = false, note = "" }) {
  const look = lookOf(series), [bg, , , ink] = COLORS[look.color];
  const h = Math.round(height * (.9 + (hash(series.title) % 11) / 100));
  const size = Math.max(6, Math.min(unit * .56, (h - 44) / (series.title.length * WIDTHS[look.font])));
  const says = { tienes: "lo tienes", falta: "te falta", viene: "no ha salido" }[state];
  const style = state === "tienes"
    ? `--w:${unit}px;--h:${h}px;--bg:${bg};--ink:${ink};--font:'${FONTS[look.font]}';--size:${size.toFixed(1)}px;background-image:${artwork(series, total(series), unit, h)};background-position:-${Math.max(0, n - 1) * unit}px 0`
    : `--w:${unit}px;--h:${h}px`;
  const record = series.volumes.find(v => v.number === n);
  const progress = record?.progress || "sin_leer";
  const show = !link && (state === "tienes" || series.kavita?.numbers.includes(n) || progress !== "sin_leer");
  const body = html`${show && html`<span aria-hidden="true" class="progress-mark">${marks[progress]}</span>`}${state === "tienes" && html`<span class="t" aria-hidden="true">${series.title}</span>`}<span class="n" aria-hidden="true">${n}</span>${note && html`<span class="note">${note}</span>`}`;
  const cls = `spine ${state}${tilt ? " tilt" : ""}`;
  return link
    ? html`<span class="${cls}" aria-hidden="true" style="${raw(style.replace(/"/g, "&quot;"))}">${body}</span>`
    : html`<button type="button" class="${cls}" data-do="volume" data-series="${series.id}" data-n="${n}" aria-label="Tomo ${n}, ${says}, ${series.title}${show ? ", " + labels[progress] : ""}${note ? `, ${note}` : ""}" style="${raw(style.replace(/"/g, "&quot;"))}" ${raw(extra)}>${body}</button>`;
}

/** Los tomos de una serie en la estantería general, con los huecos de en medio a la vista. */
export function run(series, height) {
  const { owned } = series.summary;
  if (!owned.length) return "";
  const unit = owned.length > 14 ? 17 : 25, out = [];
  for (let n = owned[0]; n <= owned.at(-1); n++) {
    const state = owned.includes(n) ? "tienes" : series.summary.upcoming.includes(n) ? "viene" : "falta";
    out.push(spine(series, n, { unit, height, state, extra: n === owned[0] ? "" : 'tabindex="-1"' }));
  }
  return out;
}

export const field = (label, control, hint) => html`<label class="field"><span>${label}</span>${control}${hint && html`<small>${hint}</small>`}</label>`;
export const demoTag = (item) => item.demo ? html`<span class="tag">ejemplo</span>` : "";
