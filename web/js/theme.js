// Antes de pintar nada, para que no haya fogonazo al cargar.
try {
  const theme = localStorage.getItem("mangado.tema");
  if (theme) document.documentElement.dataset.theme = theme;
} catch { /* sin almacenamiento: manda el sistema */ }
