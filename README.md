# MangaDõ

Una respuesta rápida a dos preguntas: qué manga tengo y qué manga quiero.

| Tengo | ¿Lo tengo? | Quiero | Serie |
|---|---|---|---|
| ![](docs/capturas/01-tengo.png) | ![](docs/capturas/06-no-lo-tienes.png) | ![](docs/capturas/02-quiero.png) | ![](docs/capturas/04-serie.png) |

- **Tengo**: la estantería, con las portadas. En el PC, en 3D.
- **＋**: escanea códigos de barras o escribe «Frieren 5» o «Frieren 1-12». Dice al momento si lo tienes y, si no, lo apuntas
  en Tengo o en Quiero. Vale igual en casa y en la tienda.
- **Quiero**: lo que has pedido y lo que te falta de las series que has empezado, también los tomos de después. Cuántos hay lo dice
  MangaDex y son los de Japón: si tu edición tiene otros, está **Editar → ¿Cuántos tomos hay?**. En las que juntan varios en uno
  (Maximum, Kanzenban…) solo salen los huecos hasta que lo escribas. Con «No la completo», lo que falta de esa serie deja de salir.
- **Ajustes**: luz, descargar o recuperar la lista y copia.

Sin cuentas y sin contraseña: no la saques de tu red. [Instalarla en el móvil](docs/pwa.md) · [Desplegar en ZimaOS](DESPLEGAR.md)

## Arrancar

```bash
./arrancar.sh        # http://127.0.0.1:9480
```

Hace falta [uv](https://docs.astral.sh/uv/). Los ajustes van en `mangado.env` (copia `mangado.env.ejemplo`):

| Variable | Por defecto | |
|---|---|---|
| `MANGADO_PORT`, `MANGADO_HOST` | `9480`, `127.0.0.1` | |
| `MANGADO_DATA` | `data/` | Base de datos (`mangado.db`), portadas y copias |
| `MANGADO_PORTADAS` | `1` | `0` para no pedir nada a MangaDex |
| `MANGADO_LIBROS` | `1` | `0` para no preguntar fuera por los códigos de barras |
| `MANGADO_COPIAS` | `14` | Cuántos días con cambios se guardan |
| `MANGADO_ALLOWED_HOSTS` | vacío | Otros nombres admitidos, separados por comas |

## Qué sale a Internet

- La imagen de la cámara se lee en el navegador. Solo sale el ISBN, a [Open Library](https://openlibrary.org) y a la
  [Biblioteca Nacional](https://catalogo.bne.es) y, solo si no lo saben, a [TodosTusLibros](https://www.todostuslibros.com). El tomo que no conozcan lo escribes una vez y se queda con su código.
- Las portadas vienen de [MangaDex](https://mangadex.org), que recibe títulos, nunca qué tomos tienes. Si se equivoca o no
  la encuentra, está **Editar → Elegir portadas**, donde se puede buscar por otro nombre; en cada tomo puedes poner tu foto.

## Copias

Se guarda una por día con cambios en `MANGADO_DATA/copias/`. Para volver a una, con la app parada: `./restaurar.sh` las lista y
`./restaurar.sh NOMBRE` la recupera. Llevan la lista, no las fotos: esas están en `MANGADO_DATA/portadas/propias/`.

El archivo de **Ajustes → Descargarla** solo se recupera con la lista vacía. Los de antes de la versión simple no valen; las bases de
datos sí: se abren tal cual y lo que ya no se usa (precios, lecturas, préstamos) se queda dentro sin tocar.

## Pruebas

```bash
.venv/bin/python -m pytest -q      # servidor
node --test tests/js/              # interfaz
./tests/e2e.sh                     # recorrido en un navegador; rehace las capturas
./tests/escaner.sh                 # la cámara, con una de mentira
node tests/large.mjs               # 300 series y 7.000 tomos
```

Las tres últimas usan Playwright. Si no está en el proyecto, indica dónde con `PLAYWRIGHT_FROM` y, si hace falta, `CHROMIUM` y
`CHROMIUM_COMPLETO` (el escáner necesita el completo).

| Dónde | Qué |
|---|---|
| `app/core.py` | Las reglas: qué se tiene, qué se quiere y qué es un hueco |
| `app/store.py`, `transfer.py`, `backups.py` | SQLite, exportar y copias |
| `app/covers.py`, `codes.py` | MangaDex y los catálogos de libros |
| `app/main.py`, `guard.py` | La API y quién puede llamarla |
| `web/js/app.js` | Rutas y toques; `views.js`, `adding.js` y `sheets.js` pintan |
| `web/js/stage.js`, `books.js`, `spine.js`, `cat.js` | Los libros en 3D, los lomos dibujados y el gato |
