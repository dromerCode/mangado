# Añadir viendo portadas y estantería vacía

Aprobado en la conversación del 22-12-2026. Va en la rama `interfaz-3d`, antes de desplegar.

**Por qué.** La colección real está vacía: lo primero que se ve al desplegar es una página en blanco y un formulario.

**Enfoques.** (1) Buscador en la app contra MangaDex, elegido. (2) Mantener el formulario y elegir portada después: es lo que hay
y obliga a adivinar. (3) Buscar solo en el catálogo local: 132 series y sin portadas.

**Qué hace**
1. *Añadir*: un campo busca mientras escribes (3 letras o más, 500 ms de pausa) y enseña portadas. Tocas la tuya, marcas tomos y guardas.
   - Título: el que has escrito si coincide, el del catálogo de la app si la reconoce, el español, o el de MangaDex. Se puede cambiar.
   - Tomos: tocar un número con todo vacío marca hasta ahí; después cada toque pone o quita uno. El texto «1-12, 14» sigue mandando.
   - La que ya tienes sale marcada y lleva a su ficha. La elegida queda fijada como fuente de portadas.
   - Sin red, sin resultados o con las portadas apagadas se apunta a mano, como hasta ahora.
2. *Estantería vacía*: libros en 3D con contorno gris discontinuo y «+». Tocarlos lleva a Añadir.
3. Los títulos dejan de llevar marco de foco: reciben el foco para los lectores de pantalla, pero no se pueden pulsar.

**No hace.** No rellena «publicados» con MangaDex: cuenta la edición japonesa y crearía huecos falsos.
**Privacidad.** A MangaDex llega lo que escribes en ese campo, nada más. Las miniaturas las pide el servidor.

**Cómo.** `GET /api/buscar?q=` y `GET /api/buscar/{id}/{archivo}`; `POST /api/series` acepta `cover`. Lógica del navegador en
`web/js/adding.js`. Se excluyen de la búsqueda los fanzines y las versiones coloreadas por fans.
