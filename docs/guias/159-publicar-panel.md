# 159 · Publicación automática de la imagen del panel en GHCR

Issue #159 · rama `fix/159-publicar-panel`

## Qué pasaba
El workflow `.github/workflows/publicar.yml` (incorporado en #114) construía y publicaba únicamente la imagen de la API (`ghcr.io/frre-ds/2026-17-tpi-api`). Para desplegar también la interfaz web del módulo M2 en la nube era necesario contar en GitHub Container Registry con la imagen compilada y versionada del panel (`panel/Dockerfile`, destino `panel`).

## Qué cambió
- `.github/workflows/publicar.yml`: renombra `IMAGE_NAME` a `API_IMAGE_NAME` (`${{ github.repository }}-api`), agrega `PANEL_IMAGE_NAME` (`${{ github.repository }}-panel`) y suma el job `publicar-panel` en `ubuntu-24.04`, que construye el destino `panel` de `panel/Dockerfile` desde la raíz del repositorio y lo publica como `ghcr.io/frre-ds/2026-17-tpi-panel`.
- Mantiene exactamente los disparadores, permisos, variables pasadas por `env:`, etiquetas (`sha-<7-caracteres>`, `main`, `latest` y tags `v*`) y versiones exactas de acciones definidos en #114 (`actions/checkout@v7.0.1`, `docker/login-action@v4.8.0`, `docker/metadata-action@v6.2.0` y `docker/build-push-action@v7.4.0`).

Nada cambia en `src/`, `panel/`, `contrato/`, `migraciones/`, `pruebas/`, `Dockerfile`, `panel/Dockerfile`, `docker-compose.yml` ni en `.github/workflows/ci.yml`.

## Por qué así
- **Sin tocar `panel/Dockerfile`:** el servidor del panel (`panel/dist/servidor/main.js`, etapa `panel` de `panel/Dockerfile`) ya recibe toda su configuración en tiempo de ejecución por variables de entorno (`PANEL_PUERTO`, `PANEL_ESCUCHA`, `PANEL_MODO_AUTH`, `PANEL_ORIGEN_PUBLICO`, `PANEL_URL_M2`, `PANEL_URL_M2_PUBLICA`, `PANEL_OIDC_EMISOR`, `PANEL_OIDC_URL_INTERNA`), por lo que la imagen tal como está se puede ejecutar en cualquier entorno sin cambios en el `Dockerfile`.
- **Dos jobs en paralelo dentro de `publicar.yml`:** ambos jobs parten del mismo `HEAD_SHA` que aprobó `CI`, de modo que la imagen de la API (`2026-17-tpi-api`) y la del panel (`2026-17-tpi-panel`) se publican siempre juntas y con idéntica etiqueta `sha-<7-caracteres>`.
- **Nombres coherentes con #114:** tal como preveía `docs/guias/114-publicar-imagen.md`, la separación en `${{ github.repository }}-api` y `${{ github.repository }}-panel` distingue ambos artefactos manteniendo correspondencia directa con el repositorio en `FRRe-DS` y el nombre del servicio en `docker-compose.yml`.

## Cómo se verifica
- En el PR, `ci.yml` (`specs`, `contrato`, `build-test`, `panel`, `keycloak` y `contract-test`) debe terminar en verde sin alteraciones.
- Una vez mergeado a `main` y finalizado el CI en verde, en la pestaña **Actions** debe ejecutarse **Publicar imagen en GHCR** con ambos jobs (`Build y push de la API` y `Build y push del panel`) y aparecer el paquete `2026-17-tpi-panel` en la sección **Packages** del repositorio.
- Con el paquete en visibilidad pública, descargar la imagen fijando el `sha-` del commit:

```bash
docker pull ghcr.io/frre-ds/2026-17-tpi-panel:sha-<7-caracteres>
```

- `npm test`, `npm run lint` y `node scripts/spec-check.mjs` en verde.

## Qué mirar con atención
- Al ser `2026-17-tpi-panel` un paquete nuevo en GHCR, tras su primera publicación puede requerir que un administrador de `FRRe-DS` configure su visibilidad como pública (igual que se hizo con `2026-17-tpi-api` en #114) para permitir `docker pull` sin credenciales desde el entorno de despliegue en la nube.
