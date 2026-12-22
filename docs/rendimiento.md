# Estantería grande en Chromium

Ejecuta `node tests/large.mjs` desde el proyecto con el entorno de Playwright indicado en el README. El servidor escucha en un puerto libre de localhost. El navegador recibe un estado sintético en memoria con 300 series: 299 de 25 tomos con un hueco en el 7 y una de 110.

Mediana de tres renderizados en milisegundos, en PichaPC el 22 de diciembre de 2026, sin portadas. Incluye la generación del HTML, la inserción y el cálculo del diseño. Excluye la red, SQLite y el pintado en el móvil, que habrá que ver en el aparato.

| Vista | 390 px | 1280 px |
|---|---:|---:|
| Estantería (pila en el móvil; en escritorio, solo el marco del carrusel) | 5,3 | 0,2 |
| Tienda sin búsqueda | 5,4 | 4,9 |
| Consulta del 7 de una serie del final | 1,3 | 1,9 |
| Un cuadro mientras se recorre el estante con la rueda | | 16,9 |

El carrusel nunca tiene más de 31 libros dibujados, sean cuantos sean: los que salen por un lado se quitan y los que entran se crean. No hay páginas.

Los tests de contraste cubren tinta y fondo de las doce paletas de lomos, el texto principal, el secundario y el rosa sobre los fondos claros y oscuros, botones destacados y bordes de campos. La prueba de teclado usa Chromium de escritorio en modo noche. Para las comprobaciones físicas consulta la [lista del móvil](prueba-real.md).
