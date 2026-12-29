# MangaDõ en el móvil

Hace falta entrar por HTTPS: sin él, el navegador no deja instalarla ni usar la cámara en vivo. Una forma sencilla es
[Tailscale Serve](https://tailscale.com/docs/reference/tailscale-cli/serve), que solo la enseña a tus aparatos.

Abre la dirección en Chrome y pulsa **Instalar MangaDõ** (o menú → Instalar aplicación). Queda con su icono, como una app. En iPhone: Safari → Compartir → Añadir a pantalla de inicio.

La primera vez que uses la cámara pedirá permiso. Después se abre sola al entrar en **＋**.

**Sin cobertura** se ve lo último que cargaste y puedes comprobar si tienes un tomo. Apuntar no: avisa de que no se ha guardado.
En el móvil queda una copia de la lista y de las últimas 1500 portadas vistas; si lo regalas, borra los datos del sitio.

Al cambiar archivos de `web/`, revisa la lista de `web/sw.js` y sube el número de `CACHE`: así se renueva la app instalada.
Los iconos se generan con `.venv/bin/python -m tests.tools.pwa_icons`.
