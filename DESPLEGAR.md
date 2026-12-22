# MangaDõ en ZimaOS

## Primera puesta en marcha

- [ ] Espera al «venga, despliega» de Picha. Comprueba que las reglas de la red Tailscale limitan TCP 9443 de pichaserver a sus dispositivos de confianza. Si la red permite todo, cualquier miembro podría editar y exportar la colección. Hace falta MagicDNS y HTTPS habilitado. El script no cambia las reglas.
- [ ] Como picha, ejecuta una sola orden.

```bash
/DATA/claude-home/Proyectos/mangado/desplegar.sh --desplegar
```

- [ ] Abre la URL que imprime desde el móvil con Tailscale. Comprueba que empieza vacía y prueba una escritura. En otro navegador limpio sin Tailscale comprueba que /api/estado no responde. La interfaz puede estar en caché.
- [ ] Tras las 04:00 comprueba en la última copia completa de pocketpanel en OMV que aparecen mangado/data/mangado.db y, tras cambios, mangado/data/copias/. Para recuperar SQLite en caliente da preferencia a las copias internas consistentes. Exporta también JSON desde Datos.

Repasa antes las [decisiones pendientes](docs/antes-de-desplegar.md).

Sigue el [checklist de primera balda y copia nocturna](docs/primer-uso.md) tras desplegar.

## Qué hace

Para ensayar usa `./desplegar.sh --seco`. Prepara una carpeta temporal privada y valida Compose sin consultar Tailscale, construir imágenes ni arrancar servicios.

En el despliegue real exige que el contenedor tailscale comparta la red del host y que estén libres el puerto local 9480 y el 9443 de Serve. Si falla una comprobación, revisa el conflicto sin abrir puertos. No reutiliza una carpeta o contenedor mangado existente.

Copia código y dependencias declaradas a /DATA/AppData/mangado/src y deja allí al lado docker-compose.yml, .env, serve-antes.json y data/. La imagen se construye con Docker, uv y uv.lock y necesita Internet. El proceso corre con el UID y GID de picha en 127.0.0.1:9480, accesible también a procesos locales. Usa 14 días con cambios, sin demo. No lee mangado.env del proyecto ni migra pruebas. Los cambios posteriores en Proyectos no se aplican solos.

Compose usa unless-stopped. Una vez sano el servicio, [Tailscale Serve](https://tailscale.com/docs/reference/tailscale-cli/serve) mantiene HTTPS en segundo plano en el nombre DNS del nodo, puerto 9443. No usa Funnel ni Nginx Proxy Manager. Pocketpanel sigue en 8443.

## Si falla o quieres pararlo

Si falla antes de publicar, la carpeta puede quedar creada y la app puede seguir en localhost. Conserva los archivos y revisa el estado antes de reintentar. Desde /DATA/AppData/mangado usa `DOCKER_CONFIG=/tmp/docker-picha docker compose ps` y `DOCKER_CONFIG=/tmp/docker-picha docker compose logs --tail 40`.

Comprueba con `docker exec tailscale tailscale serve status` que 9443 apunta a MangaDõ antes de retirar solo esa ruta. Omite la primera orden si no se publicó.

```bash
docker exec tailscale tailscale serve --https=9443 off
cd /DATA/AppData/mangado && DOCKER_CONFIG=/tmp/docker-picha docker compose stop
```

Esto conserva los datos. No uses serve reset. El JSON previo sirve de referencia para comparar rutas.

## Volver a una copia

Con la app parada. Si está encendida, el script se niega y no cambia nada. Antes de restaurar guarda lo que había.

```bash
cd /DATA/AppData/mangado && DOCKER_CONFIG=/tmp/docker-picha docker compose stop
export MANGADO_DATA=/DATA/AppData/mangado/data
/DATA/claude-home/Proyectos/mangado/restaurar.sh            # lista las copias
/DATA/claude-home/Proyectos/mangado/restaurar.sh NOMBRE     # vuelve a esa
DOCKER_CONFIG=/tmp/docker-picha docker compose start
```
