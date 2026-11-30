# 161 · Infraestructura Terraform y workflow de despliegue en Azure Container Apps

Issue #161 · rama `fix/161-despliegue-azure`

## Qué pasaba
Con las imágenes de la API (`ghcr.io/frre-ds/2026-17-tpi-api`, #114) y del panel (`ghcr.io/frre-ds/2026-17-tpi-panel`, #159) publicadas automáticamente en GitHub Container Registry, faltaban en el repositorio la definición de infraestructura como código (Terraform) y el workflow de despliegue continuo para aprovisionar y actualizar el ecosistema completo del módulo M2 en Azure Container Apps.

## Qué cambió
- El workflow convierte a minúsculas los nombres de imagen de la API y el panel antes de desplegarlos, para que coincidan con los publicados en GHCR. El tag se conserva sin cambios.
- `infra/terraform/`: configuración de Terraform (`versions.tf`, `variables.tf`, `main.tf`, `outputs.tf`, `terraform.tfvars.example`, `.gitignore` y `README.md`) que aprovisiona en Azure:
  - Grupo de recursos (`rg-m2-g17`), red virtual privada `vnet-m2-g17` (`10.0.0.0/16`) con dos subredes delegadas (`snet-aca` `10.0.0.0/23` para Container Apps y `snet-datos` `10.0.2.0/24` para datos), Log Analytics Workspace (`law-m2-g17`) para métricas y logs en Azure Monitor, y Container App Environment (`cae-m2-g17`) con perfil de carga `Consumption`.
  - Container Group `aci-datos-g17` desplegado con IP privada (`ip_address_type = "Private"` en `snet-datos`, sin exposición a internet) con PostgreSQL 18 (`5432`, base exclusiva de M2), Redis 8.6.8 (`6379`, caché exclusiva de estado de cuenta de M2), PostgreSQL 16 (`5433`, base exclusiva de M6 con comando explícito `-p 5433`) y PostgreSQL 18 (`5434`, base exclusiva de Keycloak con comando explícito `-p 5434`).
  - Container App `keycloak` (`quay.io/keycloak/keycloak:26.8.2`) en modo producción (`kc.sh start --import-realm`) con persistencia en PostgreSQL (`KC_DB=postgres` hacia el puerto `5434` privado), cuyo realm se transforma estructuradamente con `jsondecode`/`jsonencode` reemplazando todos los secretos de clientes por `random_password` y eliminando las credenciales conocidas del repositorio.
  - Container App `m6-viajes` (`ghcr.io/frre-ds/m6-viajes:sha-2df04db` del Grupo 5, puerto `3000`), fijada a un tag `sha-` inmutable, conectada por IP privada a su base PostgreSQL 16 y validando con `JWT_SECRETO` el token de servicio HS256 emitido por `m2-api`.
  - Container App `m2-api` (`ghcr.io/frre-ds/2026-17-tpi-api:latest`), configurada en modo `jwks` para validar tokens de usuarios contra `keycloak` y firmando su token de servicio HS256 (`M2_CLAVE_TOKENS`, rol `SERVICIO`) para consultar a `m6-viajes` (Grupo 5), conectada por IP privada a PostgreSQL 18 y Redis 8.6.8, con regla de auto-escalado horizontal por concurrencia HTTP y variables de exportación OTLP para OpenTelemetry.
  - Container App `m2-panel` (`ghcr.io/frre-ds/2026-17-tpi-panel:latest`), configurada en modo `oidc` con PKCE S256 contra `keycloak` y conectada a `m2-api`.
- `.github/workflows/desplegar.yml`: workflow en `ubuntu-24.04` que se dispara tras finalizar en verde `Publicar imagen en GHCR` en `main` (o manualmente vía `workflow_dispatch`), verifica que el `head_sha` corresponda al último commit de `main`, actualiza las imágenes de `m2-api` y `m2-panel` en Azure y comprueba `GET /health`.

Nada cambia en `src/`, `panel/`, `contrato/`, `migraciones/`, `pruebas/`, `keycloak/`, `Dockerfile`, `panel/Dockerfile`, `docker-compose.yml` ni en `.github/workflows/ci.yml`.

## Por qué así
- **Bases de datos y caché en subred privada (`ip_address_type = "Private"`) y aislamiento por módulo (RNF-05):** `aci-datos-g17` corre dentro de la subred delegada `snet-datos` (`10.0.2.0/24`) y el entorno de Container Apps dentro de `snet-aca` (`10.0.0.0/23`), por lo que los puertos `5432`, `6379`, `5433` y `5434` no quedan expuestos a internet y solo son alcanzables desde la VNet. Cada servicio cuenta con su propio almacenamiento separado y autenticado (`postgres-m2` y `redis` exclusivos de M2, `postgres-m6` exclusivo de M6 y `postgres-keycloak` exclusivo de Keycloak).
- **Realm de la nube generado con `jsondecode`/`jsonencode` sin secretos ni usuarios con claves del repositorio:** en lugar de usar `replace()` sobre texto plano, `main.tf` decodifica el JSON de `keycloak/ds-2026-realm-realm.json`, rota los secretos de todos los clientes confidenciales mediante `random_password`, configura el origen HTTPS de `m2-panel` en `m2-front` y descarta los usuarios humanos con contraseñas de desarrollo conocidas (solo aprovisiona cuentas de demostración si se define la variable sensible `keycloak_demo_password` en `terraform.tfvars`).
- **Keycloak en modo producción (`kc.sh start --import-realm` con `KC_DB=postgres`):** evita el almacenamiento efímero en archivo de `start-dev` y opera con `KC_HOSTNAME`, `KC_PROXY_HEADERS=xforwarded` y `KC_HTTP_ENABLED=true` detrás del ingress TLS de Container Apps.
- **Imagen de M6 fijada a tag inmutable (`sha-2df04db`) y despliegue continuo por `sha-<commit>`:** evita que una actualización externa a `:latest` del Grupo 5 rompa el entorno sin aviso. En `desplegar.yml`, los despliegues automáticos verifican que `HEAD_SHA` siga siendo la punta de `main`, omiten la actualización solo si `AZURE_CREDENTIALS` no está definido o si Azure informa `ResourceNotFound`/`ResourceGroupNotFound` (entorno apagado con `terraform destroy`) y fallan explícitamente ante cualquier otro error de consulta.
- **Convenciones de workflows del repositorio:** `desplegar.yml` usa `ubuntu-24.04` (guía 010), `timeout-minutes: 15`, pasa todos los datos del evento e inputs por variables de entorno (`env:`), restringe `workflow_run` a `event == 'push'` del propio repositorio y fija `azure/login` al SHA completo verificado de `v2.3.0`.

## Cómo se verifica
- En `infra/terraform/`: `terraform fmt -check` y `terraform validate` terminan con `Success! The configuration is valid.`.
- Con `terraform apply`, `aci-datos-g17` obtiene IP privada `10.0.2.x`, los 4 servicios públicos (`keycloak`, `m6-viajes`, `m2-api` y `m2-panel`) responden `200` en sus chequeos de salud (`/health` y `/salud-panel`), el login OIDC en `m2-panel` redirige a `keycloak` con PKCE S256 y `GET /api/v1/clientes/{clienteId}/viajes` en `m2-api` consulta a `m6-viajes` (Grupo 5) autenticándose con el token de servicio HS256 firmado por M2.
- `npm test`, `npm run lint` y `node scripts/spec-check.mjs` en verde.

## Qué mirar con atención
- Nunca commitear `terraform.tfvars` ni archivos `.tfstate`: ambos están excluidos en `infra/terraform/.gitignore`.
- Cuando no se esté utilizando el entorno en la nube, ejecutar `terraform destroy` dentro de `infra/terraform/` para liberar los recursos del grupo `rg-m2-g17`.
