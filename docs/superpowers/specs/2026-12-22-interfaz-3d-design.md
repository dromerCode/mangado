# MangaDõ · interfaz 3D con portadas

## Qué y por qué
La app funciona, pero se ve plana. Picha quiere que la colección se vea como objetos: libros en 3D cuyo lomo gira y enseña la portada. Referencias: [estantería 3D](https://es.pinterest.com/pin/1150106823633044430/), [VHS de Kurosawa](https://es.pinterest.com/pin/1136033074764841877) y [cintas en el móvil](https://es.pinterest.com/pin/1003458360696591402/). La maqueta del 22-12 está aprobada («es una pasada») y es la referencia visual.

**Fracaso sería:** que entre a tirones o cargue dos veces, que consultar un tomo cueste más que ahora, o que salga la portada de otra serie.

## Decidido por Picha
- El estilo de la maqueta: carrusel 3D en PC y pila de lomos tumbados en el móvil.
- Portadas de MangaDex, con opción de cambiar cualquiera por una foto propia.
- Fuera los sitios (Salón, Cuarto…) de toda la interfaz.
- Una sola carga: nada se anima hasta tener las portadas (1,2 s como mucho) y cambiar el tamaño de la ventana no rehace la estantería.

## Enfoques
| | A favor | En contra |
|---|---|---|
| **MangaDex + foto propia** (elegido) | Automático y también para los tomos que faltan | Casi todo en japonés; ve los títulos buscados |
| Portadas de Kavita | Nada sale del server | Solo lo que haya en digital |
| Todo a mano | Edición exacta | Una foto por tomo |

Se construye sobre el HTML, CSS y JS actual, con 3D de CSS. Una librería 3D o un framework añadirían peso sin dar nada que la maqueta no haga ya.

## Pantallas
- **Estante, PC:** un libro por serie; el central enseña la portada, con otras dos detrás. Rueda, arrastre, flechas y clic. Debajo: título, título original, autor, tomos, los que faltan y una tira con una marca por tomo.
- **Estante, móvil (≤700 px):** pila de lomos tumbados con título, cuántos tienes y cuántos faltan.
- **Serie:** carrusel de tomos. Lo que falta sale en gris con borde rosa discontinuo; lo que no ha salido, con borde gris y su fecha; lo que solo está en Kavita, indicado. La portada central abre la hoja del tomo de siempre (lectura, préstamo, precio, ISBN). «Añadir varios», «Apuntar próximo tomo» y los datos de la serie quedan debajo.
- **Pendiente, Deseos, Prestados, Leyendo y Tienda:** mismo contenido y mismo fondo neutro, con la portada pequeña en lugar del lomo pequeño. Tienda mantiene su respuesta a pantalla completa.
- **Añadir, Foto, Datos, Salud y Primera balda:** solo cambian de estilo.
- **Regla de color:** el rosa significa «te falta» o «pide algo de ti». Por eso el título japonés va en el color del texto.
- **Tema:** claro y noche, según el sistema o lo elegido en Datos.

## Portadas
- El server busca por título y alias, y solo acepta una serie si cuadran **título y autor**. Si no hay autor apuntado, acepta solo cuando hay un único resultado con ese nombre exacto. Entre varias válidas gana la que tenga más tomos con portada. Probado con el catálogo: 119 de 132.
- Si no está claro, no pone ninguna. En «Editar serie» hay **Elegir portadas**, con las opciones para escoger o ninguna.
- Un solo idioma por serie: español si cubre todos los tomos que tienes; si no, japonés. Así no se mezclan ediciones.
- Se descargan en segundo plano, de una en una y con pausas, al crear una serie, cambiarle el título, importar o arrancar con pendientes. Un fallo de red se reintenta en el siguiente arranque y nunca bloquea la app.
- A MangaDex solo van el título y los alias. Nunca números, precios, préstamos ni nada que identifique a Picha.
- Se guardan reducidas en `MANGADO_DATA/portadas/`, con su proporción y el color del lomo. Las fotos propias van aparte, mandan sobre las descargadas y no se borran al volver a buscar.
- Sin portada se usa el lomo dibujado actual.
- `MANGADO_PORTADAS=0` lo apaga. Las pruebas no salen a internet.
- El móvil guarda las portadas ya vistas para usarlas sin conexión.

## Sitios
Se quitan de Estante, ficha, Añadir, Foto, Editar, Datos, Salud y Tienda. La columna `location` y el campo del JSON se quedan, para que las copias y exportaciones antiguas sigan entrando. No se borra ningún dato.

## Decisiones mías (corregibles)
- «Leyendo» y «Datos» van arriba en el Estante; Salud pasa dentro de Datos.
- La leyenda de lectura desaparece; el estado sale en palabras bajo el tomo y como marca en el lomo.
- Desaparece la paginación: solo se dibujan los libros cercanos al centro, para que vaya fluido con cientos de series.
- El color, el dibujo y la letra del lomo se siguen pudiendo elegir; el color por defecto sale de la portada.
- Con «reducir movimiento» activado, los libros cambian sin girar. Todo se puede usar con teclado y lector de pantalla.

## Fuera de esto
Fotos de lomos reales, precios o lanzamientos automáticos, conexión real con Kavita, contraseñas y cambios en Tailscale.

## Comprobación
- API: búsqueda con autor correcto, dudosa y sin resultado; red caída; foto propia; apagado; JSON antiguo con sitio.
- Navegador: PC y móvil, teclado, sin conexión, sin desbordes a 320 px, un solo dibujado al cargar y ninguno al cambiar de tamaño, y colección de 300 series.
- Se trabaja en la rama `interfaz-3d`. Se enseña a Picha con datos de ejemplo y **solo se despliega con su visto bueno**.
