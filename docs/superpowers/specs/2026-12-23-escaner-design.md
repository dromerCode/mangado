# Añadir con el código de barras

Pedido el 23-12-2026: la primera foto real de una balda (18 tomos) solo dio una serie, y equivocada. El código de barras no falla.

**Enfoques.** (1) Escanear códigos y buscar el ISBN en catálogos abiertos: elegido. (2) IA que mire la foto: acierta, pero la foto sale de casa.
(3) Afinar el OCR: las letras de diseño lo seguirían rompiendo.

**Qué hace**
- *Añadir → Escanear códigos* abre la cámara y va apuntando tomos uno tras otro, con portada, título y número. Vibra al leer.
- Se corrige cualquier fila y al final se guardan todas juntas. Si sales sin guardar, la lista sigue ahí.
- Título y número salen de Open Library y del catálogo de la Biblioteca Nacional a la vez; la portada, de MangaDex.
- Si no lo conoce nadie, se escribe el título y el número. El ISBN queda guardado y sirve también en Tienda.
- Sin cámara o sin permiso: foto del código o las 13 cifras a mano.

**Privacidad.** Fuera solo va el ISBN y, a MangaDex, el título. Las imágenes de la cámara se leen en el móvil y no salen de él.
**Permiso.** `Permissions-Policy` pasa de `camera=()` a `camera=(self)`: hace falta para abrir la cámara, y solo desde la propia app.
**Aparte.** El lector de lomos deja de proponer una serie por un parecido flojo en títulos cortos (Takopi → Wotakoi).

**Cómo.** `app/codes.py`; `GET /api/codigo/{isbn}` y `POST /api/escaneo`; `web/js/scan.js`; `MANGADO_LIBROS` (1, 0 o modulo:Clase).
