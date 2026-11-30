# 173 · Keycloak compartido del consorcio

Issue #173 · rama `fix/173-keycloak-compartido`

## Qué pasaba
Cada módulo levantaba su propio Keycloak para probar, y para integrar había que levantarlos todos. El 2026-11-30 el consorcio acordó usar uno solo: el realm de [lucasbarbagallo/2026-TPI-M1](https://github.com/lucasbarbagallo/2026-TPI-M1), publicado como imagen en `ghcr.io/lucasbarbagallo/2026-tpi-m1/keycloak:latest`. Lo de M2 se sumó a ese realm en lucasbarbagallo/2026-TPI-M1#2, ya mergeada.

El repositorio seguía describiendo un realm propio como la única referencia, y no explicaba cómo apuntar M2 y el panel a otra instancia.

## Qué cambió
- `docs/adr/080-keycloak.md`: una actualización con lo siguiente.
  - El acuerdo del consorcio y qué quedó en el realm compartido.
  - El realm de `keycloak/` queda para el compose y las pruebas de este repositorio.
  - Los cambios en lo que M2 necesita del realm van a los dos lados.
  - La diferencia de versión (Keycloak 23.0.6 contra 26.8.2), y por qué no afecta.
  - Las consecuencias anteriores que dejan de valer.
- `docs/probar-m2.md`, sección 9: el apartado «Con el Keycloak compartido del consorcio».
  - Cómo levantar la instancia con `KC_HOSTNAME` y `KC_HOSTNAME_PORT`, publicada en el mismo puerto que anuncia (`-p <puerto>:8080`).
  - Que el comando con HTTP es solo para una red de prueba, y que una instancia en internet va detrás de un proxy con HTTPS.
  - Qué variables cambian para M2 y para el panel.
  - Qué hacer si el panel corre en otra dirección.
- `README.md`: el enlace a la sección 9 menciona el Keycloak compartido.

Nada cambia en `src/`, `panel/`, `contrato/`, `pruebas/`, `keycloak/` ni en las specs.

## Por qué así
- **No se borra el realm de `keycloak/`:** `keycloak:test`, `front:keycloak` e `integracion:m6` lo levantan solos, sin depender de otro repositorio ni de internet para el realm. Además, el compose usa Keycloak 26.8.2, y la cátedra pide que la solución completa se ejecute localmente (RNF-18).
- **Solo documentación:** M2 y el panel ya toman el emisor, las claves y el token de servicio de variables de entorno (RNF-06). Apuntar a otra instancia es cambiar esas variables.
- **`KC_HOSTNAME` es obligatorio en la instancia compartida.** Se probó el 2026-11-30 con la imagen publicada:
  - Sin `KC_HOSTNAME`, un token pedido como `localhost:18080` trae `iss` `http://localhost:18080/…`, y uno pedido como `keycloak:8080`, `http://keycloak:8080/…`. M2 aceptaría solo uno de los dos.
  - Con `KC_HOSTNAME=localhost` y `KC_HOSTNAME_PORT=18080`, los dos traen `http://localhost:18080/…`, y la configuración OIDC sigue dando las claves por la dirección interna.
- **Puerto publicado igual al anunciado** (revisión de Codacy en #174): con `-p 8080:8080` y otro `KC_HOSTNAME_PORT`, el emisor anunciaría un puerto donde no escucha nadie y fallaría el inicio de sesión.
- **HTTPS fuera de una red de prueba** (revisión de Codacy en #174): por HTTP, las contraseñas y los tokens viajan sin cifrar. La guía no escribe las opciones de proxy de Keycloak 23, porque cambiaron en las versiones siguientes y no se probaron acá; remite a las guías de esa versión.

## Cómo se verifica
- **Realm compartido** (probado el 2026-11-30): la imagen de M1 con el realm importa sin errores (Keycloak 23.0.6), y el verificador de M2 acepta los tokens de `grupo-13`, `cliente1`, `operador1` y `cliente-operador1`.
- **El emisor con y sin `KC_HOSTNAME`:** como se describe en «Por qué así».
- `npm test` y `node scripts/spec-check.mjs` en verde.
