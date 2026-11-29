# 161 · Infraestructura Terraform y workflow de despliegue en Azure Container Apps

Issue #161 · rama `fix/161-despliegue-azure`

## Qué pasaba
Con las imágenes de la API (`ghcr.io/frre-ds/2026-17-tpi-api`, #114) y del panel (`ghcr.io/frre-ds/2026-17-tpi-panel`, #159) publicadas automáticamente en GitHub Container Registry, faltaban en el repositorio la definición de infraestructura como código (Terraform) y el workflow de despliegue continuo para aprovisionar y actualizar el ecosistema completo del módulo M2 en Azure Container Apps.

## Qué cambió
- `infra/terraform/`: configuración de Terraform (`versions.tf`, `variables.tf`, `main.tf`, `outputs.tf`, `terraform.tfvars.example`, `.gitignore` y `README.md`) que aprovisiona en Azure:
  - Grupo de recursos (`rg-m2-g17`), Log Analytics Workspace (`law-m2-g17`) para métricas y logs en Azure Monitor, y Container App Environment (`cae-m2-g17`).
  - Container Group `aci-datos-g17` con PostgreSQL 18 (`5432`, base de M2), Redis 8.6.8 (`6379`, caché de estado de cuenta) y PostgreSQL 16 (`5433`, base de M6).
  - Container App `keycloak` (`quay.io/keycloak/keycloak:26.8.2`), que importa en el arranque `keycloak/ds-2026-realm-realm.json` desde el propio repositorio sin duplicar el archivo, agregando el origen público HTTPS de `m2-panel` a las redirecciones permitidas del cliente OIDC `m2-front`.
  - Container App `m6-viajes` (`ghcr.io/frre-ds/m6-viajes:latest` del Grupo 5, puerto `3000`), conectada a su base PostgreSQL 16 y validando con `JWT_SECRETO` el token de servicio HS256 emitido por `m2-api`.
  - Container App `m2-api` (`ghcr.io/frre-ds/2026-17-tpi-api:latest`), configurada en modo `jwks` para validar tokens de usuarios contra `keycloak` y firmando su token de servicio HS256 (`M2_CLAVE_TOKENS`, rol `SERVICIO`) para consultar a `m6-viajes` (Grupo 5), con conexión a PostgreSQL 18 y Redis 8.6.8, regla de auto-escalado horizontal por concurrencia HTTP y variables de exportación OTLP para OpenTelemetry.
  - Container App `m2-panel` (`ghcr.io/frre-ds/2026-17-tpi-panel:latest`), configurada en modo `oidc` con PKCE S256 contra `keycloak` y conectada a `m2-api`.
- `.github/workflows/desplegar.yml`: workflow en `ubuntu-24.04` que se dispara tras finalizar en verde `Publicar imagen en GHCR` en `main` (o manualmente vía `workflow_dispatch`), actualiza las imágenes de `m2-api` y `m2-panel` en Azure y comprueba `GET /health`.

Nada cambia en `src/`, `panel/`, `contrato/`, `migraciones/`, `pruebas/`, `keycloak/`, `Dockerfile`, `panel/Dockerfile`, `docker-compose.yml` ni en `.github/workflows/ci.yml`.

## Por qué así
- **Credenciales parametrizadas como variables sensibles (`sensitive = true`):** ninguna contraseña de PostgreSQL, Redis, Keycloak, token de servicio ni cabecera OTLP figura en `main.tf` ni se sube al repositorio; se leen desde `terraform.tfvars` (excluido en `infra/terraform/.gitignore`) y se inyectan como `secure_environment_variables` en el Container Group y bloques `secret` en las Container Apps.
- **Bases de datos y caché en Container Group con autenticación y aislamiento por módulo (RNF-05):** en Azure for Students el entorno Express de Container Apps no habilita ingress TCP interno (`5432`, `6379`, `5433`) sin VNet dedicada, y poner la base como sidecar de `m2-api` la duplicaría al escalar horizontalmente entre 1 y 3 réplicas. Por eso se alojan en `aci-datos-g17` exigiendo contraseña en los tres motores (`POSTGRES_PASSWORD` en ambos PostgreSQL y `--requirepass` en Redis), donde `postgres-m2` y `redis` son exclusivos de `m2-api` y `postgres-m6` es exclusivo de `m6-viajes`.
- **Reutilización directa de `keycloak/ds-2026-realm-realm.json`:** leer el realm existente desde `../../keycloak/ds-2026-realm-realm.json` y comprimirlo con `base64gzip` evita duplicar el archivo en el repositorio, respeta el tamaño máximo de secretos de Container Apps y mantiene intacta la carpeta `keycloak/` que verifica `pruebas/unitarias/consistencia.test.ts`.
- **Despliegue por `sha-<commit>` y tolerancia a entorno apagado:** cuando `desplegar.yml` corre por `workflow_run` tras un push a `main`, despliega la etiqueta inmutable `sha-<7-caracteres>` del commit publicado (como recomienda la guía 114). Si el secreto `AZURE_CREDENTIALS` no está definido o si el grupo de recursos `rg-m2-g17` fue destruido con `terraform destroy` para no consumir crédito fuera de las demostraciones, emite un `::notice::` y finaliza con éxito (`exit 0`) para no dejar en rojo los pushes a `main`.
- **Convenciones de workflows del repositorio:** `desplegar.yml` usa `ubuntu-24.04` (guía 010), `timeout-minutes: 15`, pasa todos los datos del evento e inputs por variables de entorno (`env:`), restringe `workflow_run` a `event == 'push'` del propio repositorio y fija la versión exacta `azure/login@v2.3.0`.

## Cómo se verifica
- En `infra/terraform/`: `terraform fmt -check` y `terraform validate` terminan con `Success! The configuration is valid.`.
- Con `terraform apply`, los 4 servicios públicos (`keycloak`, `m6-viajes`, `m2-api` y `m2-panel`) responden `200` en sus chequeos de salud (`/health` y `/salud-panel`), el login OIDC en `m2-panel` redirige a `keycloak` con PKCE S256 y `GET /api/v1/clientes/{clienteId}/viajes` en `m2-api` consulta a `m6-viajes` (Grupo 5) autenticándose con el token de servicio HS256 firmado por M2.
- `npm test`, `npm run lint` y `node scripts/spec-check.mjs` en verde.

## Qué mirar con atención
- Nunca commitear `terraform.tfvars` ni archivos `.tfstate`: ambos están excluidos en `infra/terraform/.gitignore`.
- Cuando no se esté utilizando el entorno en la nube, ejecutar `terraform destroy` dentro de `infra/terraform/` para liberar los recursos del grupo `rg-m2-g17`.
