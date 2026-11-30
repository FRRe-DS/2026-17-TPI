variable "subscription_id" {
  description = "ID de la suscripción de Azure (az account show --query id -o tsv)."
  type        = string
}

variable "grupo" {
  description = "Identificador del grupo para nombrar los recursos en Azure."
  type        = string
  default     = "g17"
}

variable "region" {
  description = "Región de Azure permitida en la suscripción de estudiante (por ejemplo: brazilsouth, eastus, eastus2, southcentralus, chilecentral)."
  type        = string
  default     = "brazilsouth"
}

variable "m2_api_image" {
  description = "Imagen de la API de M2 publicada en GHCR (fijar sha-<commit> para mediciones reproducibles)."
  type        = string
  default     = "ghcr.io/frre-ds/2026-17-tpi-api:latest"
}

variable "m2_panel_image" {
  description = "Imagen del Panel web de M2 publicada en GHCR (fijar sha-<commit> para mediciones reproducibles)."
  type        = string
  default     = "ghcr.io/frre-ds/2026-17-tpi-panel:latest"
}

variable "m6_image" {
  description = "Imagen publicada en GHCR del Módulo 6 (Viajes) del Grupo 5, fijada a un tag sha inmutable."
  type        = string
  default     = "ghcr.io/frre-ds/m6-viajes:sha-2df04db"
}

variable "m6_puerto" {
  description = "Puerto en el que escucha el contenedor de M6 (Grupo 5 usa 3000)."
  type        = number
  default     = 3000
}

# --- Credenciales sensibles (se definen en terraform.tfvars, nunca se suben a Git) ---

variable "postgres_m2_user" {
  description = "Usuario de PostgreSQL 18 para M2."
  type        = string
  default     = "m2"
}

variable "postgres_m2_password" {
  description = "Contraseña de PostgreSQL 18 para M2 (sensible, se define en terraform.tfvars)."
  type        = string
  sensitive   = true
}

variable "postgres_m6_user" {
  description = "Usuario de PostgreSQL 16 para M6."
  type        = string
  default     = "m6"
}

variable "postgres_m6_password" {
  description = "Contraseña de PostgreSQL 16 para M6 (sensible, se define en terraform.tfvars)."
  type        = string
  sensitive   = true
}

variable "keycloak_db_user" {
  description = "Usuario de PostgreSQL 18 para la base de datos de Keycloak."
  type        = string
  default     = "keycloak"
}

variable "keycloak_db_password" {
  description = "Contraseña de PostgreSQL 18 para la base de datos de Keycloak (sensible, se define en terraform.tfvars)."
  type        = string
  sensitive   = true
}

variable "redis_password" {
  description = "Contraseña de Redis 8.6.8 para la caché de estado de cuenta de M2 (sensible, se define en terraform.tfvars)."
  type        = string
  sensitive   = true
}

variable "keycloak_admin_user" {
  description = "Usuario administrador de Keycloak."
  type        = string
  default     = "admin"
}

variable "keycloak_admin_password" {
  description = "Contraseña de administrador de Keycloak (sensible, se define en terraform.tfvars)."
  type        = string
  sensitive   = true
}

variable "keycloak_demo_password" {
  description = "Contraseña privada para los usuarios de demostración en la nube (cliente1, operador1, cliente-operador1). Si queda vacía, no se importa ningún usuario humano en el realm."
  type        = string
  default     = ""
  sensitive   = true
}

variable "m2_clave_tokens" {
  description = "Clave compartida HS256 de al menos 32 caracteres con la que M2 firma su token de servicio ante M6 (Grupo 5) (sensible, se define en terraform.tfvars)."
  type        = string
  sensitive   = true
}

# --- Escalado horizontal de M2 API ---

variable "m2_min_replicas" {
  description = "Mínimo de réplicas para M2 API (1 para pruebas sin escalado; 2+ para alta disponibilidad)."
  type        = number
  default     = 1
}

variable "m2_max_replicas" {
  description = "Máximo de réplicas para M2 API (1 para pruebas sin réplicas; 3-5 para auto-escalado bajo carga)."
  type        = number
  default     = 3
}

variable "m2_http_concurrency_scale" {
  description = "Cantidad de peticiones HTTP concurrentes por réplica a partir de la cual Azure Container Apps escala horizontalmente M2 API."
  type        = number
  default     = 50
}

# --- Variables de OpenTelemetry (Grafana Cloud / OTLP) ---

variable "otel_service_name" {
  description = "Nombre del servicio en Grafana / OpenTelemetry."
  type        = string
  default     = "m2-clientes-grupo17"
}

variable "otel_exporter_otlp_endpoint" {
  description = "Endpoint OTLP de Grafana Cloud (ej: https://otlp-gateway-prod-sa-east-1.grafana.net/otlp)."
  type        = string
  default     = "https://otlp-gateway-prod-sa-east-1.grafana.net/otlp"
}

variable "otel_exporter_otlp_headers" {
  description = "Header Authorization para Grafana Cloud OTLP (Authorization=Basic ...). Se pasa en terraform.tfvars (no se sube a Git)."
  type        = string
  default     = ""
  sensitive   = true
}

variable "otel_resource_attributes" {
  description = "Atributos extra del recurso OpenTelemetry."
  type        = string
  default     = "grupo=grupo17"
}
