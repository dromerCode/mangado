# MangaDõ en el móvil

## Después del despliegue autorizado

- [ ] En el móvil de Picha, con Tailscale conectado, abre la dirección HTTPS privada que imprime el despliegue. Usa siempre el mismo nombre y puerto. La caché se guarda por origen y navegador.
- [ ] En Android prueba **Instalar MangaDõ** si aparece, o la opción de instalación del menú del navegador. En iPhone prueba Safari → Compartir → Añadir a pantalla de inicio. Comprueba el nombre, el recorte del icono y que abre como aplicación independiente.
- [ ] Abre **desde el icono** con conexión y espera a que cargue la colección. Anota un tomo propio y uno pendiente. En algunos móviles la instalación tiene su propio almacenamiento.
- [ ] Activa el modo avión, cierra la aplicación y ábrela otra vez desde el icono. Comprueba que ves el aviso de solo lectura y los datos anteriores. En **Tienda**, busca el título, revisa los números que faltan y pulsa **Ver huecos**. Prueba también un ISBN conocido.
- [ ] Sin cobertura prueba **Me lo llevo**. Debe avisar que no se ha guardado. No se encolan cambios. No introduzcas altas o correcciones hasta recuperar la conexión.
- [ ] Recupera la red y Tailscale. Comprueba que desaparece el aviso, que la consulta sigue abierta y el tomo sigue pendiente. Si hace falta pulsa **Reconectar**. Registra una compra solo si procede. Repite el arranque en modo avión y verifica que ves el último estado cargado.
- [ ] Repite con wifi pero sin acceso al servidor. Puede tardar unos segundos en mostrar el aviso. Si la red se corta justo al enviar un cambio, comprueba el estado al reconectar antes de repetirlo.

La copia del navegador puede quedar desactualizada y contiene información privada, incluidos préstamos. Usa solo dispositivos de confianza. Borrar los datos del sitio o liberar espacio puede eliminarla. No sustituye a las copias SQLite. Las portadas vistas se guardan (hasta 1500). Las fotos de baldas y las exportaciones no.

## Prueba local y mantenimiento

El recorrido de Chromium emula una pantalla táctil móvil, comprueba el manifest y los errores de instalabilidad mediante CDP, simula la petición de instalación y su aceptación, y abre la aplicación en otra pestaña sin red. También comprueba la lectura, el bloqueo de compras y la actualización de la copia tras reconectar. No instala nada en Android ni iOS. Quedan por validar el diálogo del sistema, el icono en el lanzador, el arranque independiente, la persistencia tras reiniciar el móvil y la cámara física.

Los iconos PNG se generan con `.venv/bin/python -m tests.tools.pwa_icons`. La interfaz, las fuentes y los iconos se sirven localmente. Al cambiar archivos de la interfaz, revisa la lista de recursos en `web/sw.js` y aumenta el número de `CACHE` para renovar la interfaz instalada. La colección y el catálogo se consultan primero en el servidor.
