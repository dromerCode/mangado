# MangaDõ

Una respuesta rápida a dos preguntas: qué manga tengo y qué manga quiero.

| Tengo | ¿Lo tengo? | Quiero | Serie |
|---|---|---|---|
| ![](docs/capturas/01-tengo.png) | ![](docs/capturas/06-no-lo-tienes.png) | ![](docs/capturas/02-quiero.png) | ![](docs/capturas/04-serie.png) |

- **Tengo**: la estantería, con las portadas. En el PC, en 3D.
- **＋**: escanea códigos de barras o escribe «Frieren 5» o «Frieren 1-12». Dice al momento si lo tienes y, si no, lo apuntas
  en Tengo o en Quiero. Vale igual en casa y en la tienda.
- **Quiero**: solo lo que marcas tú. Nada entra solo.
- **Cada serie** enseña también los tomos que te faltan, en gris, con «Lo quiero» en cada uno y «Los quiero todos». Cuántos hay lo dice
  MangaDex y son los de Japón: si tu edición tiene otros, está **Editar → ¿Cuántos tomos hay?**. En las que juntan varios en uno
  (Maximum, Kanzenban…) solo salen los huecos hasta que lo escribas.
- **Ajustes**: luz, descargar o recuperar la lista y copia.

Sin cuentas y sin contraseña: no la saques de tu red. [Instalarla en el móvil](docs/pwa.md)

## Arrancar

Con [Docker](https://docs.docker.com/get-docker/), en la carpeta del proyecto:

```bash
docker compose up -d        # http://localhost:9480
```

O sin él, con [uv](https://docs.astral.sh/uv/): `./arrancar.sh`.

### Usarla desde el móvil

De serie solo se abre en el equipo donde está puesta. Para la cámara y para instalarla en el móvil el navegador pide HTTPS, así que hay que
ponerle delante algo que lo dé, y que solo deje entrar a los tuyos: no hay contraseña. Con [Tailscale](https://tailscale.com):

1. Pon el nombre de tu equipo en `mangado.env`: `MANGADO_ALLOWED_HOSTS=casa.tu-red.ts.net`
2. `docker compose up -d` y `tailscale serve --bg 9480`
3. Abre `https://casa.tu-red.ts.net` en el móvil

Vale igual cualquier otro proxy que apunte a `127.0.0.1:9480`.

### Ajustes

Van en `mangado.env` (copia `mangado.env.ejemplo`). En Docker, la carpeta de datos y el puerto se cambian en `docker-compose.yml`:
si pones una carpeta tuya, que sea solo para MangaDõ y del usuario 1000.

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
`./restaurar.sh NOMBRE` la recupera. Con Docker:

```bash
docker compose stop
docker compose run --rm app .venv/bin/python -m app.restaurar           # las que hay
docker compose run --rm app .venv/bin/python -m app.restaurar NOMBRE    # vuelve a esa
docker compose start
```

Llevan la lista, no las fotos: esas están en `MANGADO_DATA/portadas/propias/`.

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
| `app/core.py` | Las reglas: qué se tiene, qué se quiere y qué falta |
| `app/store.py`, `transfer.py`, `backups.py` | SQLite, exportar y copias |
| `app/covers.py`, `codes.py` | MangaDex y los catálogos de libros |
| `app/api/` | Las rutas, por temas; `main.py` las junta y `guard.py` decide quién puede llamarlas |
| `web/js/app.js` | El arranque y qué hace cada botón |
| `web/js/pages.js`, `shelf.js`, `finding.js`, `scanning.js`, `doing.js` | Las pantallas, la estantería, buscar, escanear y apuntar |
| `web/js/views.js`, `adding.js`, `sheets.js`, `scan.js` | El HTML de cada cosa, sin tocar la página |
| `web/js/stage.js`, `books.js`, `spine.js`, `cat.js` | Los libros en 3D, los lomos dibujados y el gato |

## Licencia

[MIT](LICENSE). Las letras tienen la suya, en `web/fonts/`. Las portadas son de sus autores y no van en este repositorio.
