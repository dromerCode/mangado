// Apuntar, quitar y elegir portadas de tus series, con su deshacer.
import * as cat from "./cat.js";
import { $, api, numbersIn, ranges, toast } from "./lib.js";
import { run } from "./pages.js";
import * as sheets from "./sheets.js";

/** Cómo estaba cada tomo, para poder deshacer. */
const before = (s, n) => { const v = s.volumes.find((x) => x.number === n); return v?.owned ? "tengo" : v?.wanted ? "quiero" : "nada"; };
export const note = (state, items) => api("POST", "apuntar", { state, items });
/** Apunta tomos de una serie tuya, tal como los escribes: si algo no se entiende, el servidor lo dice. Querer uno que ya tienes no te lo quita. */
export function put(s, text, to) {
  const fresh = numbersIn(text).filter((n) => ![to, to === "quiero" && "tengo"].includes(before(s, n)));
  return change(s, fresh, to, () => note(to, [{ series_id: s.id, numbers: text }]));
}
/** Cambia tomos de una serie. Se puede deshacer, y el gato se alegra. */
export async function change(s, numbers, to, work) {
  const was = Map.groupBy(numbers, (n) => before(s, n)), names = `${s.title} ${ranges(numbers)}`;
  const back = async () => {
    for (const [state, list] of was) {
      const items = [{ series_id: s.id, numbers: ranges(list) }];
      if (state === "quiero") await note("nada", items); // querer uno que ya tienes no te lo quita: primero se suelta
      await note(state, items);
    }
  };
  const done = await run(work, numbers.length ? { tengo: `${names}, a la estantería`, quiero: `${names}, a Quiero`, nada: `${names}, quitado` }[to] : "Eso ya estaba apuntado", numbers.length > 0 && back);
  if (done && numbers.length && to === "tengo") cat.cheer();
  return done;
}

/** Busca series de las que sacar las portadas: por el título o por lo que se escriba. */
export async function findCovers(s, text = "") {
  const sheet = $("sheet");
  sheets.covers(s, null, text);
  const waiting = sheet.firstElementChild;
  try {
    const options = await api("GET", `series/${s.id}/portadas${text && `?q=${encodeURIComponent(text)}`}`);
    if (sheet.open && waiting.isConnected) sheets.covers(s, options, text);
  } catch (error) { if (waiting.isConnected) sheets.close(); toast(error.message); }
}
