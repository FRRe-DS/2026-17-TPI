# Infraestructura de Despliegue en Azure Container Apps — M2 Clientes (Grupo 17)
# Compatible con Azure Container Apps Express Environments (Azure for Students):
#   1. aci-datos-g17 (PostgreSQL 18 para M2 en 5432, Redis 8.6.8 para caché en 6379, PostgreSQL 16 para M6 en 5433)
#   2. keycloak      (quay.io/keycloak/keycloak:26.8.2, ingress externo HTTPS -> 8080, con ds-2026-realm-realm.json del repo)
#   3. m6-viajes     (ghcr.io/frre-ds/m6-viajes:latest del Grupo 5, ingress externo HTTPS -> 3000, conectado a PostgreSQL 16 y validando el token HS256 de servicio de M2)
#   4. m2-api        (ghcr.io/frre-ds/2026-17-tpi-api, ingress externo HTTPS -> 8082, modo jwks para clientes, token de servicio HS256 hacia M6 G5, Redis, auto-escalado y OTel)
#   5. m2-panel      (ghcr.io/frre-ds/2026-17-tpi-panel, ingress externo HTTPS -> 8083, modo oidc contra Keycloak y m2-api)

locals {
  prefijo = "m2-${var.grupo}"

  etiquetas = {
    proyecto = "tpi-devops-2026"
    modulo   = "m2-clientes"
    grupo    = var.grupo
    gestion  = "terraform"
  }
}

resource "azurerm_resource_group" "m2" {
  name     = "rg-${local.prefijo}"
  location = var.region
  tags     = local.etiquetas
}

# Log Analytics Workspace: recolecta métricas de contenedores y logs para Azure Monitor
resource "azurerm_log_analytics_workspace" "m2" {
  name                = "law-${local.prefijo}"
  location            = azurerm_resource_group.m2.location
  resource_group_name = azurerm_resource_group.m2.name
  sku                 = "PerGB2018"
  retention_in_days   = 30
  tags                = local.etiquetas
}

# Entorno compartido de Azure Container Apps
resource "azurerm_container_app_environment" "m2" {
  name                       = "cae-${local.prefijo}"
  location                   = azurerm_resource_group.m2.location
  resource_group_name        = azurerm_resource_group.m2.name
  log_analytics_workspace_id = azurerm_log_analytics_workspace.m2.id
  tags                       = local.etiquetas
}

locals {
  keycloak_origin = "https://keycloak.${azurerm_container_app_environment.m2.default_domain}"
  m2_panel_origin = "https://m2-panel.${azurerm_container_app_environment.m2.default_domain}"

  # Reutiliza el realm de keycloak/ds-2026-realm-realm.json sin duplicarlo en el repo, agregando el origen público de m2-panel
  # en Azure a las URLs permitidas del cliente OIDC m2-front.
  realm_json = replace(
    replace(
      replace(
        file("${path.module}/../../keycloak/ds-2026-realm-realm.json"),
        "\"redirectUris\": [\"http://localhost:8083/*\", \"http://127.0.0.1:8083/*\"]",
        "\"redirectUris\": [\"http://localhost:8083/*\", \"http://127.0.0.1:8083/*\", \"${local.m2_panel_origin}/*\"]"
      ),
      "\"webOrigins\": [\"http://localhost:8083\", \"http://127.0.0.1:8083\"]",
      "\"webOrigins\": [\"http://localhost:8083\", \"http://127.0.0.1:8083\", \"${local.m2_panel_origin}\"]"
    ),
    "\"post.logout.redirect.uris\": \"http://localhost:8083/*##http://127.0.0.1:8083/*\"",
    "\"post.logout.redirect.uris\": \"http://localhost:8083/*##http://127.0.0.1:8083/*##${local.m2_panel_origin}/*\""
  )
}

# ---------------------------------------------------------------------------
# 1. Bases de datos y caché (PostgreSQL 18 para M2 + Redis 8.6.8 + PostgreSQL 16 para M6)
# ---------------------------------------------------------------------------
resource "azurerm_container_group" "datos" {
  name                = "aci-datos-${var.grupo}"
  location            = azurerm_resource_group.m2.location
  resource_group_name = azurerm_resource_group.m2.name
  ip_address_type     = "Public"
  os_type             = "Linux"
  restart_policy      = "Always"
  tags                = local.etiquetas

  container {
    name   = "postgres-m2"
    image  = "docker.io/library/postgres:18.6"
    cpu    = "0.5"
    memory = "1.0"

    environment_variables = {
      POSTGRES_USER = var.postgres_m2_user
      POSTGRES_DB   = "m2"
    }

    secure_environment_variables = {
      POSTGRES_PASSWORD = var.postgres_m2_password
    }

    ports {
      port     = 5432
      protocol = "TCP"
    }
  }

  container {
    name     = "redis"
    image    = "docker.io/library/redis:8.6.8-alpine"
    cpu      = "0.25"
    memory   = "0.5"
    commands = ["sh", "-c", "exec redis-server --save '' --appendonly no --maxmemory-policy noeviction --requirepass \"$REDIS_PASSWORD\""]

    secure_environment_variables = {
      REDIS_PASSWORD = var.redis_password
    }

    ports {
      port     = 6379
      protocol = "TCP"
    }
  }

  container {
    name   = "postgres-m6"
    image  = "docker.io/library/postgres:16.15"
    cpu    = "0.5"
    memory = "1.0"

    environment_variables = {
      POSTGRES_USER = var.postgres_m6_user
      POSTGRES_DB   = "m6"
      PGPORT        = "5433"
    }

    secure_environment_variables = {
      POSTGRES_PASSWORD = var.postgres_m6_password
    }

    ports {
      port     = 5433
      protocol = "TCP"
    }
  }
}

# ---------------------------------------------------------------------------
# 2. Keycloak 26.8.2 (M1 Identidad - importa keycloak/ds-2026-realm-realm.json)
# ---------------------------------------------------------------------------
resource "azurerm_container_app" "keycloak" {
  name                         = "keycloak"
  container_app_environment_id = azurerm_container_app_environment.m2.id
  resource_group_name          = azurerm_resource_group.m2.name
  revision_mode                = "Single"
  tags                         = local.etiquetas

  secret {
    name  = "realm-gz-b64"
    value = base64gzip(local.realm_json)
  }

  secret {
    name  = "kc-admin-password"
    value = var.keycloak_admin_password
  }

  template {
    min_replicas = 1
    max_replicas = 1

    container {
      name    = "keycloak"
      image   = "quay.io/keycloak/keycloak:26.8.2"
      cpu     = 0.75
      memory  = "1.5Gi"
      command = ["/bin/bash", "-c"]
      args = [
        "mkdir -p /opt/keycloak/data/import && printf 'import java.io.*;import java.util.*;import java.util.zip.*;public class U{public static void main(String[]a)throws Exception{try(var i=new GZIPInputStream(new ByteArrayInputStream(Base64.getDecoder().decode(System.getenv(\"REALM_GZ_B64\"))));var o=new FileOutputStream(a[0])){i.transferTo(o);}}}' > /tmp/U.java && java /tmp/U.java /opt/keycloak/data/import/ds-2026-realm-realm.json && exec /opt/keycloak/bin/kc.sh start-dev --import-realm"
      ]

      env {
        name        = "REALM_GZ_B64"
        secret_name = "realm-gz-b64"
      }
      env {
        name  = "KC_BOOTSTRAP_ADMIN_USERNAME"
        value = var.keycloak_admin_user
      }
      env {
        name        = "KC_BOOTSTRAP_ADMIN_PASSWORD"
        secret_name = "kc-admin-password"
      }
      env {
        name  = "KC_HOSTNAME"
        value = local.keycloak_origin
      }
      env {
        name  = "KC_HOSTNAME_BACKCHANNEL_DYNAMIC"
        value = "true"
      }
      env {
        name  = "KC_PROXY_HEADERS"
        value = "xforwarded"
      }
      env {
        name  = "KC_HTTP_ENABLED"
        value = "true"
      }
      env {
        name  = "KC_HEALTH_ENABLED"
        value = "true"
      }
    }
  }

  ingress {
    external_enabled = true
    target_port      = 8080
    transport        = "auto"

    traffic_weight {
      percentage      = 100
      latest_revision = true
    }
  }
}

# ---------------------------------------------------------------------------
# 3. Módulo 6 (Viajes) — Imagen real publicada en GHCR (Grupo 5 con HS256 / PostgreSQL 16)
# ---------------------------------------------------------------------------
resource "azurerm_container_app" "m6_viajes" {
  name                         = "m6-viajes"
  container_app_environment_id = azurerm_container_app_environment.m2.id
  resource_group_name          = azurerm_resource_group.m2.name
  revision_mode                = "Single"
  tags                         = local.etiquetas

  secret {
    name  = "base-datos-url"
    value = "postgres://${var.postgres_m6_user}:${urlencode(var.postgres_m6_password)}@${azurerm_container_group.datos.ip_address}:5433/m6"
  }

  secret {
    name  = "jwt-secreto"
    value = var.m2_clave_tokens
  }

  template {
    min_replicas = 1
    max_replicas = 1

    container {
      name   = "m6-viajes"
      image  = var.m6_image
      cpu    = 0.5
      memory = "1Gi"

      env {
        name  = "PUERTO"
        value = tostring(var.m6_puerto)
      }
      env {
        name  = "LOG_FORMATO"
        value = "json"
      }
      env {
        name  = "PERSISTENCIA"
        value = "postgres"
      }
      env {
        name        = "BASE_DATOS_URL"
        secret_name = "base-datos-url"
      }
      env {
        name  = "PUBLICADOR_EVENTOS"
        value = "log"
      }
      env {
        name  = "IDEMPOTENCIA"
        value = "memoria"
      }
      env {
        name        = "JWT_SECRETO"
        secret_name = "jwt-secreto"
      }
      env {
        name  = "VALIDADOR_QR"
        value = "simulado"
      }
      env {
        name  = "REGISTRO_TARIFA"
        value = "ninguno"
      }
    }
  }

  ingress {
    external_enabled = true
    target_port      = var.m6_puerto
    transport        = "auto"

    traffic_weight {
      percentage      = 100
      latest_revision = true
    }
  }

  depends_on = [
    azurerm_container_group.datos
  ]
}

# ---------------------------------------------------------------------------
# 4. M2 Clientes API (Grupo 17) + Redis + Keycloak RS256 + Token servicio HS256 a M6 G5 + Auto-escalado + OTel
# ---------------------------------------------------------------------------
resource "azurerm_container_app" "m2_api" {
  name                         = "m2-api"
  container_app_environment_id = azurerm_container_app_environment.m2.id
  resource_group_name          = azurerm_resource_group.m2.name
  revision_mode                = "Single"
  tags                         = local.etiquetas

  secret {
    name  = "m2-url-bd"
    value = "postgres://${var.postgres_m2_user}:${urlencode(var.postgres_m2_password)}@${azurerm_container_group.datos.ip_address}:5432/m2"
  }

  secret {
    name  = "m2-url-redis"
    value = "redis://:${urlencode(var.redis_password)}@${azurerm_container_group.datos.ip_address}:6379"
  }

  secret {
    name  = "m2-clave-tokens"
    value = var.m2_clave_tokens
  }

  secret {
    name  = "otel-headers"
    value = var.otel_exporter_otlp_headers != "" ? var.otel_exporter_otlp_headers : "Authorization=Basic none"
  }

  template {
    min_replicas = var.m2_min_replicas
    max_replicas = var.m2_max_replicas

    http_scale_rule {
      name                = "http-concurrency"
      concurrent_requests = tostring(var.m2_http_concurrency_scale)
    }

    container {
      name   = "m2-api"
      image  = var.m2_api_image
      cpu    = 0.5
      memory = "1Gi"

      env {
        name        = "M2_URL_BD"
        secret_name = "m2-url-bd"
      }
      env {
        name  = "M2_PUERTO"
        value = "8082"
      }
      env {
        name        = "M2_CLAVE_TOKENS"
        secret_name = "m2-clave-tokens"
      }
      env {
        name  = "M2_MODO_TOKENS"
        value = "jwks"
      }
      env {
        name  = "M2_EMISOR_TOKENS"
        value = "https://${azurerm_container_app.keycloak.ingress[0].fqdn}/realms/ds-2026-realm"
      }
      env {
        name  = "M2_AUDIENCIA_TOKENS"
        value = "m2-clientes"
      }
      env {
        name  = "M2_CAMPO_ROLES"
        value = "roles"
      }
      env {
        name  = "M2_URL_JWKS"
        value = "https://${azurerm_container_app.keycloak.ingress[0].fqdn}/realms/ds-2026-realm/protocol/openid-connect/certs"
      }
      env {
        name  = "M2_URL_M6"
        value = "https://${azurerm_container_app.m6_viajes.ingress[0].fqdn}"
      }
      env {
        name  = "M2_AUDIENCIA_M6"
        value = "m6-viajes"
      }
      env {
        name        = "M2_URL_REDIS"
        secret_name = "m2-url-redis"
      }
      env {
        name  = "M2_TIEMPO_BD_MS"
        value = "5000"
      }
      env {
        name  = "M2_TIEMPO_MODULOS_MS"
        value = "5000"
      }

      # Variables de OpenTelemetry para Grafana Cloud
      env {
        name  = "OTEL_SERVICE_NAME"
        value = var.otel_service_name
      }
      env {
        name  = "OTEL_EXPORTER_OTLP_ENDPOINT"
        value = var.otel_exporter_otlp_endpoint
      }
      env {
        name        = "OTEL_EXPORTER_OTLP_HEADERS"
        secret_name = "otel-headers"
      }
      env {
        name  = "OTEL_RESOURCE_ATTRIBUTES"
        value = var.otel_resource_attributes
      }
    }
  }

  ingress {
    external_enabled = true
    target_port      = 8082
    transport        = "auto"

    traffic_weight {
      percentage      = 100
      latest_revision = true
    }
  }

  depends_on = [
    azurerm_container_group.datos,
    azurerm_container_app.keycloak,
    azurerm_container_app.m6_viajes
  ]
}

# ---------------------------------------------------------------------------
# 5. M2 Clientes Panel Web (Grupo 17 - modo OIDC con PKCE contra Keycloak)
# ---------------------------------------------------------------------------
resource "azurerm_container_app" "m2_panel" {
  name                         = "m2-panel"
  container_app_environment_id = azurerm_container_app_environment.m2.id
  resource_group_name          = azurerm_resource_group.m2.name
  revision_mode                = "Single"
  tags                         = local.etiquetas

  template {
    min_replicas = 1
    max_replicas = 2

    container {
      name   = "m2-panel"
      image  = var.m2_panel_image
      cpu    = 0.25
      memory = "0.5Gi"

      env {
        name  = "PANEL_MODO_AUTH"
        value = "oidc"
      }
      env {
        name  = "PANEL_ESCUCHA"
        value = "0.0.0.0"
      }
      env {
        name  = "PANEL_PUERTO"
        value = "8083"
      }
      env {
        name  = "PANEL_URL_M2"
        value = "https://${azurerm_container_app.m2_api.ingress[0].fqdn}"
      }
      env {
        name  = "PANEL_URL_M2_PUBLICA"
        value = "https://${azurerm_container_app.m2_api.ingress[0].fqdn}"
      }
      env {
        name  = "PANEL_ORIGEN_PUBLICO"
        value = local.m2_panel_origin
      }
      env {
        name  = "PANEL_OIDC_EMISOR"
        value = "https://${azurerm_container_app.keycloak.ingress[0].fqdn}/realms/ds-2026-realm"
      }
      env {
        name  = "PANEL_OIDC_URL_INTERNA"
        value = "https://${azurerm_container_app.keycloak.ingress[0].fqdn}/realms/ds-2026-realm"
      }
      env {
        name  = "PANEL_OIDC_CLIENTE"
        value = "m2-front"
      }
      env {
        name  = "PANEL_TIEMPO_IDENTIDAD_MS"
        value = "5000"
      }
      env {
        name  = "PANEL_M6_SIMULADO"
        value = "no"
      }
    }
  }

  ingress {
    external_enabled = true
    target_port      = 8083
    transport        = "auto"

    traffic_weight {
      percentage      = 100
      latest_revision = true
    }
  }

  depends_on = [
    azurerm_container_app.m2_api,
    azurerm_container_app.keycloak
  ]
}
