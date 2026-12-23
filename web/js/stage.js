// El carrusel de libros. Se monta una vez: los cambios de tamaño y de datos retocan lo que hay, no lo rehacen.
import { centre, layout, look, place, titleSize, windowOf } from "./books.js";
import { day, html, raw } from "./lib.js";
import { marks } from "./reading.js";
import { FONTS, artwork } from "./spine.js";

const REACH = 15, WAIT = 1200, STEP = 40, GLIDE = 120; // libros a cada lado · ms de espera · px de rueda por libro · ms de frenada
const NARROW = matchMedia("(max-width: 700px)"), CALM = matchMedia("(prefers-reduced-motion: reduce)");
const DRAWN = { unit: 40, height: 400 };

const seen = new Map();
/** Imagen descargada y descodificada, para que no aparezca a trozos. */
function load(url) {
  if (!seen.has(url)) {
    const image = new Image();
    image.src = url;
    seen.set(url, image.decode().catch(() => seen.delete(url)));
  }
  return seen.get(url);
}
const css = (text) => raw(String(text).replace(/"/g, "&quot;"));
const total = (s) => Math.max(1, s.summary.published, ...s.summary.owned, ...s.summary.upcoming);

/** Las portadas que asoman detrás en el estante. */
const behind = (book) => (book.home ? Object.keys(book.s.covers || {}).map(Number).filter((n) => n > book.n).slice(0, 2).map((n) => look(book.s, n).image) : []);

function faces(book) {
  const { s, n, state, home } = book, face = look(s, n), mark = !home && book.read !== "sin_leer" ? marks[book.read] : "";
  const date = state === "viene" && !home && s.volumes.find((v) => v.number === n)?.release_date;
  const drawnFront = `background-image:${artwork(s, 1, 264, DRAWN.height)}`;
  const drawnSpine = `background-image:${artwork(s, total(s), DRAWN.unit, DRAWN.height)};background-size:${total(s) * 100}% 100%;background-position:${total(s) > 1 ? ((Math.min(n, total(s)) - 1) / (total(s) - 1)) * 100 : 0}% 0`;
  const front = face.image ? `background-image:url(${face.image})` : drawnFront;
  const count = home ? s.summary.owned.length : n;
  return html`<span class="shade"></span><span class="turn" style="${css(`--bg:${face.bg};--on:${face.ink};--font:'${FONTS[face.font]}'`)}">
    ${behind(book).reverse().map((url, i, all) => html`<span class="fan" style="${css(`background-image:url(${url});--i:${all.length - i}`)}"></span>`)}
    <span class="back"></span><span class="pages"></span>
    <span class="front${face.image ? "" : " drawn"}" style="${css(front)}">${!face.image && !book.ghost && html`<b>${s.title}</b><i>${home ? "" : n}</i>`}</span>
    <span class="side${face.image ? "" : " drawn"}" style="${css(face.image ? "" : drawnSpine)}">${face.image && html`<span class="art" style="${css(`background-image:url(${face.image})`)}"></span>`}
      <span class="name">${s.title}</span>${date && html`<span class="date">${day(date)}</span>`}<span class="count">${mark && html`<em>${mark}</em>`}${!book.ghost && count}</span></span>
    <span class="edge">${book.ghost && "+"}</span></span>`;
}
const signature = (b) => JSON.stringify([b.label, b.state, look(b.s, b.n), b.s.look, behind(b), b.s.summary.owned.length]);

export function mount(root, list, { start = 0, enter = true, onMove = () => {}, onOpen = () => {} } = {}) {
  let g, books = list, pos = 0, goal = 0, told = null, frame = 0, last = 0, ready = false, gone = false;
  const nodes = new Map(); // clave → { el, sign }
  const world = document.createElement("div");
  world.className = "world";
  root.replaceChildren(world);
  root.classList.add("stage");
  const clamp = (n) => Math.max(0, Math.min(books.length - 1, n));

  function measure() {
    const height = Math.round(Math.max(170, Math.min(520, root.clientHeight * .78)));
    g = layout(books, height, NARROW.matches);
    root.style.setProperty("--h", `${height}px`);
    for (const [key, node] of nodes) size(node.el, g.books.find((b) => b.key === key));
  }
  function size(el, b) {
    if (!b) return;
    const font = look(b.s, b.n).font;
    for (const [name, value] of Object.entries({ w: b.w, t: b.t, title: titleSize(b.s.title, font, b.t, g.height), num: Math.min(22, b.t * (b.home ? .3 : .42)) })) el.style.setProperty(`--${name}`, `${value}px`);
  }
  function node(b) {
    let found = nodes.get(b.key);
    if (!found) {
      const el = document.createElement("div");
      el.setAttribute("role", "button");
      el.dataset.key = b.key;
      world.append(el);
      nodes.set(b.key, found = { el, sign: "" });
      size(el, b);
    }
    const sign = signature(b);
    if (found.sign !== sign) {
      found.sign = sign;
      found.el.className = `book ${b.state}${b.home ? " home" : ""}${b.ghost ? " ghost" : ""}`;
      found.el.setAttribute("aria-label", b.label);
      found.el.innerHTML = String(faces(b));
      size(found.el, b);
    }
    return found.el;
  }
  function paint() {
    const [from, to] = windowOf(books.length, pos, REACH), x0 = centre(g.books, pos), now = clamp(Math.round(pos)), keep = new Set();
    for (let i = from; i <= to; i++) {
      const b = g.books[i], el = node(b), p = place(b, i, pos, x0, g);
      keep.add(b.key);
      el.style.transform = `translateX(${p.x.toFixed(2)}px) translateZ(${p.z.toFixed(2)}px)`;
      el.style.setProperty("--turn", `${p.turn.toFixed(2)}deg`);
      el.style.setProperty("--focus", p.focus.toFixed(3));
      el.style.setProperty("--k", Math.min(14, Math.abs(i - now)));
    }
    for (const [key, { el }] of nodes) if (!keep.has(key)) { el.remove(); nodes.delete(key); }
    mark();
    if (told !== books[now].key) { told = books[now].key; onMove(books[now], now); }
  }
  /** Una sola parada de Tab: el libro al que se va, sin esperar a que llegue. */
  function mark() {
    const key = books[clamp(Math.round(goal))].key;
    for (const [k, { el }] of nodes) el.tabIndex = k === key ? 0 : -1;
  }
  function step(time) {
    const passed = Math.min(50, time - (last || time - 16));
    last = time;
    pos += (goal - pos) * (1 - Math.exp(-passed / GLIDE));
    if (Math.abs(goal - pos) < .002 || CALM.matches) { pos = goal; frame = last = 0; } else frame = requestAnimationFrame(step);
    paint();
  }
  function aim(n) {
    goal = clamp(n);
    if (!frame && goal !== pos) frame = requestAnimationFrame(step);
  }
  function go(n, focus = root.contains(document.activeElement)) {
    aim(Math.round(n));
    mark();
    if (!focus) return;
    // El de destino puede no estar dibujado todavía: se lleva allí de golpe si queda lejos.
    if (Math.abs(goal - pos) > REACH - 2) { pos = goal; paint(); }
    nodes.get(books[goal].key)?.el.focus({ preventScroll: true });
  }

  // --- ratón, dedo, rueda y teclado ---
  let drag = null, wheel = 0, dragged = false;
  root.onpointerdown = (e) => { if (e.button === 0) { drag = { x: e.clientX, from: goal, id: e.pointerId, moved: false }; dragged = false; } };
  root.onpointermove = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x;
    if (!drag.moved && Math.abs(dx) > 6) { drag.moved = dragged = true; root.setPointerCapture(e.pointerId); root.classList.add("held"); }
    if (drag.moved) aim(drag.from - dx / (NARROW.matches ? 60 : 90));
  };
  const drop = () => { if (drag?.moved) aim(Math.round(goal)); drag = null; root.classList.remove("held"); };
  root.onpointerup = root.onpointercancel = drop;
  root.onclick = (e) => {
    const el = e.target.closest(".book");
    if (!el || dragged) { dragged = false; return; }
    const i = books.findIndex((b) => b.key === el.dataset.key);
    if (i === Math.round(goal)) onOpen(books[i], i); else go(i);
  };
  function onWheel(e) {
    const move = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY * (e.deltaMode ? STEP : 1);
    if (e.ctrlKey || clamp(goal + Math.sign(move)) === goal) return; // en los extremos sigue la página
    e.preventDefault();
    wheel = Math.sign(wheel) === Math.sign(move) ? wheel + move : move;
    if (Math.abs(wheel) >= STEP) { go(Math.round(goal) + Math.sign(wheel)); wheel = 0; }
  }
  root.addEventListener("wheel", onWheel, { passive: false });
  root.onkeydown = (e) => {
    if ((e.key === "Enter" || e.key === " ") && e.target.closest(".book")) { e.preventDefault(); onOpen(books[Math.round(goal)], Math.round(goal)); }
  };

  const watcher = new ResizeObserver(() => { if (ready) { measure(); paint(); } });

  /** Datos nuevos: se queda en el mismo libro y solo cambia los que han cambiado. */
  function update(next) {
    const key = books[Math.round(goal)]?.key, at = next.findIndex((b) => b.key === key), stays = at < 0 ? Math.round(goal) : at;
    books = next;
    if (!books.length) return;
    for (const [k, { el }] of nodes) if (!books.some((b) => b.key === k)) { el.remove(); nodes.delete(k); }
    pos = goal = clamp(stays);
    cancelAnimationFrame(frame);
    frame = 0;
    told = null;
    if (ready) { measure(); paint(); }
  }

  pos = goal = clamp(start);
  const [from, to] = windowOf(books.length, pos, 8), urls = books.slice(from, to + 1).flatMap((b) => [look(b.s, b.n).image, ...behind(b)]).filter(Boolean);
  const fonts = [...new Set(books.slice(from, to + 1).map((b) => FONTS[look(b.s, b.n).font]))].map((f) => document.fonts.load(`20px "${f}"`));
  onMove(books[pos], pos);
  told = books[pos].key;
  Promise.race([Promise.allSettled([...urls.map(load), ...fonts]), new Promise((ok) => setTimeout(ok, WAIT))]).then(() => {
    if (gone) return;
    ready = true;
    measure();
    paint();
    if (enter && !CALM.matches) { world.classList.add("enter"); setTimeout(() => world.classList.remove("enter"), 1100); }
    root.classList.add("on");
    watcher.observe(root);
  });

  return {
    root, go, update,
    get index() { return Math.round(goal); },
    get book() { return books[Math.round(goal)]; },
    get length() { return books.length; },
    destroy() { gone = true; watcher.disconnect(); cancelAnimationFrame(frame); root.removeEventListener("wheel", onWheel); },
  };
}
