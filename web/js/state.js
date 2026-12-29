// La colección tal como la cuenta el servidor, y en qué pantalla estás. Solo pages.js cambia el estado.
export let state = null;
export const setState = (next) => { state = next; };

export const route = () => location.hash.replace(/^#\/?/, "").split("/");
export const seriesOf = (el) => state.series.find((s) => s.id === Number(el.dataset.series));
