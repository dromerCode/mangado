# lomo

Tu colección de manga, vista por el lomo. (Nombre provisional.)

Cada serie tiene una ilustración que cruza todos sus tomos, como en las colecciones japonesas: si te falta uno, al dibujo
le falta un trozo. Es una herramienta personal: sin cuentas, sin red social y sin mandar nada fuera de tu máquina.

| Estantería | Serie | Tienda | Foto |
|---|---|---|---|
| ![](docs/capturas/01-estanteria.png) | ![](docs/capturas/02-serie.png) | ![](docs/capturas/07-tienda-falta.png) | ![](docs/capturas/11-foto.png) |

## Arrancar

```bash
./arrancar.sh        # http://127.0.0.1:9480
```

Hace falta [uv](https://docs.astral.sh/uv/); lo demás se instala solo la primera vez (unos 400 MB, casi todo el OCR).
Solo escucha en el propio equipo. Para verlo desde otro: `ssh -L 9480:127.0.0.1:9480 <servidor>` y abre
`http://localhost:9480`.

La primera vez entra con **datos de ejemplo**, marcados «ejemplo». Tomos publicados, fechas, precios y editoriales son
inventados. Se quitan con un botón en la portada y nunca se mezclan con lo tuyo.

| Variable | Por defecto | |
|---|---|---|
| `LOMO_PORT`, `LOMO_HOST` | `9480`, `127.0.0.1` | No tiene contraseña: no la saques de localhost sin algo delante |
| `LOMO_DATA` | `data/` | Base de datos (`lomo.db`) y fotos sin confirmar |
| `LOMO_DEMO` | `1` | `0` para empezar vacío |
| `LOMO_RECOGNIZER` | `local` | `local`, `codigos`, `manual` o `modulo:Clase` |

## Qué es real y qué no

**Funciona**
- Alta a mano (`1-12, 14`), huecos, próximos tomos, avisos dentro de la app, deseos, ubicación, estadísticas y exportar a JSON.
- Modo tienda: eliges serie y número, o escribes `chainsaw 12`. Busca en el propio móvil.
- Alta por foto: lee títulos y números de los lomos (RapidOCR) y códigos de barras (zxing-cpp) en local, propone, tú corriges
  y confirmas. Nada entra sin confirmar. Al confirmar, la foto se borra.

**Con límites**
- El lector está probado con **fotos sintéticas** (`tests/tools/shelf_photo.py`), no con una estantería real. En esas acierta
  todas las series y casi todos los números; en una de verdad, con logos raros, reflejos y letra pequeña, será peor.
- Solo propone series de tu colección o de `app/catalog.json` (unos 130 títulos). El resto sale como «texto que no sé qué es».
- Lee letra latina. Un logo dibujado o un lomo en japonés no lo entenderá.
- Un código de barras nuevo no dice qué tomo es: se lo dices una vez y lo recuerda.
- Una foto tarda unos segundos (5-10 con una docena de lomos).

**No está**
- Fechas de salida y número de tomos publicados: se apuntan a mano. No hay ninguna fuente conectada.
- Precios: apuntas tú el que has visto. No vigila tiendas.
- Avisos fuera de la app. `GET /api/avisos` está listo para engancharlo a Telegram o pocketpanel.
- Modelo de visión: hay sitio para enchufarlo (abajo), pero no hay ninguno.

## Cómo está hecho

FastAPI + SQLite y JavaScript sin framework ni compilación.

```
app/core.py          reglas: rangos, huecos, próximos, avisos, estadísticas (puro)
app/match.py         de texto leído a propuestas «serie + tomos» (puro)
app/recognizers.py   quién mira la foto: zxing, RapidOCR, o el tuyo
app/store.py         SQLite y datos de ejemplo; lo borrado se marca, para poder deshacer
app/main.py          API y estáticos
web/js/spine.js      el dibujo de los lomos (SVG generado, sin portadas de nadie)
web/js/search.js     búsqueda y veredicto del modo tienda (puro)
web/js/views.js, sheets.js, app.js   pantallas, hojas y acciones
web/sw.js            última copia para abrirla sin cobertura (solo en localhost o HTTPS)
```

Regla de color en toda la app: **tinta** es que lo tienes, **rosa** que te falta, **línea discontinua** que aún no ha salido.

### Enchufar otro reconocedor

```python
from app.match import Guess, Reading

class MiVision:
    name = "mi-vision"
    reads = ["codigos", "texto"]   # lo que la pantalla de Añadir dice que sabe leer
    def read(self, image):         # PIL.Image en RGB
        return Reading(guesses=[Guess("Chainsaw Man", 4, 0.9, (0.1, 0.1, 0.14, 0.9))])  # caja en proporción 0-1
```

`LOMO_RECOGNIZER=mi_modulo:MiVision ./arrancar.sh`. La propuesta, la corrección y la confirmación no cambian.

## Tests

```bash
uv run pytest                        # núcleo, API y lector real (el lector tarda ~40 s)
uv run pytest --ignore tests/test_local_eyes.py   # solo lo rápido
node --test tests/js/                # búsqueda y lomos
./tests/e2e.sh                       # recorrido en Chromium y capturas (necesita Playwright)
```

Para `e2e.sh` en el ZimaOS, donde Chromium necesita librerías de fuera:

```bash
export PLAYWRIGHT_BROWSERS_PATH=~/.cache/ms-playwright LD_LIBRARY_PATH=~/.local/lib/chromium-extra
export PLAYWRIGHT_FROM=~/.local/lib/node_modules/@playwright/cli/x.js   # con HOME=/DATA/claude-home
```

## Por decidir

1. **Nombre.** «lomo» es provisional.
2. **Reconocimiento.** Probar primero con fotos reales. Si se queda corto: un modelo de visión local (gratis, ocupa GPU) o una
   API (mejor, de pago, y la foto sale de casa).
3. **Dónde vive.** Para usarla en una tienda tiene que llegar el móvil, y para que abra sin cobertura necesita HTTPS.
   `tailscale serve` encaja: HTTPS y solo tus dispositivos. Con un subdominio público habría que ponerle contraseña.
4. **Copias.** Si se despliega en `/DATA/AppData`, entra en la copia nocturna. En `Proyectos/` no hay copia de `data/`.
5. **Fechas y tomos publicados en España.** Qué fuente usar, y si permite consultarla de forma automática.

## Ideas apuntadas, sin hacer

- Escanear el código en la tienda y que conteste «lo tienes» (útil cuando haya bastantes ISBN guardados).
- Enlazar con Kavita o rensaio: qué lees en digital y no tienes en papel.
- Autorrellenar autor y tomos desde AniList (gratis, pero cuenta la edición japonesa).
- Prestados: a quién le dejaste el 7.
- Reordenar series a mano y elegir el dibujo desde una foto del lomo real.
- Imagen de la estantería para compartir.
