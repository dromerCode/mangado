// Búsqueda del modo tienda. Puro y local: responde sin red, que en una tienda no siempre hay.

export function plain(text) {
  return text.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9\u3040-\u9fff]+/g, " ").trim();
}

function rank(query, name) {
  const target = plain(name), tight = target.replaceAll(" ", ""), q = query.replaceAll(" ", "");
  if (target === query || tight === q) return 4;
  if (target.startsWith(query) || tight.startsWith(q)) return 3;
  if (query.split(" ").every((w) => target.split(" ").some((t) => t.startsWith(w)))) return 2;
  return tight.includes(q) ? 1 : 0;
}

function find(query, series) {
  if (!query) return [];
  return series.map((s) => ({ series: s, score: Math.max(...[s.title, ...(s.alt || [])].map((n) => rank(query, n))) }))
    .filter((r) => r.score > 0).sort((a, b) => b.score - a.score || a.series.title.localeCompare(b.series.title));
}

/** «vinland 12» → series que casan y el tomo 12. Si el número es parte del título («mob psycho 100»), no es un tomo. */
export function search(text, series) {
  const query = plain(text);
  const whole = find(query, series);
  const match = query.match(/^(.*\S)\s+(\d{1,3})$/);
  if (match && !whole.some((r) => r.score >= 2)) {
    const byTitle = find(match[1], series);
    if (byTitle.length) return { results: byTitle.map((r) => r.series), number: Number(match[2]) };
  }
  return { results: whole.map((r) => r.series), number: null };
}

/** La respuesta a «¿lo tengo?». */
export function verdict(series, number) {
  const { owned, upcoming, published } = series.summary;
  if (owned.includes(number)) return "tienes";
  if (upcoming.includes(number)) return "no-ha-salido";
  // Por encima de lo que sabemos publicado: seguro que no lo tienes, pero puede que ni exista.
  return number > published ? "falta-sin-datos" : "falta";
}
