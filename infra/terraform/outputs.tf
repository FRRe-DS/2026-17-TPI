output "resource_group_name" {
  description = "Nombre del grupo de recursos en Azure (para el workflow desplegar.yml)."
  value       = azurerm_resource_group.m2.name
}

output "m2_api_url" {
  description = "URL pública HTTPS de la API de M2 Clientes."
  value       = "https://${azurerm_container_app.m2_api.ingress[0].fqdn}"
}

output "m2_panel_url" {
  description = "URL pública HTTPS del Panel web de M2 Clientes."
  value       = "https://${azurerm_container_app.m2_panel.ingress[0].fqdn}"
}

output "m6_viajes_url" {
  description = "URL pública HTTPS de M6 Viajes."
  value       = "https://${azurerm_container_app.m6_viajes.ingress[0].fqdn}"
}

output "keycloak_url" {
  description = "URL pública HTTPS de Keycloak (usuario: cliente1 / pass: cliente1-contrasena-de-desarrollo, operador1 / pass: operador1-contrasena-de-desarrollo)."
  value       = "https://${azurerm_container_app.keycloak.ingress[0].fqdn}"
}

output "keycloak_client_secrets" {
    value     = { for k, v in random_password.keycloak_client_secrets : k => v.result }
      sensitive = true
}
