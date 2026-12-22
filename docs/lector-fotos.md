# Alta por foto · contraste y reflejos

En la raíz del proyecto ejecuta `.venv/bin/python -m tests.tools.shelf_stress`.
El banco genera diez JPEG en memoria y pasa cada uno por LocalRecognizer y build_proposals con el catálogo de la app y la colección vacía. Para el «antes» se usó el código de la etiqueta local `contraste-A9YPxN` con el generador ampliado. Se repitió la prueba con las mismas imágenes y el lector nuevo. El recorrido Chromium comprueba por separado la subida, la corrección y la confirmación.

Cada fila cuenta pares distintos de serie y número correctos sobre 11 conocidos. Las diez escenas repiten los mismos libros. La medida no detectaría un intercambio de números entre dos ejemplares de la misma serie.

| Escena | Antes | Después |
|---|---:|---:|
| Series intercaladas | 11 | 11 |
| Inclinaciones individuales y cámara a 3° | 11 | 11 |
| Penumbra y cámara a −3° | 11 | 11 |
| Giro 90° a la izquierda | 9 | 9 |
| Giro 90° a la derecha | 10 | 10 |
| Contraluz y desenfoque | 8 | 9 |
| Imagen lavada, contraste al 22 % | 6 | 9 |
| Reflejos diagonales | 10 | 10 |
| Lomos oscuros y tinta tenue | 10 | 10 |
| Reflejos sobre lomos oscuros | 5 | 6 |
| **Total** | **91/110** | **96/110** |

En las cinco últimas escenas el total sube de 39/55 a 44/55. No hubo pares extra ni series inventadas en las diez escenas en ninguna de las dos pasadas. Los tests comprueban las series, los extras y un mínimo de aciertos por escena.

## Qué cambia en el lector

- Antes de leer el texto se muestrea la luminancia. Si el contraste global es bajo y hay detalle, se amplía el rango con una ganancia máxima de cuatro. Se evita amplificar una pared uniforme o una imagen oscura sin brillos.
- Si domina un fondo oscuro y hay luces muy altas, se ajusta el contraste local por zonas con CLAHE de OpenCV. El ajuste global probado primero empeoraba los lomos oscuros sin reflejos de 10 a 8. Se descartó para ese caso.
- Se conserva una sola lectura de la escena con su segunda pasada de recortes. Las barras se leen sobre el original. No se completan números por secuencia.
- Al unir título y cifra, la confianza se limita por la lectura más débil. Por debajo de 0,85 se avisa en la propuesta para revisar el título y las cifras afectadas. Es un criterio de revisión, no una probabilidad calibrada. El usuario corrige, desmarca y confirma antes de guardar.

## Límites

Se alternan Chainsaw Man, Frieren, Vinland Saga y Los diarios de la boticaria con un duodécimo lomo ficticio. Hay alturas diferentes, inclinaciones de −4° a 6°, sombra lateral, ruido, desenfoque de 0,6 a 1,7 píxeles y compresión JPEG. Los brillos son dos franjas simuladas con hasta un 96 % de blanco. La semilla es fija y las fuentes y posiciones de las cifras siguen siendo predecibles.

Con reflejos sobre fondos oscuros se pierden Chainsaw Man 1 y 3, Frieren 1, Los diarios de la boticaria 7 y Vinland Saga 12. En contraluz faltan Frieren 1 y 4. La información que desaparece bajo un reflejo saturado puede resultar irrecuperable. Los giros de 90° aún pierden números de Frieren. No se han probado fundas, logos, ilustraciones ni cámaras reales.

Para la [primera balda](primer-uso.md), anota títulos y números antes de sacar la foto. Usa luz difusa y una sola fila. Si hay brillos, cambia la posición de la luz o de la cámara y repite. Revisa los números de lomos vecinos antes de confirmar. No hay todavía una tasa de acierto para fotos reales.
