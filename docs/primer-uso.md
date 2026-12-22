# Primera balda de Picha

Para después del [despliegue autorizado](../DESPLEGAR.md). Empieza con una balda pequeña. Guarda el resto para cuando hayas comprobado el resultado y la primera copia externa.

## 1. Antes de empezar
- [ ] Si quieres instalarla en el móvil, sigue la [prueba de instalación y modo avión](pwa.md).

- [ ] Abre desde el móvil la dirección privada que imprime el despliegue. Comprueba que ves la estantería vacía y que no hay series de ejemplo. Si ya hay datos inesperados, no los borres. Revisa la carpeta montada.
- [ ] Comprueba que el servicio usa `/DATA/AppData/mangado/data` como `/coleccion`. La carpeta de pruebas dentro de Proyectos queda fuera de la copia nocturna.
- [ ] Elige una fila y anota una referencia para comprobarla mañana. Por ejemplo, si tienes los tomos 1, 2 y 4, deben quedar tres tomos y un hueco en el 3.

## 2. Primera balda guiada

- [ ] Con conexión y sin series ni deseos activos, pulsa **Primera balda**. Puedes elegir **Hacer foto**, **Elegir foto** o **Revisar JSON**. Para recuperar una exportación propia usa el JSON de MangaDõ sin datos de ejemplo. La guía no sustituye una colección existente.
- [ ] Con foto, corrige los campos como se indica más abajo y pulsa **Revisar huecos**. Con JSON llegarás directamente a la revisión. Comprueba los números en papel, los digitales y los huecos conocidos. El último número detectado no prueba que una serie haya terminado.
- [ ] **Volver a corregir** conserva las casillas y textos de la foto en esa pantalla. Para el JSON elige otra vez el archivo corregido. Salir o recargar descarta la revisión sin aplicar. La foto subida queda disponible para retomarla.
- [ ] **Confirmar y hacer copia** guarda una copia previa y después actualiza la diaria local. Si falla la previa, la carga se cancela. Si la colección se guardó pero la copia quedó pendiente, pulsa **Hacer copia local**. No repitas la importación.
- [ ] En el último paso o en **Salud**, **Deshacer primera carga** archiva la carga y guarda antes otra copia. Solo aparece mientras la colección y los deseos coincidan con el resultado inicial. No modifica la exportación original. La foto de la guía se conserva localmente y vuelve a pendientes al deshacer. Los archivos de imagen no se incluyen en el JSON ni dentro de SQLite.

### Revisión de una foto y altas posteriores

- [ ] Con conexión al servidor, entra en **Añadir → Hacer foto** o **Elegir una**. Comprueba que indica que lee títulos y números. Si solo lee códigos, puedes completar los títulos a mano.
- [ ] Haz la foto de frente, sin flash ni reflejos. Encuadra una sola fila con los lomos completos y las cifras enfocadas. Si salen pequeñas, divide la balda en dos fotos. Evita incluir personas o documentos.
- [ ] En **¿Es esto?**, compara cada fila con los libros. Revisa título, edición y números, especialmente los de lomos inclinados. Comprueba «Ya tenías» y no rellenes una secuencia por intuición. Escribe por ejemplo `1-2, 4`. Desmarca las propuestas incorrectas.
- [ ] Revisa **Texto que no sé qué es** o usa **Añadir otra serie** para lo omitido. Si aparece un ISBN sin asociar, coteja el título y el tomo impresos antes de vincularlo. Si la foto es mala, usa **Descartar foto** y repite.
- [ ] Indica el sitio de las series nuevas. En el alta normal, revisa el recuento y toca **Añadir**. En la guía pulsa **Revisar huecos**. Solo se guardan las filas marcadas. Las fotos pendientes no sustituyen a una colección confirmada.
- [ ] Recarga y comprueba la ficha, los huecos en **Pendiente** y un número que tengas y otro que falte en **Tienda**. Corrige los errores tocando el tomo. Si está prestado, apúntalo como propio y registra a quién y desde cuándo. Kavita se cuenta aparte.

## 3. Copia local antes de la noche

- [ ] En **Datos → Descargar mis datos**, guarda el JSON en otro dispositivo privado. Contiene también los nombres de los préstamos. No hace falta reimportarlo para comprobarlo.
- [ ] Anota la hora del último cambio. Al arrancar, cada hora y al cerrar, MangaDõ comprueba si hay novedades. Tras el siguiente ciclo, recarga **Datos** y revisa que la última copia sea posterior al cambio y no aparezcan errores.
- [ ] Identifica la diaria más reciente en `/DATA/AppData/mangado/data/copias/mangado-AAAA-MM-DD.db`. Anota su nombre. Se conservan 14 días con cambios. Las copias previas a importaciones y restauraciones rotan aparte.

## 4. Al día siguiente, después de las 04:00

- [ ] En pocketpanel comprueba que la tarea nocturna terminó correctamente **después** de la copia local. Si el primer ciclo local terminó más tarde, comprueba la noche siguiente.
- [ ] En OMV abre `backups/zimaos-appdata/` en HDDRaid. Comprueba la fecha de la carpeta a la que apunta `latest`. Elige la ejecución nocturna correspondiente y comprueba que contiene el archivo oculto `.pocketpanel-complete`. Una instantánea anterior o incompleta no vale.
- [ ] Dentro de esa misma carpeta busca `mangado/data/mangado.db` y `mangado/data/copias/` con la diaria anotada. Comprueba que los ficheros tienen contenido. Para verificar SQLite usa la diaria coherente, ya que el archivo de trabajo podía estar abierto durante la copia.
- [ ] Descarga **solo la diaria** a una carpeta temporal vacía, sin reemplazar la base activa. Desde esa carpeta, en un equipo con sqlite3, sustituye el nombre de ejemplo por el real y ejecuta en modo de solo lectura.

```bash
sqlite3 -readonly mangado-AAAA-MM-DD.db <<'SQL'
PRAGMA integrity_check;
PRAGMA foreign_key_check;
SELECT s.title, v.number FROM series s JOIN volumes v ON s.id=v.series_id
WHERE s.deleted_at IS NULL AND v.owned=1 ORDER BY s.title, v.number;
SQL
```

- [ ] Debe salir `ok`, ninguna fila de errores de claves externas y los títulos y números previstos. Contrasta la primera balda. Si falla algo, conserva el JSON y las copias disponibles, revisa el montaje y las exclusiones de pocketpanel. No restaures sobre la colección para hacer esta comprobación.

## Repetir el simulacro sin producción

Desde la raíz del proyecto ejecuta `.venv/bin/python -m pytest -qs tests/test_recovery.py`. El ensayo usa una carpeta temporal nueva. Adelanta solo el reloj del rotador, genera 16 días de cambios, conserva 14, elimina la base de prueba y restaura la diaria más antigua mediante el módulo de restauración. Verifica SQLite, la exportación, el préstamo y los tomos digitales. No verifica el envío nocturno a OMV.

## Salud y decisiones pendientes

Desde la estantería pulsa **Salud**. Los huecos se abren por tomo o desde la serie. **Ubicar** edita la ubicación compartida por los ejemplares en papel. Los tomos exclusivamente digitales no cuentan. **Ver préstamo** abre el tomo para comprobar la devolución. Las coincidencias de títulos, alias y algunos sufijos de edición son sugerencias. Abre ambas fichas y compara antes de editar. Nunca se fusionan automáticamente.

El informe se calcula con el estado actual. No crea registros que haya que sincronizar. El JSON conserva series, tomos, préstamos, lecturas, Kavita y deseos. El control de deshacer es local a la base y sus copias SQLite. Importar un JSON con la guía inicia una nueva carga reversible.

Para Picha quedan dos dudas. ¿Prefieres un vencimiento por préstamo en vez del aviso existente a los 30 días? ¿Conviene poder señalar que dos ediciones parecidas son distintas para ocultar el aviso? De momento no hay fechas de vencimiento individuales ni excepciones persistentes.
