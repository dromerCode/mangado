// «¿Lo tengo?». Puro y local: responde sin red, que en una tienda no siempre hay.
import { numbersIn } from "./lib.js";

export function plain(text) {
  return text.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function rank(query, name) {
  const target = plain(name), tight = target.replaceAll(" ", ""), q = query.replaceAll(" ", "");
  if (target === query || tight === q) return 4;
  if (target.startsWith(query) || tight.startsWith(q)) return 3;
  if (query.split(" ").every((w) => target.split(" ").some((t) => (/^\d+$/.test(w) ? t === w : t.startsWith(w))))) return 2; // un número, entero: el 1 no es el 100
  return tight.includes(q) ? 1 : 0;
}

function find(query, series) {
  if (!query) return [];
  return series.map((s) => ({ series: s, score: Math.max(...[s.title, ...(s.alt || [])].map((n) => rank(query, n))) }))
    .filter((r) => r.score > 0).sort((a, b) => b.score - a.score || a.series.title.localeCompare(b.series.title));
}

/** «vinland 12» → la serie y el tomo 12; también vale «vinland 1-12, 14». Si el número es del título («mob psycho 100»), no es un tomo. */
export function search(text, series) {
  const whole = find(plain(text), series), match = text.trim().match(/^(.*?\S)\s+(\d{1,3}(?:\s*[-,]\s*\d{1,3})*)$/);
  if (!match || whole.some((r) => r.score >= 2)) return { results: whole.map((r) => r.series), numbers: [], title: text.trim() };
  return { results: find(plain(match[1]), series).map((r) => r.series), numbers: numbersIn(match[2]), title: match[1] };
}
