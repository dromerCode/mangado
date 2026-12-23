# MangaDõ

Tu colección de manga en 3D: los tomos de canto y el que miras, de frente.

Cada serie tiene una ilustración que cruza todos sus tomos, como en las colecciones japonesas: si te falta uno, al dibujo
le falta un trozo. Es una herramienta personal: sin cuentas, sin red social y sin mandar nada fuera de tu máquina.

| Estantería | Serie | Tienda | Foto |
|---|---|---|---|
| ![](docs/capturas/01-estanteria.png) | ![](docs/capturas/02-serie.png) | ![](docs/capturas/07-tienda-falta.png) | ![](docs/capturas/11-foto.png) |

[Primera balda y comprobación de la copia nocturna](docs/primer-uso.md)

Con la colección vacía, **Primera balda** permite revisar una foto o un JSON, confirmar los huecos y hacer copia local. **Datos → Salud** reúne huecos, préstamos de 30 días o más y posibles duplicados.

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
| `MANGADO_PORT`, `MANGADO_HOST` | `9480`, `127.0.0.1` | No tiene contraseña: no la saques de localhost sin algo delante |
| `MANGADO_DATA` | `data/` | Base de datos (`mangado.db`), portadas y fotos sin confirmar |
| `MANGADO_DEMO` | `1` | `0` para empezar vacío |
| `MANGADO_RECOGNIZER` | `local` | `local`, `codigos`, `manual` o `modulo:Clase` |
| `MANGADO_PORTADAS` | `1` | `0` para no pedir nada a MangaDex; `modulo:Clase` para otra fuente |
| `MANGADO_LIBROS` | `1` | `0` para no preguntar fuera por los códigos de barras; `modulo:Clase` para otra fuente |
| `MANGADO_COPIAS` | `14` | Días distintos con cambios y, aparte, copias previas a operaciones |
| `MANGADO_ALLOWED_HOSTS` | vacío | Nombres adicionales admitidos, separados por comas, sin esquema ni puerto |

## Pasar a datos reales

Copia `mangado.env.ejemplo` a `mangado.env`. Comprueba que `MANGADO_DATA` apunta a una carpeta privada y escribible y que
`MANGADO_DEMO=0` antes del primer arranque. Cambiar la ruta no traslada datos. Las variables del proceso tienen prioridad.

Para entrar desde el móvil, mantén la escucha en 127.0.0.1. Al desplegar, usa Tailscale Serve por HTTPS en la raíz de
un puerto libre, con destino local y conservando el host y el esquema original en X-Forwarded-Proto. Añade el nombre
DNS completo de Tailscale a `MANGADO_ALLOWED_HOSTS`. Restringe ese puerto a tus dispositivos en Tailscale.
**No hay inicio de sesión**. Quien tenga acceso puede leer y modificar toda la colección. Usa solo dispositivos de
confianza porque el modo sin conexión guarda la colección en el navegador. No publiques el servicio en Internet.

En **Datos** puedes descargar el JSON y volver a importarlo en una colección vacía o con el ejemplo, que se sustituye.
Incluye series activas, tomos, progreso de lectura, préstamos vigentes y deseos, sin fotos pendientes ni historial de borrados. Máximo 20 MiB, 5000 series
y 5000 deseos por importación. Para colecciones mayores usa la copia SQLite.

La app comprueba al arrancar, cada hora y al cerrar si hay cambios y actualiza la copia de ese día en
`MANGADO_DATA/copias/`. En Datos puedes ver la última copia y los fallos. Antes de importar o restaurar guarda otra
copia con hora y motivo. Para recuperar, para la app, ejecuta `./restaurar.sh` para listar y luego
`./restaurar.sh NOMBRE` con el nombre exacto de la copia. Arranca y revisa la colección.
Las copias locales comparten disco con la base. Comprueba también la copia nocturna externa tras desplegar.


## Escanear códigos

En **Añadir → Escanear códigos** pasas los tomos por la cámara uno tras otro. Cada código busca serie, tomo y portada; al final
se añaden todos juntos. Lo que falte se corrige en la lista, que se conserva aunque salgas. La cámara necesita HTTPS (o `localhost`);
sin ella vale una foto del código o escribir las cifras.

La imagen se lee en el propio navegador. Al servidor llega solo el ISBN, y de ahí a [Open Library](https://openlibrary.org) y al
catálogo de la [Biblioteca Nacional](https://catalogo.bne.es). No están todos los tomos: el que no conozcan lo escribes una vez y
queda guardado con su código.

![](docs/capturas/15-escanear.png)

## Portadas

En **Añadir** escribes el título, tocas la portada de tu serie y marcas los tomos. Si no sale o no hay red, se apunta a mano.
«Cuántos hay publicados» lo pones tú: MangaDex cuenta la edición japonesa.

Las portadas vienen de [MangaDex](https://mangadex.org) y se guardan en `MANGADO_DATA/portadas/`. A MangaDex solo le llegan
títulos, alias y lo que escribes en ese buscador, nunca qué tomos tienes. En las series que no eliges tú (de una foto, a mano o
importadas) solo se ponen solas si coinciden el título y el autor; si hay duda, se queda el lomo dibujado.
En **Editar → Elegir portadas** puedes corregirla o dejarla sin portadas. En cada tomo, **Poner mi foto** manda sobre
la de MangaDex. Cada serie usa un solo idioma: español si están todos los que tienes, y si no el original.
La carpeta no entra en el JSON ni en las copias SQLite. Las de MangaDex se vuelven a bajar solas; tus fotos no:
dependen de que la carpeta de datos entre en la copia nocturna.

## Kavita simulada · biblioteca digital

En **Datos → Kavita · digital**, selecciona [la muestra local](tests/fixtures/kavita.json).
Revisa cada destino y los números nuevos, repetidos u omitidos. Puedes cerrar la vista previa sin cambios.
**Aplicar importación** añade los tomos digitales. Con una colección vacía, la muestra añade Frieren 1–2 y
Vinland Saga 3–4. Si hay series de ejemplo con esos nombres se omiten para evitar mezclar datos.

La ficha de cada serie indica sus tomos digitales. En Tienda puedes elegir uno para comprobar si también
lo tienes en papel. Una serie nueva suma una serie en la colección, con seguimiento desactivado.
Los tomos digitales no suman compras ni alteran huecos, precios, ISBN, préstamos, deseos o fechas.
La disponibilidad digital no implica que lo hayas leído ni que se haya publicado esa edición en España.

### Formato y límites de la prueba

La entrada es un JSON local de hasta 400 kB que simula respuestas agrupadas de una sola instancia.
No se ha comprobado el formato de la instalación real. No se piden datos de acceso ni se hacen peticiones a Kavita.

- Cada elemento de `series` tiene `id` entero positivo estable, `name` y una lista `volumes`.
  Usa `number` o el par `minNumber` y `maxNumber` iguales. Solo se admiten tomos enteros de 1 a 999.
  Se descartan especiales, intervalos, fracciones, números ausentes y repeticiones. No se deducen tomos de capítulos.
- Primero se compara con títulos y alias locales normalizados como en la colección. Se conserva el identificador
  de Kavita para futuras cargas aunque cambie el título local. Si hay varios destinos, identificadores incompatibles
  o dos entradas para la misma serie, se omiten. Revisa las coincidencias de ediciones homónimas antes de aplicar.
- La carga es acumulativa. Una ausencia en otro archivo no borra nada. Se recalcula la propuesta dentro de una
  transacción y se rechaza si cambia. Antes de escribir se crea una copia SQLite con sufijo `antes-de-kavita.db`.
  El JSON propio de MangaDõ también conserva `kavita.id` y `kavita.numbers`. Los JSON antiguos siguen entrando.

Antes de conectar una instancia real, Picha tendrá que elegir bibliotecas y cómo distinguir ediciones con el
mismo título. Queda verificar la numeración y los identificadores con una muestra anonimizada de su versión.

## Tienda con una mano
[Instalar MangaDõ y comprobar la lectura sin red en el móvil](docs/pwa.md).

Abre **Tienda** y escribe el título o algo como `chainsaw 13`. Si coinciden varias series, elige una.
También puedes pegar un ISBN-13 con espacios o guiones o tocar **Escanear código** para fotografiar un único
EAN-13 de libro. En móvil, Escanear y Limpiar quedan al alcance del pulgar sobre la barra inferior.
Encuadra las barras completas, de frente, sin brillos. El navegador analiza la imagen localmente, sin subirla.
Es una foto por consulta. Si las barras salen pequeñas, torcidas o borrosas, pega las cifras.

- **Lo tienes** incluye los prestados e indica quién lo tiene.
- **Te falta** indica que no consta en propiedad. **Hueco** significa que ya tienes un número posterior.
  Las fechas futuras y los números por encima de lo conocido se indican aparte.
- **ISBN sin asociar** deja la respuesta abierta. Busca por título y número. Con conexión, abre el tomo
  en la ficha de la serie y guarda el ISBN, incluso si es un hueco. Se conserva al quitarlo de la colección.
  Un ISBN válido no permite deducir serie, número ni edición. Solo se admite un ISBN por tomo.

Para abrir de nuevo sin red, entra antes con conexión por HTTPS o localhost y deja que se instale la caché.
La consulta usa la última colección cargada, que puede quedar desactualizada. **Me lo llevo** requiere
conexión y los cambios fallidos no se encolan. La caché puede desaparecer si el navegador libera espacio.

Queda para Picha elegir, si le interesa, una fuente fiable de lanzamientos e ISBN de las ediciones españolas.
De momento solo se utilizan los datos apuntados. Falta probar la cámara de su móvil con códigos impresos.

## Sigue leyendo

Abre una serie, trae un tomo al centro y tócalo para marcar ○ Sin leer, ▶ Leyendo o ✓ Leído.
**Leyendo**, arriba en la estantería, reúne los tomos pendientes de cada serie empezada.
En **Datos** puedes consultar leídos, tomos en curso y ritmo de los últimos 30 días.
[Cómo funciona la lectura, fechas y compatibilidad](docs/lectura.md).

## Prestados

Entra en una serie, toca un tomo que tengas y rellena **Prestar a** y **Fecha del préstamo**.
Por defecto sale hoy. Se admite un préstamo activo por tomo y sigue contando como tuyo.
En **Pendiente → Prestados** verás primero los más antiguos, con el nombre, la fecha y los días transcurridos.
A partir de 30 días aparece un aviso por tomo en el contador de Pendiente, aunque no sigas la serie.
El aviso es local. No se envía a nadie ni aparece en `/api/avisos`.

Pulsa **Devuelto** en la lista o en el tomo para cerrar el préstamo. Para corregirlo, ciérralo y vuelve
a apuntarlo. Antes de quitar el tomo o borrar la serie hay que registrar la devolución. Los datos de
ejemplo son desechables, incluidos sus préstamos.

La app crea la tabla de préstamos al abrir la base. El JSON admite archivos anteriores sin estos campos.
Solo se guardan préstamos activos. El nombre o apodo y la fecha quedan también en el JSON, en las copias
SQLite y en la última vista sin conexión. Tras devolver el tomo pueden seguir en copias anteriores.

## Qué es real y qué no

**Funciona**
- Alta a mano (`1-12, 14`), huecos, próximos tomos, avisos dentro de la app, deseos, portadas, estadísticas y exportación e importación JSON.
- Modo tienda: eliges serie y número, o escribes `chainsaw 12`. Busca en el propio móvil.
- Alta por foto: lee títulos y números de los lomos (RapidOCR) y códigos de barras (zxing-cpp) en local, propone, tú corriges
  y confirmas. Nada entra sin confirmar. El alta normal retira la foto al confirmar. La guía de primera balda la conserva para deshacer.

**Con límites**
- En [diez fotos sintéticas](docs/lector-fotos.md) el lector acertó entre 6 y 11 de 11 tomos por escena.
  Falta probarlo con libros reales. Revisa las cifras antes de confirmar, especialmente con poca luz o fotos giradas.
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
app/covers.py        portadas: buscarlas en MangaDex, guardarlas y poner la tuya
app/codes.py         qué manga es un código de barras
app/recognizers.py   quién mira la foto: zxing, RapidOCR, o el tuyo
app/store.py         SQLite y datos de ejemplo; lo borrado se marca, para poder deshacer
app/main.py          API y estáticos
web/js/books.js      qué libros hay y dónde va cada uno (puro)
web/js/stage.js      el carrusel 3D: ratón, dedo, rueda y teclado
web/js/spine.js      el dibujo de los que no tienen portada (SVG generado)
web/js/isbn.js       lectura local de barras y consulta de ISBN
web/js/search.js     búsqueda y veredicto del modo tienda (puro)
web/js/views.js, sheets.js, app.js   pantallas, hojas y acciones
web/sw.js            última copia para abrirla sin cobertura (solo en localhost o HTTPS)
```

Regla de color en toda la app: **tinta** es que lo tienes, **rosa** que te falta, **discontinua gris** que aún no ha salido.

### Enchufar otro reconocedor

```python
from app.match import Guess, Reading

class MiVision:
    name = "mi-vision"
    reads = ["codigos", "texto"]   # lo que la pantalla de Añadir dice que sabe leer
    def read(self, image):         # PIL.Image en RGB
        return Reading(guesses=[Guess("Chainsaw Man", 4, 0.9, (0.1, 0.1, 0.14, 0.9))])  # caja en proporción 0-1
```

`MANGADO_RECOGNIZER=mi_modulo:MiVision ./arrancar.sh`. La propuesta, la corrección y la confirmación no cambian.

## Tests
[Mediciones con 7.000 tomos](docs/rendimiento.md) · [Pruebas pendientes en el móvil](docs/prueba-real.md)

```bash
uv run pytest                        # núcleo, API y lector real (el banco de fotos puede tardar varios minutos)
uv run pytest --ignore tests/test_local_eyes.py   # solo lo rápido
node --test tests/js/*.test.js                # búsqueda y lomos
./tests/e2e.sh                       # recorrido en Chromium y capturas (necesita Playwright)
./tests/escaner.sh                   # el escáner con una cámara simulada (necesita el Chromium completo)
```

Para `e2e.sh` en el ZimaOS, donde Chromium necesita librerías de fuera:

```bash
export PLAYWRIGHT_BROWSERS_PATH=~/.cache/ms-playwright LD_LIBRARY_PATH=~/.local/lib/chromium-extra
export PLAYWRIGHT_FROM=~/.local/lib/node_modules/@playwright/cli/x.js   # con HOME=/DATA/claude-home
```

## Por decidir

1. **Reconocimiento.** Probar primero con fotos reales. Si se queda corto: un modelo de visión local (gratis, ocupa GPU) o una
   API (mejor, de pago, y la foto sale de casa).
2. **Dónde vive.** Para usarla en una tienda tiene que llegar el móvil, y para que abra sin cobertura necesita HTTPS.
   `tailscale serve` encaja: HTTPS y solo tus dispositivos. Con un subdominio público habría que ponerle contraseña.
3. **Copias.** Si se despliega en `/DATA/AppData`, entra en la copia nocturna. En `Proyectos/` no hay copia de `data/`.
4. **Fechas y tomos publicados en España.** Qué fuente usar, y si permite consultarla de forma automática.

## Ideas apuntadas, sin hacer

- Autorrellenar autor y tomos desde AniList (gratis, pero cuenta la edición japonesa).
- Reordenar series a mano y elegir el dibujo desde una foto del lomo real.
- Imagen de la estantería para compartir.
