import { daysTo } from "./lib.js";

export const labels = { sin_leer: "Sin leer", leyendo: "Leyendo", leido: "Leído" };
export const marks = { sin_leer: "○", leyendo: "▶", leido: "✓" };

export function readingSummary(state) {
  let read = 0, active = 0, dated = 0, recent = 0;
  const next = [];
  for (const series of state.series) {
    const done = new Set(), ongoing = [];
    for (const v of series.volumes) {
      if (v.progress === "leyendo") {
        ongoing.push(v.number);
        active++;
      } else if (v.progress === "leido") {
        done.add(v.number);
        read++;
        if (v.finished_on) {
          dated++;
          const age = daysTo(state.today, v.finished_on);
          if (age >= 0 && age < 30) recent++;
        }
      }
    }
    if (!done.size && !ongoing.length) continue;
    const { owned, missing, upcoming } = series.summary;
    const digital = series.kavita?.numbers || [];
    const known = [...owned, ...missing, ...upcoming, ...digital];
    const n = ongoing.length ? Math.min(...ongoing) : known.sort((a,b) => a-b).find(x => !done.has(x));
    if (n == null) continue;
    const volume = series.volumes.find(v => v.number === n);
    const availability = volume?.borrower ? "Prestado" : owned.includes(n) ? "En papel"
      : digital.includes(n) ? "En Kavita" : upcoming.includes(n) ? "No ha salido" : "Te falta";
    next.push({ series, n, availability, started: ongoing.length > 0 });
  }
  next.sort((a,b) => Number(b.started) - Number(a.started));
  return { read, active, dated, recent, next };
}
