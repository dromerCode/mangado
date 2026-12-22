# Estantería grande en Chromium

Ejecuta `node tests/large.mjs` desde el proyecto con el entorno de Playwright indicado en el README. El servidor escucha en un puerto libre de localhost. El navegador recibe un estado sintético en memoria con 250 series, 24 tomos propios por serie y un hueco en el 7. Las 250 series comparten ubicación.

Mediana de tres renderizados por vista en milisegundos, en el servidor doméstico. La comparación usa la etiqueta `calidad-jdNxNA` como punto de partida. Incluye la generación del HTML, la inserción y el cálculo del diseño. Excluye la transferencia, la lectura de SQLite y el pintado físico en el móvil.

| Vista | 390 px antes | 390 px después | 1280 px antes | 1280 px después |
|---|---:|---:|---:|---:|
| Estantería inicial | 924,7 | 23,3 | 927,3 | 22,0 |
| Tienda sin búsqueda | 9,2 | 6,6 | 8,4 | 7,6 |
| Consulta del 7 de la última serie | 3,3 | 2,2 | 2,5 | 2,9 |

El coste principal era construir los 6.250 lomos y huecos. Ahora se muestran 200 posiciones por página y se conserva la serie entera si supera ese tamaño. La consulta en Tienda abarca todas las páginas. Las diferencias de unos pocos milisegundos en Tienda pueden variar entre ejecuciones.

Los tests de contraste cubren tinta y fondo de las doce paletas de lomos, texto principal y secundario sobre los fondos claros y oscuros, botones destacados y bordes de campos. La prueba de teclado usa Chromium de escritorio en modo noche. Para las comprobaciones físicas consulta la [lista del móvil](prueba-real.md).
