# Infraestructura de Despliegue en Azure Container Apps — M2 Clientes (Grupo 17)
# Arquitectura con aislamiento de red privada (VNet):
#   1. vnet-m2-g17    (10.0.0.0/16 con snet-aca 10.0.0.0/23 para Container Apps y snet-datos 10.0.2.0/24 para bases de datos)
#   2. aci-datos-g17  (ip_address_type = "Private" en snet-datos: PostgreSQL 18 de M2 en 5432, Redis 8.6.8 en 6379, PostgreSQL 16 de M6 en 5433 y PostgreSQL 18 de Keycloak en 5434)
#   3. keycloak       (quay.io/keycloak/keycloak:26.8.2 en modo producción kc.sh start --import-realm con KC_DB=postgres y realm generado por jsondecode/jsonencode sin secretos ni claves del repo)
#   4. m6-viajes      (ghcr.io/frre-ds/m6-viajes:sha-2df04db del Grupo 5, ingress HTTPS -> 3000, conectado por IP privada a PostgreSQL 16)
#   5. m2-api         (ghcr.io/frre-ds/2026-17-tpi-api, ingress HTTPS -> 8082, modo jwks, token de servicio HS256 hacia M6 G5, Redis y PostgreSQL 18 por IP privada, auto-escalado y OTel)
#   6. m2-panel       (ghcr.io/frre-ds/2026-17-tpi-panel, ingress HTTPS -> 8083, modo oidc contra Keycloak y m2-api)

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

# ---------------------------------------------------------------------------
# 1. Red virtual privada (VNet) con dos subredes: Container Apps y Bases de Datos
# ---------------------------------------------------------------------------
resource "azurerm_virtual_network" "m2" {
  name                = "vnet-${local.prefijo}"
  location            = azurerm_resource_group.m2.location
  resource_group_name = azurerm_resource_group.m2.name
  address_space       = ["10.0.0.0/16"]
  tags                = local.etiquetas
}

resource "azurerm_subnet" "aca" {
  name                 = "snet-aca"
  resource_group_name  = azurerm_resource_group.m2.name
  virtual_network_name = azurerm_virtual_network.m2.name
  address_prefixes     = ["10.0.0.0/23"]

  delegation {
    name = "aca-delegation"

    service_delegation {
      name    = "Microsoft.App/environments"
      actions = ["Microsoft.Network/virtualNetworks/subnets/join/action"]
    }
  }
}

resource "azurerm_subnet" "datos" {
  name                 = "snet-datos"
  resource_group_name  = azurerm_resource_group.m2.name
  virtual_network_name = azurerm_virtual_network.m2.name
  address_prefixes     = ["10.0.2.0/24"]

  delegation {
    name = "aci-delegation"

    service_delegation {
      name    = "Microsoft.ContainerInstance/containerGroups"
      actions = ["Microsoft.Network/virtualNetworks/subnets/action"]
    }
  }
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

# Entorno compartido de Azure Container Apps conectado a la subred snet-aca
resource "azurerm_container_app_environment" "m2" {
  name                       = "cae-${local.prefijo}"
  location                   = azurerm_resource_group.m2.location
  resource_group_name        = azurerm_resource_group.m2.name
  log_analytics_workspace_id = azurerm_log_analytics_workspace.m2.id
  infrastructure_subnet_id   = azurerm_subnet.aca.id

  workload_profile {
    name                  = "Consumption"
    workload_profile_type = "Consumption"
  }

  tags = local.etiquetas
}

# Secretos aleatorios generados para las cuentas de servicio del realm en la nube (nunca usa los secretos del repositorio público)
resource "random_password" "keycloak_client_secrets" {
    for_each = toset([
          for c in local.realm_base.clients : c.clientId
              if try(c.secret, null) != null
    ])

      length  = 32
        special = false
}

locals {
  keycloak_origin = "https://keycloak.${azurerm_container_app_environment.m2.default_domain}"
  m2_panel_origin = "https://m2-panel.${azurerm_container_app_environment.m2.default_domain}"

  # Decodifica estructuradamente el realm del repositorio (sin usar replace() sobre texto JSON)
  realm_base = jsondecode(file("${path.module}/../../keycloak/ds-2026-realm-realm.json"))

  # Reemplaza todos los secretos de clientes confidenciales por un secreto aleatorio y configura las URLs HTTPS de m2-front
  clientes_servicio = [
    for c in local.realm_base.clients : merge(c, {
      secret = random_password.keycloak_client_secrets[c.clientId].result
    })
    if try(c.secret, null) != null
  ]

  clientes_publicos_otros = [
    for c in local.realm_base.clients : c
    if try(c.secret, null) == null && c.clientId != "m2-front"
  ]

  clientes_front = [
    for c in local.realm_base.clients : merge(c, {
      redirectUris = ["${local.m2_panel_origin}/*"]
      webOrigins   = [local.m2_panel_origin]
      attributes = merge(try(c.attributes, {}), {
        "post.logout.redirect.uris" = "${local.m2_panel_origin}/*"
      })
    })
    if c.clientId == "m2-front"
  ]

  realm_clients = concat(local.clientes_servicio, local.clientes_publicos_otros, local.clientes_front)

  # Conserva las cuentas de servicio (que no tienen contraseña) y solo incluye usuarios de demo si se definió var.keycloak_demo_password en terraform.tfvars
  usuarios_servicio = [
    for u in local.realm_base.users : u
    if try(u.serviceAccountClientId, null) != null
  ]

  usuarios_demo = var.keycloak_demo_password == "" ? [] : [
    for u in local.realm_base.users : merge(u, {
      credentials = [
        {
          type      = "password"
          value     = var.keycloak_demo_password
          temporary = false
        }
      ]
    })
    if contains(["cliente1", "operador1", "cliente-operador1"], try(u.username, ""))
  ]

  realm_json = jsonencode(merge(local.realm_base, {
    clients = local.realm_clients
    users   = concat(local.usuarios_servicio, local.usuarios_demo)
  }))
}

# ---------------------------------------------------------------------------
# 2. Bases de datos y caché en subred privada (ip_address_type = "Private")
#    - postgres-m2       (5432): exclusiva de M2 Clientes
#    - redis             (6379): exclusiva de M2 Clientes (caché de estado de cuenta)
#    - postgres-m6       (5433): exclusiva de M6 Viajes
#    - postgres-keycloak (5434): exclusiva de Keycloak 26
# ---------------------------------------------------------------------------
resource "azurerm_container_group" "datos" {
  name                = "aci-datos-${var.grupo}"
  location            = azurerm_resource_group.m2.location
  resource_group_name = azurerm_resource_group.m2.name
  ip_address_type     = "Private"
  subnet_ids          = [azurerm_subnet.datos.id]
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
    name     = "postgres-m6"
    image    = "docker.io/library/postgres:16.15"
    cpu      = "0.5"
    memory   = "1.0"
    commands = ["docker-entrypoint.sh", "postgres", "-p", "5433"]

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

  container {
    name     = "postgres-keycloak"
    image    = "docker.io/library/postgres:18.6"
    cpu      = "0.5"
    memory   = "1.0"
    commands = ["docker-entrypoint.sh", "postgres", "-p", "5434"]

    environment_variables = {
      POSTGRES_USER = var.keycloak_db_user
      POSTGRES_DB   = "keycloak"
      PGPORT        = "5434"
    }

    secure_environment_variables = {
      POSTGRES_PASSWORD = var.keycloak_db_password
    }

    ports {
      port     = 5434
      protocol = "TCP"
    }
  }
}

# ---------------------------------------------------------------------------
# 3. Keycloak 26.8.2 en modo producción (kc.sh start --import-realm + KC_DB=postgres)
# ---------------------------------------------------------------------------
resource "azurerm_container_app" "keycloak" {
  name                         = "keycloak"
  container_app_environment_id = azurerm_container_app_environment.m2.id
  resource_group_name          = azurerm_resource_group.m2.name
  revision_mode                = "Single"
  workload_profile_name        = "Consumption"
  tags                         = local.etiquetas

  secret {
    name  = "realm-gz-b64"
    value = base64gzip(local.realm_json)
  }

  secret {
    name  = "kc-admin-password"
    value = var.keycloak_admin_password
  }

  secret {
    name  = "kc-db-password"
    value = var.keycloak_db_password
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
        "mkdir -p /opt/keycloak/data/import && printf 'import java.io.*;import java.util.*;import java.util.zip.*;public class U{public static void main(String[]a)throws Exception{try(var i=new GZIPInputStream(new ByteArrayInputStream(Base64.getDecoder().decode(System.getenv(\"REALM_GZ_B64\"))));var o=new FileOutputStream(a[0])){i.transferTo(o);}}}' > /tmp/U.java && java /tmp/U.java /opt/keycloak/data/import/ds-2026-realm-realm.json && exec /opt/keycloak/bin/kc.sh start --import-realm"
      ]

      env {
        name        = "REALM_GZ_B64"
        secret_name = "realm-gz-b64"
      }
      env {
        name  = "KC_DB"
        value = "postgres"
      }
      env {
        name  = "KC_DB_URL"
        value = "jdbc:postgresql://${azurerm_container_group.datos.ip_address}:5434/keycloak"
      }
      env {
        name  = "KC_DB_USERNAME"
        value = var.keycloak_db_user
      }
      env {
        name        = "KC_DB_PASSWORD"
        secret_name = "kc-db-password"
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

  depends_on = [
    azurerm_container_group.datos
  ]
}

# ---------------------------------------------------------------------------
# 4. Módulo 6 (Viajes) — Imagen del Grupo 5 fijada a tag sha inmutable
# ---------------------------------------------------------------------------
resource "azurerm_container_app" "m6_viajes" {
  name                         = "m6-viajes"
  container_app_environment_id = azurerm_container_app_environment.m2.id
  resource_group_name          = azurerm_resource_group.m2.name
  revision_mode                = "Single"
  workload_profile_name        = "Consumption"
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
# 5. M2 Clientes API (Grupo 17) + Redis + Keycloak RS256 + Token servicio HS256 a M6 G5 + Auto-escalado + OTel
# ---------------------------------------------------------------------------
resource "azurerm_container_app" "m2_api" {
  name                         = "m2-api"
  container_app_environment_id = azurerm_container_app_environment.m2.id
  resource_group_name          = azurerm_resource_group.m2.name
  revision_mode                = "Single"
  workload_profile_name        = "Consumption"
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

  lifecycle {
    ignore_changes = [
      template[0].container[0].image,
    ]
  }
}

# ---------------------------------------------------------------------------
# 6. M2 Clientes Panel Web (Grupo 17 - modo OIDC con PKCE contra Keycloak)
# ---------------------------------------------------------------------------
resource "azurerm_container_app" "m2_panel" {
  name                         = "m2-panel"
  container_app_environment_id = azurerm_container_app_environment.m2.id
  resource_group_name          = azurerm_resource_group.m2.name
  revision_mode                = "Single"
  workload_profile_name        = "Consumption"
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

  lifecycle {
    ignore_changes = [
      template[0].container[0].image,
    ]
  }
}
