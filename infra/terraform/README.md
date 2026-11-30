# Infraestructura en Azure Container Apps — M2 Clientes (Grupo 17)

Despliega el ecosistema de M2 Clientes en **Azure Container Apps** con aislamiento de red privada (**Azure Virtual Network** `vnet-m2-g17` con dos subredes: `snet-aca` para Container Apps y `snet-datos` para las bases de datos y caché sin IP pública):

| Recurso | Imagen | Visibilidad | Rol |
|---|---|---|---|
| `aci-datos-g17` (`postgres-m2`, `redis`, `postgres-m6`, `postgres-keycloak`) | `postgres:18.6` + `redis:8.6.8-alpine` + `postgres:16.15` | **Privada en VNet** (`snet-datos`, TCP `5432`, `6379`, `5433` y `5434`) | Bases de datos aisladas de M2, caché Redis de M2, base de M6 y base de Keycloak |
| `keycloak` | `quay.io/keycloak/keycloak:26.8.2` | Externa (HTTPS -> `8080`) | Login OIDC en modo producción (`kc.sh start --import-realm`, `KC_DB=postgres`), con realm generado con `jsondecode`/`jsonencode` sin secretos ni claves del repo |
| `m6-viajes` | `ghcr.io/frre-ds/m6-viajes:sha-2df04db` (`var.m6_image`) | Externa (HTTPS -> `3000`) | Microservicio M6 Viajes (Grupo 5, conectado por IP privada a PostgreSQL 16 y validando el token HS256 de servicio de M2) |
| `m2-api` | `ghcr.io/frre-ds/2026-17-tpi-api` | Externa (HTTPS -> `8082`) | API de M2 en modo `jwks`, con token de servicio HS256 ante M6, Redis y PostgreSQL 18 por IP privada, auto-escalado HTTP y OpenTelemetry |
| `m2-panel` | `ghcr.io/frre-ds/2026-17-tpi-panel` | Externa (HTTPS -> `8083`) | Panel web de M2 en modo `oidc` conectado a `m2-api` y `keycloak` |

Además crea un **Log Analytics Workspace** asociado al entorno para recolectar métricas de CPU, RAM, latencia y cantidad de réplicas en **Azure Monitor**.

---

## 1. Preparación (una sola vez)

1. Iniciar sesión en Azure CLI:
   ```powershell
   az login
   ```
2. Registrar los proveedores necesarios en la suscripción:
   ```powershell
   az provider register --namespace Microsoft.App
   az provider register --namespace Microsoft.OperationalInsights
   az provider register --namespace Microsoft.ContainerInstance
   az provider register --namespace Microsoft.Network
   ```
3. Copiar el archivo de variables de ejemplo y completar `subscription_id`, las contraseñas sensibles y `otel_exporter_otlp_headers`:
   ```powershell
   cd infra/terraform
   cp terraform.tfvars.example terraform.tfvars
   ```

---

## 2. Crear o actualizar la infraestructura

```powershell
terraform init
terraform plan
terraform apply
```

Al terminar, Terraform muestra las URLs públicas:
* `m2_panel_url`: para abrir el Panel web en el navegador con login OIDC de Keycloak (si se definió `keycloak_demo_password` en `terraform.tfvars`, se habilitan los usuarios `cliente1`, `operador1` y `cliente-operador1` con esa contraseña privada).
* `m2_api_url`: URL de la API (`/health` para estado y destino de pruebas de carga).
* `m6_viajes_url`: URL del servicio M6 Viajes.
* `keycloak_url`: servidor de identidad Keycloak.

---

## 3. Actualización continua desde GitHub Actions (`desplegar.yml`)

Una vez creada la infraestructura con Terraform, cada push a `main` que pase `CI` y `Publicar imagen en GHCR` dispara automáticamente `.github/workflows/desplegar.yml`, que actualiza las imágenes de `m2-api` y `m2-panel` en Azure Container Apps con la etiqueta inmutable `sha-<7-caracteres>`.

También se puede ejecutar manualmente desde la pestaña **Actions → Desplegar en Azure Container Apps → Run workflow**, eligiendo el tag de la imagen y la cantidad de réplicas (`min_replicas` y `max_replicas`).

### Secreto requerido en GitHub

En el repositorio (`Settings → Secrets and variables → Actions`), crear el secreto **`AZURE_CREDENTIALS`** con permisos acotados únicamente al grupo de recursos `rg-m2-g17`:

```powershell
az ad sp create-for-rbac --name "sp-github-m2-g17" --role contributor --scopes /subscriptions/<TU_SUBSCRIPTION_ID>/resourceGroups/rg-m2-g17 --sdk-auth
```

*(Si el secreto `AZURE_CREDENTIALS` no está definido o el entorno en Azure está apagado con `terraform destroy`, el workflow `desplegar.yml` omite el despliegue sin marcar error en los pushes).*

---

## 4. Cuidar el crédito de la suscripción

Cuando no se esté usando el entorno, se puede destruir por completo con:

```powershell
terraform destroy
```

y volver a recrear en ~3 minutos con `terraform apply` antes de la demostración.
