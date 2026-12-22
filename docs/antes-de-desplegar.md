# Antes del «venga, despliega»

Revisión de seguridad y robustez del 22/12/2026. No se ha desplegado nada ni se ha tocado Tailscale.

## Qué queda expuesto

- La app escucha en 127.0.0.1:9480. Tailscale Serve la publica por HTTPS en el 9443, solo dentro de la tailnet, sin Funnel ni Nginx Proxy Manager. Los programas que corren en el propio servidor también llegan al 9480.
- **No hay contraseña.** Cualquier dispositivo o persona que la tailnet deje llegar al 9443 puede leer, cambiar y exportar todo, incluidos los nombres de los préstamos.
- Otras webs, y las demás apps del mismo servidor en otros puertos, no pueden leer ni escribir desde el navegador: se comprueban el nombre del host y el origen.

## Qué guarda el móvil

La caché de la PWA contiene la interfaz, el catálogo y la última respuesta de `/api/estado`: colección, precios, lecturas, deseos y préstamos con nombre. También las últimas 1500 portadas vistas, incluidas tus fotos de portada. No guarda fotos de baldas, exportaciones ni la respuesta de `/api/avisos`. Sigue ahí aunque quites el móvil de Tailscale. Si pierdes o regalas un dispositivo, hay que borrar en él los datos del sitio.

## Fotos

Se admiten JPEG (también los que llevan una segunda imagen dentro), PNG y WebP fijos, hasta 25 MB y 110 megapíxeles. HEIC no. Se guarda una copia de 2000 px como máximo, sin EXIF, GPS, comentarios ni perfil de color. El original no se conserva. El nombre del archivo que manda el móvil no se usa.

## Decisiones de Picha

- [ ] **Quién entra.** Con las reglas actuales de Tailscale, ¿llega alguien más que tú al 9443? Opciones: dejarlo así si solo estás tú, limitar el puerto en las reglas de la tailnet, o que la app compruebe el usuario que indica Serve (no está hecho).
- [ ] **Memoria.** Leer una foto normal tarda unos 10 s. Con una de 108 megapíxeles el proceso llegó a unos 2 GB de RAM y no hay límite en Compose. Opciones: dejarlo, poner `mem_limit` (por ejemplo 3g; si se pasa, el contenedor se reinicia) o bajar el máximo de megapíxeles.
- [ ] **Nombres de los préstamos.** Van en el JSON, en las copias de SQLite, en la copia nocturna del OMV y en la caché del móvil. ¿Te vale o prefieres usar apodos?
- [ ] **Fotos pendientes.** No caducan: siguen en `data/fotos` y entran en la copia nocturna hasta que las confirmes o descartes. La de la primera balda se conserva siempre para poder deshacer. ¿Quieres que caduquen?
- [ ] **Repositorio.** No tiene remoto. Si algún día lo publicas, los commits llevan tu nombre y el correo noreply de GitHub, los documentos citan rutas y nombres de tu servidor, y las etiquetas locales guardan versiones intermedias.
- [ ] **Commit.** Casi todo el trabajo desde el cambio de nombre está sin commitear en `main`. Conviene guardarlo antes de desplegar.
