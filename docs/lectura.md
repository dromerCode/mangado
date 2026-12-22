# Lectura en MangaDõ

Toca el lomo en la estantería o en la serie y pulsa **○ Sin leer**, **▶ Leyendo** o **✓ Leído**. El botón subrayado indica el estado actual. La fecha de fin es opcional. Para registrar una lectura antigua, cambia o vacía la fecha antes de pulsar **Leído**. También puedes volver a abrir el tomo y corregirla. Al volver a Leyendo o Sin leer se quita la fecha.

El título bajo los lomos abre la serie. Con teclado en la estantería usa Tab para cambiar de serie, flechas izquierda y derecha para cambiar de tomo, Inicio y Fin para ir a los extremos, Intro para abrir y Escape para cerrar.

La tinta, el hueco y el borde discontinuo siguen indicando propiedad y disponibilidad. Un tomo de Kavita se marca desde la ficha de la serie aunque falte en papel. Si está en ambos formatos solo cuenta una vez. No se escribe en Kavita. Los préstamos y las compras no cambian el progreso.

## Sigue leyendo

Desde la estantería, la serie o Datos, abre **Sigue leyendo**. Una serie empieza cuando marcas algún tomo Leyendo o Leído. Aparece primero el tomo en curso de menor número. Si no hay ninguno en curso, aparece el primer número conocido que no hayas terminado, incluidos los huecos y los próximos lanzamientos. Si todos están leídos, se omite la serie hasta que haya otro tomo conocido.

Las cifras de lectura cuentan los tomos de las series activas. El ritmo cuenta los terminados en los últimos 30 días naturales, incluido hoy según la fecha de la colección. Se muestra si hay fechas de fin. Los leídos sin fecha se cuentan aparte y no se usa la fecha de compra. Sin conexión se consulta la última copia y se bloquean los cambios.

## Compatibilidad

Al abrir la base se crea la tabla adicional `reading` si falta, sin reescribir los tomos. La ausencia de una fila significa Sin leer. El JSON versión 2 lleva `progress` y `finished_on` por tomo. Se aceptan archivos anteriores sin esos campos. Las copias SQLite incluyen la tabla y la prueba de restauración verifica también el progreso después de perder la base temporal.

## Dudas para Picha

- ¿Prefieres que un hueco detenga la lista o saltar hasta el siguiente tomo disponible?
- Si empiezas varios tomos de una serie, ¿te sirve ver primero el de menor número o prefieres el último que abriste?
- ¿Quieres conservar relecturas? Por ahora se guarda un único estado y una fecha de fin por tomo, compartidos entre papel y digital.
