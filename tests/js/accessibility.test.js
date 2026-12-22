import assert from "node:assert/strict";
import { test } from "node:test";
import { COLORS } from "../../web/js/spine.js";
import { shelfPages } from "../../web/js/views.js";
import { readFileSync } from "node:fs";

function luminance(hex) {
  const values = hex.slice(1).match(/../g).map(c => parseInt(c, 16) / 255)
    .map(x => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4);
  return values.reduce((sum, value, i) => sum + value * [.2126, .7152, .0722][i], 0);
}
function ratio(a, b) {
  const [low, high] = [a,b].map(luminance).sort((a,b) => a-b);
  return (high + .05) / (low + .05);
}
test("contraste AA en los doce lomos y las dos paletas de la interfaz", () => {
  const css = readFileSync(new URL("../../web/app.css", import.meta.url), "utf8");
  const values = {};
  for (const [, name, value] of css.matchAll(/--([\w-]+):\s*(#[\da-f]{6})/gi)) {
    (values[name] ??= []).push(value);
  }
  const scores = COLORS.map(([bg,,,ink]) => ratio(bg, ink));
  for (const i of [0,1]) {
    const color = key => values[key][i];
    for (const bg of ["paper","card","hole"]) {
      for (const text of ["ink","soft"]) scores.push(ratio(color(bg),color(text)));
      assert.ok(ratio(color(bg),color("control")) >= 3);
    }
    scores.push(ratio(color("obi"),color("on-obi")));
  }
  console.log("Contraste mínimo", Math.min(...scores).toFixed(2));
  assert.ok(Math.min(...scores) >= 4.5);
});

test("la paginación conserva las series, los huecos y los tomos digitales", () => {
  const series = [[], [1,199], [0, 1], [1,999], [3]].map(owned => ({ summary: { owned } }));
  const pages = shelfPages(series);
  assert.deepEqual(pages.map(page => page.length), [2,1,1,1]);
  assert.deepEqual(pages.flat(), series);
});
