# MangaDõ

[![Pruebas](https://github.com/dromerCode/mangado/actions/workflows/pruebas.yml/badge.svg)](https://github.com/dromerCode/mangado/actions/workflows/pruebas.yml)

Estás en la tienda, ves el tomo 7 y no te acuerdas de si lo tienes. MangaDõ responde a eso: **qué manga tengo y qué manga quiero**.
Nada más: ni notas, ni lecturas, ni redes. Se monta en tu casa y la lista es tuya.

![Un paseo por la estantería](docs/capturas/mangado.gif)

| Tengo | ¿Lo tengo? | Una serie | Quiero |
|---|---|---|---|
| ![](docs/capturas/tengo.jpg) | ![](docs/capturas/lo-tengo.jpg) | ![](docs/capturas/serie.jpg) | ![](docs/capturas/quiero.jpg) |

<sub>Es una colección de muestra. Las portadas son de sus autores y editoriales, y vienen de [MangaDex](https://mangadex.org).</sub>

- **Tengo**: tu estantería, con sus portadas. En el PC, en 3D.
- **＋**: escanea el código de barras con el móvil o escribe «Frieren 5». Dice al momento si lo tienes y, si no, lo apuntas en
  Tengo o en Quiero. Con «Frieren 1-12» entran todos de golpe.
- **Cada serie**: tus tomos y, en gris, los que te faltan.
- **Quiero**: solo lo que marcas tú. Nada entra solo.
- **En el móvil** se instala como una app y, sin cobertura, puedes seguir mirando si tienes un tomo.
- **Un gato** que hace compañía.

## Ponerla en marcha

Con [Docker](https://docs.docker.com/get-docker/):

```bash
git clone https://github.com/dromerCode/mangado.git
cd mangado
docker compose up -d        # http://localhost:9480
```

O sin él, con [uv](https://docs.astral.sh/uv/): `./arrancar.sh`.

### Usarla desde el móvil

De serie solo se abre en el equipo donde está puesta. **No tiene cuentas ni contraseña: no la saques a Internet.** Para la cámara y para
instalarla en el móvil, el navegador pide HTTPS, así que hay que ponerle delante algo que lo dé y que solo deje entrar a los tuyos.
Con [Tailscale](https://tailscale.com):

1. Pon el nombre de tu equipo en `mangado.env`: `MANGADO_ALLOWED_HOSTS=casa.tu-red.ts.net`
2. `docker compose up -d` y `tailscale serve --bg 9480`
3. Abre `https://casa.tu-red.ts.net` en el móvil e [instálala](docs/pwa.md)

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
| `MANGADO_TODOSTUSLIBROS` | `0` | `1` para preguntar también a TodosTusLibros por los que no conozcan los otros |
| `MANGADO_COPIAS` | `14` | Cuántos días con cambios se guardan |
| `MANGADO_ALLOWED_HOSTS` | vacío | Otros nombres admitidos, separados por comas |

## De dónde salen los datos

- **Portadas y cuántos tomos hay**: [MangaDex](https://mangadex.org). Recibe el título, nunca qué tomos tienes. Son los tomos de Japón: si tu
  edición tiene otros, está **Editar → ¿Cuántos tomos hay?**. Si se equivoca de serie, **Editar → Elegir portadas**; y en cada tomo puedes poner tu foto.
- **Códigos de barras**: [Open Library](https://openlibrary.org) y la [Biblioteca Nacional de España](https://www.bne.es). La imagen de la
  cámara se lee en tu móvil y solo sale el ISBN. El tomo que no conozcan lo escribes una vez y se queda con su código.
- Si lo enciendes, también [TodosTusLibros](https://www.todostuslibros.com), la web de las librerías españolas, que acierta más con lo recién salido.

MangaDõ no tiene nada que ver con ninguno de ellos. Gracias a todos.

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

El archivo de **Ajustes → Descargarla** solo se recupera con la lista vacía.

## Por dentro

FastAPI y SQLite en el servidor; en el navegador, JavaScript sin dependencias ni compilar nada. Los libros son CSS en 3D.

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

```bash
uv sync && npm ci && npx playwright install chromium    # npm es solo para las pruebas
.venv/bin/python -m pytest -q                           # servidor
node --test "tests/js/*.test.js"                        # interfaz
./tests/e2e.sh                                          # recorrido en un navegador
./tests/escaner.sh                                      # la cámara, con una de mentira
node tests/large.mjs                                    # 300 series y 7.000 tomos
./tests/capturas.sh                                     # rehace las capturas de arriba (con ffmpeg)
```

## Licencia

[MIT](LICENSE). Las letras tienen la suya, en `web/fonts/`. Las portadas, también las de las capturas, son de sus autores y editoriales:
la licencia no las cubre.
