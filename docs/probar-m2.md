# Probar M2 Clientes y entender el repositorio

Guía para quien evalúa el módulo y para el grupo. Dice cómo ver cada funcionalidad funcionando, cómo correr las pruebas y dónde está cada cosa. Lo que se afirma acá se comprobó con el servicio levantado: el recorrido de la sección 1 es el script `scripts/demo.mjs`.

## 1. Prueba rápida: tres comandos

Hace falta Node.js 24 (desde la 24.2) y Docker con compose v2, usable sin `sudo`.

```bash
docker compose up -d --build --wait     # servicio M2, su base PostgreSQL propia y Redis
node scripts/demo.mjs                   # recorre todas las funcionalidades y comprueba cada respuesta
docker compose down                     # al terminar (agrega -v para borrar también los datos)
```

La demo crea un cliente nuevo en cada corrida, así que se puede repetir sin limpiar la base. Levanta por su cuenta un M6 simulado (un contenedor llamado `m6-simulado`), lo usa para calificaciones e historial y lo borra al terminar. Imprime una línea por paso con ✔ o ✘ y termina con código distinto de cero si alguna respuesta no es la que dice el contrato. Con `--detalle` muestra además el `curl` equivalente y la respuesta completa de cada paso; con `--dejar-m6` deja el M6 simulado arriba al terminar, con los viajes del cliente de la demostración (se borra con `docker rm -f m6-simulado`).

Si el panel está levantado (`--profile panel`, sección 7), la demo detiene el M6 del panel mientras corre y lo vuelve a arrancar al terminar: los dos responden al nombre de red `m6` y M2 no puede tener dos. El M6 del panel vuelve con su modo y sus viajes de ejemplo de arranque.

Lo que recorre, por requisito de la cátedra:

| Requisito | Qué se comprueba | Secciones de la demo |
|---|---|---|
| RF-2.1 Perfil | Crear (201 con `Location`), repetir la solicitud sin duplicar, un segundo perfil (409), validar el cuerpo (400), consultar, actualizar parcialmente | 2 |
| RF-2.2 Direcciones frecuentes | Alta, listado, consulta, cambio, baja y 404 posterior, tipo inválido | 3 |
| RF-2.3 Preferencias | Vacías al principio, guardar, volver a leer, valor inválido | 4 |
| RF-2.4 Historial de viajes | La lista que arma M6, con `calificado` en cada viaje | 6 |
| RF-2.5 Calificación del conductor | Calificar un viaje completado, repetición idempotente, duplicado (409), clave reutilizada con otro cuerpo (422), viaje en curso (422), ajeno o inexistente (404), puntaje inválido (400) | 7 |
| RF-2.6 Estado de cuenta | Bloquear (OPERADOR), consultar el estado como otro módulo (SERVICIO), levantar el bloqueo | 5 |
| Seguridad y errores (RNF-03) | Sin token (401), token de otro cliente o con el rol equivocado (403), errores `application/problem+json` | 1 |
| Resiliencia (RNF-13) | Con M6 caído, calificar y el historial dan 503 con `Retry-After`; lo que no depende de M6 sigue respondiendo | 8 |
| Caché del estado de cuenta (RNF-11, spec 107) | Consulta fría que deja una copia con vencimiento, consulta caliente con el mismo cuerpo leída de Redis, bloqueo que la descarta, y Redis detenido sin cambiar la respuesta ni `/health` | 9 |

## 2. Probar a mano

Mientras no exista M1, el propio servicio firma los tokens. El comando va dentro del contenedor y escribe solo el token:

```bash
TOKEN=$(docker compose exec -T m2 node dist/herramientas/token.js --sub 00000000-0000-4000-8000-000000000001 --roles CLIENTE)
curl -s -H "Authorization: Bearer $TOKEN" http://localhost:8082/api/v1/clientes/00000000-0000-4000-8000-000000000001
```

El `sub` de un CLIENTE es su `clienteId`. Roles reconocidos: `CLIENTE`, `CONDUCTOR`, `OPERADOR` y `SERVICIO`. Las altas piden además un encabezado `Idempotency-Key`: repetir la misma clave con el mismo cuerpo devuelve la misma respuesta sin duplicar nada.

Quién puede qué (lo dice el `security` de cada operación en `contrato/openapi.yml`; un CLIENTE solo opera sobre su propio perfil):

| Operaciones | Roles |
|---|---|
| Crear, actualizar el perfil; crear, actualizar y eliminar direcciones; guardar preferencias; calificar | CLIENTE |
| Consultar el perfil, direcciones, preferencias, historial, calificaciones | CLIENTE, OPERADOR |
| Consultar el estado de cuenta | CLIENTE, OPERADOR, SERVICIO (otros módulos) |
| Crear, listar, consultar y levantar bloqueos | OPERADOR |
| `GET /health` | sin token |

Lo que no se ve en el recorrido pero conviene mirar:

- **Correlación (RNF-14):** cada respuesta devuelve `X-Request-Id`, que es el que mandó quien llamó o uno generado. `docker compose logs m2` muestra una línea JSON por solicitud con ese mismo `idCorrelacion`, y el servicio lo reenvía a M6.
- **Datos sensibles (RNF-19):** los logs no llevan tokens ni cuerpos, y la ruta se registra como plantilla (`/api/v1/clientes/:clienteId/…`) y no con los ids.
- **El contrato:** `contrato/openapi.yml` se puede abrir en cualquier visor OpenAPI. No hay una interfaz tipo Swagger dentro del servicio.

## 3. Pruebas automáticas

```bash
npm ci
npm test                                  # unitarias, de módulos, HTTP e integración (PostgreSQL real con Testcontainers)
npm run lint && npm run build
docker compose up -d --build --wait
npm run contrato:test                     # Schemathesis prueba las 20 operaciones contra el contrato
npx --yes @redocly/cli@2.62.1 lint contrato/openapi.yml
node scripts/spec-check.mjs               # estructura de las specs; lo mismo que corre CI
```

Qué prueba cada carpeta de `pruebas/`:

| Carpeta | Qué prueba |
|---|---|
| `unitarias/` | Funciones puras: validaciones, modelos, configuración, tokens, permisos |
| `modulos/` | El cliente HTTP hacia otros módulos y la lectura de lo que responde M6 (con un servidor simulado) |
| `http/` | La capa HTTP sin base: autenticación, roles, errores, correlación y logs |
| `integracion/` | Servicio, repositorio y HTTP con PostgreSQL real, incluida la concurrencia (diez altas a la vez) y M6 simulado |
| `ayudas/` | Piezas compartidas: base de prueba, servidor de módulo simulado, M6 simulado (`m6-simulado.ts`), tokens |

CI corre cuatro verificaciones en cada PR: `specs`, `contrato`, `build-test` y `contract-test`.

## 4. Mapa del repositorio

| Qué buscás | Dónde |
|---|---|
| Qué promete el módulo (rutas, códigos, errores) | `contrato/openapi.yml`. Lo que M2 consume de M1 y M6, en `contrato/dependencias/` |
| Qué se construyó y por qué | `specs/NNN-…/`: `spec.md` (qué), `plan.md` (cómo), `tasks.md` (pasos) y `guia.md` (lo hecho, tarea por tarea) |
| Decisiones y principios | `docs/adr/` y `docs/constitution.md` |
| El código | `src/` |
| La base de datos | `migraciones/` (una por spec con tablas nuevas) |
| Las pruebas | `pruebas/` y `scripts/contrato-test.mjs` |
| Cómo se levanta | `docker-compose.yml`, `Dockerfile`, `ejemplo.env` (variables `M2_*`) |
| Cómo trabaja el grupo | `AGENTS.md`, `MANUAL.md`, `.github/` (CI y plantillas de issue y PR) |

Cada funcionalidad sale de una spec y vive en una carpeta de `src/`:

| Funcionalidad | Spec | Código | Tablas |
|---|---|---|---|
| Base del servicio, salud | 003 | `src/app.ts`, `servidor.ts`, `arranque.ts`, `config.ts`, `salud.ts` | `idempotencias` |
| Perfil, estado de cuenta y bloqueos | 004 | `src/clientes/` | `clientes`, `bloqueos_cliente` |
| Direcciones frecuentes | 005 | `src/direcciones/` | `direcciones_cliente` |
| Preferencias | 006 | `src/preferencias/` | `preferencias_cliente` |
| Historial de viajes | 007 | `src/historial/` (lee de M6, no de la base) | ninguna |
| Calificaciones | 008 | `src/calificaciones/` | `calificaciones` |
| Caché del estado de cuenta | 107 | `src/cache/` (Redis: `redis.ts` el cliente, `estado-cuenta.ts` la copia) | ninguna (en Redis) |

Dentro de cada carpeta el recorrido es siempre el mismo: `operaciones.ts` recibe la solicitud HTTP, `servicio.ts` aplica las reglas, `repositorio.ts` hace el SQL y `modelo.ts` define los tipos. El historial reemplaza el repositorio por `m6.ts`, que llama a M6. `src/operaciones/index.ts` une cada ruta con su manejador por el `operationId` del contrato.

Lo que usan todas las funcionalidades:

| Pieza | Dónde |
|---|---|
| Autenticación y roles | `src/auth/tokens.ts` (verifica el JWT), `src/auth/permisos.ts` |
| Contrato como fuente de las rutas y de la validación | `src/contrato/` (carga el OpenAPI, lista las operaciones, compila la validación con Ajv). Los tipos salen de él al compilar |
| Base de datos | `src/bd/`: pool con tiempo límite, migraciones al arrancar, transacciones e idempotencia |
| Errores `application/problem+json` | `src/errores.ts`, `src/errores-fastify.ts` |
| Logs y correlación | `src/logs.ts`, `src/correlacion.ts` |
| Llamadas a otros módulos (timeout, un reintento, `503` si no contestan) | `src/modulos/cliente.ts` |

Para entender una funcionalidad, el orden recomendado es: su `spec.md` (qué pide y por qué), su `guia.md` (el recorrido de una solicitud paso a paso y qué tiene para mirar con atención) y recién después el código y sus pruebas.

## 5. Qué está simulado y qué no

- **En el modo `hs256` (el de estas secciones) no hay M1.** Los tokens los firma el servicio con la clave, el emisor y la audiencia de `ejemplo.env` (ADR 009). Con Keycloak haciendo de M1, M2 valida en modo `jwks`: sección 9 (ADR 080).
- **M6 (Viajes) tiene dos formas de probarse.** Por defecto, M2 se prueba contra un M6 simulado que cumple `contrato/dependencias/m6.yml` (lo verifica `pruebas/unitarias/m6-simulado.test.ts`). Contra el M6 real del Grupo 12, M2 se probó con la prueba distribuida de la spec 081: sección 8. Lo que difiere entre el contrato supuesto y el M6 real está en `specs/081-integracion-m6-real/guia.md`. El token con el que M2 se presenta ante M6 lo firma el servicio en cada intento (HS256, el de estas secciones), o lo pide a Keycloak y lo reutiliza mientras le queden 30 s si están las tres variables `M2_*_SERVICIO` (sección 9, «El token de servicio ante M6»). El M6 real solo acepta el de Keycloak (sección 8).
- **Redis es real**, el del compose (`redis:8.6.8-alpine`, sin persistencia). Es solo una copia del estado de cuenta: la base sigue siendo la fuente de verdad (sección 10).
- **M5 y M9** consultan el estado de cuenta con el rol `SERVICIO`. M2 no los llama, y en la demo ese rol lo hace un token propio.
- **Los datos de ejemplo:** el servicio arranca con la base vacía. No hay datos cargados de antemano.

## 6. Si algo no anda

- `permission denied` con Docker: tu usuario tiene que estar en el grupo `docker` (hay que cerrar sesión y volver a entrar). Sin eso tampoco corren las pruebas de integración.
- `node scripts/demo.mjs` dice que el servicio no responde: levántalo con `docker compose up -d --build --wait`. Si usás otro puerto, la demo lee `M2_PUERTO` como el compose.
- Node 20 no sirve: `nvm use 24`.
- Puerto 8082 ocupado: `M2_PUERTO=8090 docker compose up -d --build --wait` y `M2_PUERTO=8090 node scripts/demo.mjs`.
- Una corrida de la demo cortada a la mitad puede dejar el contenedor `m6-simulado`: `docker rm -f m6-simulado`.
- Después de una demo cortada de golpe, el panel dice que M6 no responde: `docker rm -f m6-simulado` y `docker compose start m6`.
- En Windows, después de clonar, ver la «Trampa de Windows» de `AGENTS.md` (finales de línea).

## 7. El panel (interfaz web)

Es la forma de probar todo desde el navegador (spec 071). Dos maneras de levantarlo:

```bash
docker compose --profile panel up -d --build --wait     # todo en contenedores
# o, para desarrollar el panel: M2 y el M6 simulado en compose, el panel en la máquina
docker compose up -d --build --wait && docker compose --profile panel up -d --build --wait m6 bd-puente
npm run panel
```

Se abre <http://localhost:8083>. Sin sesión solo está «Ingresar»: se entra como cliente nuevo (el panel lo crea en M2 con un `Idempotency-Key`), como un cliente recordado de este navegador o con otro rol (CLIENTE, OPERADOR, SERVICIO, CONDUCTOR). Qué hace cada vista:

| Vista | Para qué |
|---|---|
| Mi perfil | Ver y editar el perfil (solo se manda lo que cambió) y «Cargar ejemplo»: direcciones, preferencias y dos viajes en el M6 simulado |
| Direcciones frecuentes, Preferencias | Alta, edición y baja (con confirmación) de direcciones; preferencias de viaje |
| Historial de viajes, Calificar, Mis calificaciones | El historial que arma M6, calificar un viaje completado (doble clic = un solo envío) y ver lo calificado |
| Estado de cuenta | El estado y los bloqueos vigentes del cliente |
| Bloqueos de clientes (OPERADOR) | Buscar un cliente, bloquear y levantar bloqueos |
| Consultar estado de cuenta (SERVICIO) | Lo que consultan M5 y M9 |
| Detalle técnico | Cada pedido a M2: método, ruta, encabezados, cuerpo, respuesta y el `curl` equivalente |
| M6 simulado | Cambiar el modo (normal, lento, caído) y ver qué contesta M2 en cada escenario |
| Demostración | Recorrer la API de M2 caso por caso, probar la integridad de los datos y apagar y encender la base (spec 072, más abajo) |

Si M2 no responde en 10 segundos, la vista dice «M2 no responde» con «Reintentar». Las pruebas: `npm test` cubre la lógica y cada vista contra M2 real; `npm run panel:navegador` abre Chrome a 360 y a 1280 px (claro y oscuro) y comprueba tamaños, teclado, accesibilidad, estados y valores máximos.

### La vista «Demostración» (spec 072)

Está en el menú de todos los roles (Herramientas). Sirve para que quien evalúa recorra lo que hace M2 sin armar nada: cada caso y cada prueba crea sus propios datos (un cliente con UUID nuevo, sus propios tokens), así que no cambia tu sesión y se puede repetir sin limpiar la base. Tiene tres secciones y comparten un cerrojo: mientras algo corre, los demás botones quedan deshabilitados (comparten M2 y el M6 simulado).

**Casos.** Los 37 casos de la API, en ocho áreas (perfil, direcciones, preferencias, historial, calificación, estado de cuenta, seguridad y errores, resiliencia con el M6 caído). Cada uno tiene «Ejecutar» y muestra el pedido, la respuesta, lo esperado y ✔ «Correcto» o ✘ «No coincide». «Ejecutar todo» los corre uno tras otro (nunca en paralelo, porque los de resiliencia ponen el M6 simulado en «caído»), sigue aunque uno falle y termina con el resumen («Los 37 casos dieron lo esperado»). No apaga la base. Tarda unos 10 s.

**Integridad.** Qué comprueba cada una (N es el campo de arriba, de 2 a 50, por defecto 10):

| Prueba | Qué hace | Qué se espera |
|---|---|---|
| Altas simultáneas con la misma clave | N altas del mismo cliente a la vez, con la misma `Idempotency-Key` y el mismo cuerpo | N respuestas `201` con el mismo cuerpo y 1 fila en `clientes` (RNF-08.2) |
| Altas simultáneas con claves distintas | N altas del mismo cliente a la vez, cada una con su clave | un `201`, N−1 `409` y 1 fila: lo garantiza la restricción única de la base (RNF-08.3) |
| Calificaciones simultáneas del mismo viaje | N calificaciones del mismo viaje completado, cada una con su clave | un `201`, N−1 `409` y 1 fila en `calificaciones` (RNF-08.4) |
| Restricción del puntaje | Intenta guardar puntaje 9 directo en la base, en una transacción que siempre se deshace | PostgreSQL la rechaza con `calificaciones_puntaje_valido` (`23514`) y las filas no cambian (RNF-05.5) |

Las simultáneas salen del servidor del panel y no del navegador, que pone en fila los pedidos y no serían simultáneas. Cada una muestra la tabla de respuestas por código (llegaron y se esperaban), las filas que quedaron en la base de M2 y un folio de corrida para buscar los pedidos con `docker compose logs m2`.

**Base de datos.** «Apagar la base» (pide confirmación, porque deja a M2 sin base para cualquiera que lo use) ejecuta `docker compose stop bd` y la vista consulta la salud de M2 cada 2 s: se espera `503`. «Encender la base» ejecuta `docker compose start bd` y espera hasta 60 s a que la salud vuelva a `200`, o dice que no volvió. Con la base apagada, los casos que la usan dan ✘ con el `503` de M2; volver a apagar o a encender no es un error.

**Cómo activar apagar y encender.** Solo andan con el panel en la máquina, porque el contenedor del panel no tiene Docker (a propósito: darle el socket de Docker sería darle control de toda la máquina):

1. Levantá M2, el M6 simulado y el puente a la base: `docker compose up -d --build --wait && docker compose --profile panel up -d --build --wait m6 bd-puente`.
2. Si levantaste todo el perfil, parar el panel del contenedor: `docker compose stop panel`.
3. Corré el panel en la máquina: `npm run panel`, y abrí <http://localhost:8083/#/demostracion>.
4. Tu usuario tiene que estar en el grupo `docker` (sin `sudo`).

Si falta algo, los dos botones quedan deshabilitados con el motivo («el panel corre en un contenedor», «Docker no está instalado», «el usuario no puede usar Docker sin sudo») y cómo activarlos; el resto de la vista sigue funcionando. Las consultas de filas y la prueba de la restricción no necesitan Docker.

**El puente a la base.** El panel cuenta filas y prueba la restricción conectándose a la base de M2 con una lista fija de acciones (nunca SQL libre), con el mismo usuario que usa M2. Con el panel en la máquina llega por el servicio `bd-puente` del perfil `panel`, que publica la base solo en `127.0.0.1:5433` (cambiable con `PANEL_PUERTO_BD`); sin ese perfil no se publica ningún puerto nuevo, y el servicio `bd` no cambia. Dentro de compose, el contenedor del panel llega por la red a `bd:5432`.

Variables del panel para esta vista (valores por defecto en `ejemplo.env`): `PANEL_URL_BD` (la base de M2; vacía, las acciones de base quedan deshabilitadas), `PANEL_PUERTO_BD`, `PANEL_DOCKER` (`si`, o `no` en el contenedor) y `PANEL_SERVICIO_BD` (el servicio a apagar y encender, `bd`). Como el resto de las acciones del panel, rechazan pedidos con `Host` u `Origin` ajenos (RNF-12.10).

Las pruebas de esta vista: `npm test` las recorre contra M2 real y la base de Testcontainers, con un Docker de mentira para apagar y encender (la base de M2 detrás de un proxy TCP que se corta y se reabre); `npm run panel:navegador` abre Chrome y comprueba la vista a 360 y 1280 px, la confirmación, el doble clic, «Ejecutar todo» hasta el resumen y la salud en vivo. Apagar y encender la base de verdad no se prueba en CI: se comprobó a mano con el panel en la máquina (evidencia en la guía de la spec).

Simulado en el panel: la sesión (pendiente de M1, el panel firma tokens de desarrollo en su servidor y la clave nunca llega al navegador) y los viajes (M6 simulado en contenedor propio). Cuando existan M1 y M6 se cambian en `panel/cliente/src/fuentes/`.

## 8. M2 contra el M6 real del Grupo 12

Spec 081. Levanta el M6 que construyó el Grupo 12 (con su propia base) junto a M2 y comprueba historial, calificación y qué pasa cuando M6 se cae. Desde la spec 125, M6 acepta solo tokens RS256 de Keycloak: el perfil `m6-real` levanta también Keycloak y su base, y M2 pide su token de servicio a Keycloak como `grupo-17` (sección 9, «El token de servicio ante M6»). Hace falta lo mismo que antes (Node 24, Docker con compose v2 sin `sudo`) y acceso a internet la primera vez: compose construye M6 desde su repositorio, `github.com/FRRe-DS/2026-12-TPI`.

**Qué versión de M6 se usa.** El commit `0e89944811569e6d80bdcf0bef36909ce65d0288` de la rama `m6/base-de-datos` (26 de noviembre de 2026, el merge de su PR #30: contrato 2.0.0, el primero que exige RS256). Compose lo toma de `docker-compose.yml`, donde es el valor por defecto de `M6_REAL_COMMIT`; acá se repite solo como texto. Para probar otro sin editar nada:

```bash
env M6_REAL_COMMIT=<hash completo> M2_URL_M6=http://m6-real:3006 $(grep -E '^M2_(URL_TOKENS|CLIENTE|SECRETO)_SERVICIO=' ejemplo-keycloak.env) \
  docker compose --profile m6-real up -d --build --wait
```

Para cambiar el commit fijo: editá ese valor en `docker-compose.yml` y el hash de esta sección, corré la prueba (más abajo), y anotá en la guía de la spec qué diferencias nuevas aparecen.

### Levantarlo

```bash
env M2_URL_M6=http://m6-real:3006 $(grep -E '^M2_(URL_TOKENS|CLIENTE|SECRETO)_SERVICIO=' ejemplo-keycloak.env) \
  docker compose --profile m6-real up -d --build --wait
```

`env` le pasa a ese único comando dónde está M6 y las tres variables del token de servicio, tomadas de `ejemplo-keycloak.env` (el secreto es el de desarrollo de `grupo-17`), sin dejarlas en la terminal: si quedaran, el `docker compose up` de las otras secciones apuntaría M2 a un M6 y un Keycloak que no están levantados. Sin esas tres, M2 firma el HS256 de siempre, M6 lo rechaza con `401` y el historial da `500`. Los `docker compose exec`, `stop` y `start` de más abajo no las necesitan. M2 sigue en modo `hs256` para los tokens que recibe, así que los de `dist/herramientas/token.js` sirven igual.

Crea siete servicios sanos: `m2`, `bd`, `redis`, `m6-real`, `m6-real-bd`, `keycloak` y `keycloak-bd`. M6 valida el token con el emisor `http://localhost:${KEYCLOAK_PUERTO:-8080}/realms/ds-2026-realm` y baja las claves por `keycloak:8080` (`AUTH_ISSUER` y `AUTH_JWKS_URI` en `docker-compose.yml`). Si ya tenés otro Keycloak en el 8080, usá otro puerto: `KEYCLOAK_PUERTO=18090` delante de `docker compose` cambia el publicado y el emisor a la vez. Lo único que le dice a M2 dónde está M6 es `M2_URL_M6`; sin el perfil `m6-real` no se crea nada de M6, y `m2` no depende de `m6-real`: arranca aunque M6 no esté. La URL no lleva `/api/v1` porque M6 sirve en `/trips`.

| Qué | Dónde |
|---|---|
| M2 | <http://localhost:8082> (o `M2_PUERTO`) |
| M6 real | <http://127.0.0.1:3016> (o `M6_REAL_PUERTO`), solo desde tu máquina: trae atajos de demo |
| Base de M6 | sin puerto publicado |
| Keycloak | <http://localhost:8080> (o `KEYCLOAK_PUERTO`), el emisor contra el que M6 valida |
| Credenciales de la base de M6 | `M6_REAL_BD_USUARIO`, `M6_REAL_BD_CLAVE`, `M6_REAL_BD_NOMBRE` (valores de desarrollo en `ejemplo.env`) |

Se corta con `docker compose --profile m6-real down`. Con `-v` también borra los datos: los de M6, los de Keycloak y la base de trabajo de M2.

### Recorrerlo a mano

M6 acepta tokens de atajo (`SYSTEM`, `DRIVER:<id>`, `CLIENT:<id>`) mientras corra con `ENABLE_DEMO_AUTH`, que es el caso de este perfil. Con ellos se arma un viaje completado para un cliente de M2 y se ve en su historial:

```bash
uuid() { node -e 'console.log(crypto.randomUUID())'; }
CLIENTE=$(uuid); CONDUCTOR=$(uuid)
TOKEN=$(docker compose exec -T m2 node dist/herramientas/token.js --sub $CLIENTE --roles CLIENTE)

# 1. El perfil en M2 (201).
curl -s -o /dev/null -w '%{http_code}\n' -X POST -H "Authorization: Bearer $TOKEN" -H "Idempotency-Key: $(uuid)" -H 'Content-Type: application/json' \
  -d '{"nombre":"Ana","apellido":"Gomez","telefono":"+5493624987654","fechaNacimiento":"1990-05-17"}' http://localhost:8082/api/v1/clientes

# 2. Un viaje en M6, llevado hasta COMPLETED (200 en cada paso).
VIAJE=$(curl -s -X POST -H 'Authorization: Bearer SYSTEM' -H 'Content-Type: application/json' \
  -d "{\"requestId\":\"$(uuid)\",\"clientId\":\"$CLIENTE\",\"driverId\":\"$CONDUCTOR\",\"vehicleId\":\"$(uuid)\",\"vehicleType\":\"AUTO\",\"originLatitude\":-27.45,\"originLongitude\":-58.98,\"destinationLatitude\":-27.47,\"destinationLongitude\":-58.83}" \
  http://127.0.0.1:3016/trips | node -pe 'JSON.parse(require("fs").readFileSync(0)).id')
curl -s -o /dev/null -w 'arrived %{http_code}\n' -X POST -H "Authorization: Bearer DRIVER:$CONDUCTOR" http://127.0.0.1:3016/trips/$VIAJE/arrived
curl -s -o /dev/null -w 'start %{http_code}\n' -X POST -H "Authorization: Bearer DRIVER:$CONDUCTOR" -H 'Content-Type: application/json' -d "{\"verificationToken\":\"qr-$(uuid)\"}" http://127.0.0.1:3016/trips/$VIAJE/start
curl -s -o /dev/null -w 'complete %{http_code}\n' -X POST -H "Authorization: Bearer DRIVER:$CONDUCTOR" -H 'Content-Type: application/json' -d '{"distanceKm":6.4}' http://127.0.0.1:3016/trips/$VIAJE/complete

# 3. El historial en M2: un viaje COMPLETED con "calificado":false.
curl -s -H "Authorization: Bearer $TOKEN" http://localhost:8082/api/v1/clientes/$CLIENTE/viajes

# 4. Calificarlo (201). El conductorId sale de M6.
curl -s -w ' [%{http_code}]\n' -X POST -H "Authorization: Bearer $TOKEN" -H "Idempotency-Key: $(uuid)" -H 'Content-Type: application/json' \
  -d "{\"viajeId\":\"$VIAJE\",\"puntaje\":5}" http://localhost:8082/api/v1/clientes/$CLIENTE/calificaciones

# 5. M6 caído: el historial da 503 con Retry-After.
docker compose --profile m6-real stop m6-real
curl -s -D - -o /dev/null -H "Authorization: Bearer $TOKEN" http://localhost:8082/api/v1/clientes/$CLIENTE/viajes | grep -iE '^HTTP|retry-after'
docker compose --profile m6-real start m6-real
```

Salida esperada: `201`; `arrived 200`, `start 200`, `complete 200`; el historial con `"estado":"COMPLETED"` y `"calificado":false`; la calificación con `[201]`; y `HTTP/1.1 503 Service Unavailable` con `retry-after: 5`. Después del último `start` (el de `docker compose`), M6 tarda unos segundos en volver a estar sano.

### Correr la prueba

```bash
npm ci
npm run integracion:m6
```

Levanta todo por su cuenta en un proyecto de compose aparte (`m2-distribuida`, con M2 en el puerto 18082, M6 en el 13006 y Keycloak en el 18081, para no pisar lo que tengas levantado; las variables del token de servicio las toma de `ejemplo-keycloak.env`, no hace falta exportarlas), corre los escenarios y lo baja con `down -v`. No forma parte de `npm test`. La primera vez construye M6 (unos minutos); con la imagen en caché tarda unos 30 s. Salida esperada: `Test Files  8 passed (8)` y `Tests  38 passed (38)`. Lo que prueba, por archivo (`pruebas/distribuida/`):

| Archivo | Qué comprueba | Requisito |
|---|---|---|
| `salud.test.ts` | M2 y M6 contestan `/health`; M2 guarda y devuelve un perfil | RNF-07.7 |
| `viajes.test.ts` | La preparación de viajes en M6 con sus atajos de demo | RNF-07.11 |
| `token-servicio.test.ts` | El token de servicio que M2 pide a Keycloak (RS256, `grupo-17`, `clientes-be`) y que M6 no lo rechaza en `GET /trips` ni en `GET /trips/{tripId}`; el HS256 de antes y la falta de token dan `401` | RNF-07.15 |
| `historial.test.ts` | Los viajes del cliente y solo esos, `calificado`, la paginación de M2 traducida a la de M6, página vacía | RNF-07.8 |
| `calificacion.test.ts` | Calificar (201), conductor tomado de M6, duplicado (409) | RNF-07.9 |
| `rechazos.test.ts` | Viaje inexistente o ajeno (404), cancelado o en curso (422) | RNF-07.10 |
| `correlacion.test.ts` | Le pide directo a M6 un `200` y un `404` con `X-Correlation-Id`: lo devuelve igual en el encabezado y, en el error, en `correlationId` | RNF-07.14 |
| `resiliencia.test.ts` | M6 detenido y congelado: 503 con `Retry-After`, lo propio de M2 en 200, y recuperación sin reiniciar M2 | RNF-13.8 |

Con `M2_DEJAR_LEVANTADO=1 npm run integracion:m6` el entorno queda levantado al terminar, para mirar los logs (`docker compose -p m2-distribuida --profile m6-real logs`) o repetir un archivo (`M2_DEJAR_LEVANTADO=1 npx vitest run --project distribuida pruebas/distribuida/historial.test.ts`; sin la variable, el entorno se baja al terminar); se baja con `docker compose -p m2-distribuida --profile m6-real down -v`. Si algo falla al arrancar (Docker apagado, el build roto), la corrida termina en rojo con un mensaje que dice qué falló.

En CI corre aparte de los PR: `.github/workflows/integracion-m6.yml`, en cada push a `main` y a mano desde Actions.

## 9. M2 con Keycloak real (tokens RS256)

Spec 080. M2 puede validar los tokens con las claves públicas de Keycloak (modo `jwks`) en lugar de la clave compartida de desarrollo (modo `hs256`, el de las secciones anteriores). Sirve para ver la autenticación como será en TP2: firma asimétrica, audiencia `m2-clientes`, rol y scope. Hace falta lo mismo que antes (Node 24, Docker con compose v2 sin `sudo`) y acceso a internet la primera vez, para bajar la imagen de Keycloak (unos 470 MB).

### Levantarlo

```bash
docker compose --env-file ejemplo-keycloak.env up -d --build --wait
```

Crea seis servicios sanos: `m2`, `bd`, `redis`, `keycloak`, `keycloak-bd` (la base de Keycloak, aparte de la de M2) y `m6`, el M6 simulado. `ejemplo-keycloak.env` activa el perfil `keycloak`, deja a M2 en modo `jwks` y le da las variables para pedir a Keycloak su token de servicio ante M6 (spec 125, ver [más abajo](#el-token-de-servicio-ante-m6)); el primer arranque tarda un par de minutos porque Keycloak crea sus tablas e importa el realm `ds-2026-realm` (`keycloak/`).

| Qué | Dónde |
|---|---|
| M2 | <http://localhost:8082> (o `M2_PUERTO`) |
| Keycloak | <http://localhost:8080> (o `KEYCLOAK_PUERTO`), solo desde tu máquina |
| Realm | `ds-2026-realm`; token en `http://localhost:8080/realms/ds-2026-realm/protocol/openid-connect/token` |

Se corta con `docker compose --env-file ejemplo-keycloak.env down`. Para aplicar un cambio de `keycloak/` hace falta `down -v`: el realm se importa una sola vez, al crear la base de Keycloak, y con la base ya creada se ignora el archivo. `down -v` también borra los datos de M2.

### Un token de persona

El realm trae seis usuarios de desarrollo: `cliente1` a `cliente4` (rol `CLIENTE`), `operador1` (`OPERADOR`) y `conductor1` (`CONDUCTOR`). Su contraseña es `<usuario>-contrasena-de-desarrollo`, y sus `id` son fijos (el de `cliente1` es `c1e00000-0000-4000-8000-000000000001`; el de `clienteN` termina en `N`). Se piden al cliente `m2-desarrollo`, que es solo para pruebas:

```bash
KC=http://localhost:8080/realms/ds-2026-realm/protocol/openid-connect/token
campo() { node -pe 'JSON.parse(require("fs").readFileSync(0)).access_token'; }
TOKEN=$(curl -s $KC -d grant_type=password -d client_id=m2-desarrollo -d username=cliente1 \
  -d password=cliente1-contrasena-de-desarrollo -d 'scope=clientes:read clientes:write' | campo)
```

El token dura 300 s (5 minutos); pasado ese tiempo, M2 contesta `401` y se pide otro. En Keycloak los scopes son opcionales: se piden en `scope` los que se necesitan (`clientes:read`, `clientes:write` y, para el estado de cuenta, `clientes.estado:read`). M2 exige en cada operación el que declara el contrato, en el mismo renglón que el rol (ADR 079): un token sin ese scope recibe `403`.

### Un token de servicio

Los módulos que consultan el estado de cuenta (M5 y M9, y también los que la cátedra cargó con rol `SERVICIO`) entran con `client_credentials`. Los secretos están en el realm de desarrollo; acá se leen del archivo para no repetirlos. Son los del realm de la cátedra, que ya son públicos, y solo sirven para este Keycloak de desarrollo (ADR 080). Por ejemplo, con `grupo-04`, que tiene el rol `SERVICIO` y el scope `clientes.estado:read`:

```bash
SECRETO=$(node -pe 'JSON.parse(require("fs").readFileSync("keycloak/ds-2026-realm-realm.json","utf8")).clients.find(c=>c.clientId==="grupo-04").secret')
TS=$(curl -s $KC -d grant_type=client_credentials -d client_id=grupo-04 -d client_secret=$SECRETO | campo)
```

### Probar una operación

```bash
uuid() { node -e 'console.log(crypto.randomUUID())'; }
CLIENTE=c1e00000-0000-4000-8000-000000000001

# 1. cliente1 crea su perfil (201): el clienteId es el sub del token.
curl -s -w ' [%{http_code}]\n' -X POST -H "Authorization: Bearer $TOKEN" -H "Idempotency-Key: $(uuid)" -H 'Content-Type: application/json' \
  -d '{"nombre":"Ana","apellido":"Gomez","telefono":"+5493624987654","fechaNacimiento":"1990-05-17"}' http://localhost:8082/api/v1/clientes

# 2. Lo lee (200) y no puede leer el de cliente2 (403).
curl -s -w ' [%{http_code}]\n' -H "Authorization: Bearer $TOKEN" http://localhost:8082/api/v1/clientes/$CLIENTE
curl -s -o /dev/null -w '[%{http_code}]\n' -H "Authorization: Bearer $TOKEN" http://localhost:8082/api/v1/clientes/c1e00000-0000-4000-8000-000000000002

# 3. El servicio lee el estado de cuenta (200) y no el perfil (403).
curl -s -w ' [%{http_code}]\n' -H "Authorization: Bearer $TS" http://localhost:8082/api/v1/clientes/$CLIENTE/estado-cuenta
curl -s -o /dev/null -w '[%{http_code}]\n' -H "Authorization: Bearer $TS" http://localhost:8082/api/v1/clientes/$CLIENTE

# 4. Sin token (401).
curl -s -o /dev/null -w '[%{http_code}]\n' http://localhost:8082/api/v1/clientes/$CLIENTE
```

Salida esperada: `[201]`, `[200]`, `[403]`, `{"clienteId":"c1e0…0001","estado":"ACTIVO","bloqueosVigentes":[]} [200]`, `[403]` y `[401]`.

### El token de servicio ante M6

Spec 125. Con `ejemplo-keycloak.env`, M2 ya no firma su token para M6: se lo pide a Keycloak con `client_credentials` y el cliente `grupo-17`, que tiene el rol `clientes-be`, y el M6 simulado lo valida con las claves de ese mismo Keycloak, como lo hace el M6 del Grupo 12 desde su commit `0e89944` (sección 8). Son tres variables de M2, las tres o ninguna:

| Variable | En `ejemplo-keycloak.env` |
|---|---|
| `M2_URL_TOKENS_SERVICIO` | `http://keycloak:8080/realms/ds-2026-realm/protocol/openid-connect/token` (por la red de compose) |
| `M2_CLIENTE_SERVICIO` | `grupo-17` |
| `M2_SECRETO_SERVICIO` | el de desarrollo de `grupo-17`, el mismo del realm de `keycloak/` |

Y dos del M6 simulado: `M6_EMISOR_KEYCLOAK` (el emisor que ve la máquina, `http://localhost:8080/realms/ds-2026-realm`) y `M6_URL_JWKS_KEYCLOAK` (las claves, por `keycloak:8080`). Sin estas cinco, como en el entorno por defecto y el perfil `panel`, M2 firma el HS256 de siempre y el simulado solo acepta ese.

Para comprobar que M6 acepta el token, con el entorno levantado y el `$TOKEN` de `cliente1` de arriba (después del paso 1 de [Probar una operación](#probar-una-operación), que crea su perfil):

```bash
# 0. Viajes de ejemplo para cliente1 en el M6 simulado (uno completado y uno en curso), por su canal de control.
curl -s -X POST http://127.0.0.1:3007/control/clientes/$CLIENTE/ejemplo > /dev/null

# 1. El historial de cliente1, dos veces (200 y 200), con esos viajes.
for i in 1 2; do curl -s -o /dev/null -w '[%{http_code}]\n' -H "Authorization: Bearer $TOKEN" http://localhost:8082/api/v1/clientes/$CLIENTE/viajes; done

# 2. El log de M2: el modo al arrancar, un solo pedido de token y dos llamadas a M6 con 200.
docker compose --env-file ejemplo-keycloak.env logs m2 --no-log-prefix | grep -E 'tokenServicioM6|llamada a (Keycloak|M6)'
```

Salida esperada del paso 2: una línea con `"tokenServicioM6":"keycloak"`, una `llamada a Keycloak` con `"estado":200` y dos `llamada a M6` con `"estado":200`. La segunda consulta reutiliza el token guardado, así que no deja otra línea de Keycloak. Si M6 lo rechazara, la `llamada a M6` diría `"estado":401` y el historial daría `500`. Ni el token ni el secreto aparecen nunca en el log.

Para verlo con el front: `docker compose -f docker-compose.yml -f docker-compose.front.yml --env-file ejemplo-front-keycloak.env up -d --build --wait`, que trae las mismas variables, y el historial de `cliente1` en <http://localhost:8083>.

### Clientes precargados para otros grupos

Issue #131. Para que otro módulo (por ejemplo, Reservas) pruebe el estado de cuenta sin armar nada a mano, con el entorno levantado:

```bash
node scripts/precargar-clientes.mjs
```

Crea por la API el perfil de `cliente2`, `cliente3` y `cliente4`, bloquea a `cliente4` con `operador1` y muestra el estado de cuenta de cada uno con la cuenta de servicio `grupo-09`:

| Usuario | `clienteId` | Estado |
|---|---|---|
| `cliente2` | `c1e00000-0000-4000-8000-000000000002` | `ACTIVO` |
| `cliente3` | `c1e00000-0000-4000-8000-000000000003` | `ACTIVO` |
| `cliente4` | `c1e00000-0000-4000-8000-000000000004` | `BLOQUEADO` |

Se puede correr las veces que haga falta: un perfil que ya existe o un bloqueo ya vigente se dejan como están. `cliente1` queda sin perfil para el recorrido de arriba. Si `cliente3` o `cliente4` no consiguen token, el Keycloak se creó antes de #131 y no los tiene: el realm se importa una sola vez, así que hace falta `down -v` (que también borra los datos de M2) y volver a levantar. Si ya se corrió en el entorno del front, `cliente2` entra con su perfil hecho.

### Con el Keycloak compartido del consorcio

Issue #173 (ADR 080, actualización del 2026-11-30). Para integrar con otros módulos, todos usan un mismo Keycloak: el realm de [lucasbarbagallo/2026-TPI-M1](https://github.com/lucasbarbagallo/2026-TPI-M1) en la imagen `ghcr.io/lucasbarbagallo/2026-tpi-m1/keycloak:latest` (Keycloak 23.0.6). Ese realm ya trae lo de M2: roles, scopes, `m2-front`, `m2-desarrollo` y los mismos usuarios de ejemplo que el de `keycloak/`. El compose de este repositorio sigue usando su propio Keycloak; el compartido se usa cuando hay que hablar con otros módulos.

**La instancia tiene que fijar su dirección pública.** La imagen no define `KC_HOSTNAME`, así que el emisor (`iss`) de cada token es la dirección con la que se llamó a Keycloak. Si un módulo lo llama por la red interna y otro por la dirección pública, sus tokens traen emisores distintos y M2 rechaza los que no coinciden con `M2_EMISOR_TOKENS` (`401`, «El emisor del token no es el esperado»). Quien levanta la instancia la corre con `KC_HOSTNAME` y `KC_HOSTNAME_PORT` (`<host>` y `<puerto>` son su dirección pública):

```bash
docker run -d -p <puerto>:8080 -e KEYCLOAK_ADMIN=admin -e KEYCLOAK_ADMIN_PASSWORD=<clave> \
  -e KC_HOSTNAME=<host> -e KC_HOSTNAME_PORT=<puerto> ghcr.io/lucasbarbagallo/2026-tpi-m1/keycloak:latest
```

Así, el `iss` es siempre `http://<host>:<puerto>/realms/ds-2026-realm`, aunque se pida el token por otra dirección, y las claves (JWKS) se pueden bajar igual por la red interna. `-p <puerto>:8080` publica la instancia en el mismo puerto que anuncia `KC_HOSTNAME_PORT`; adentro del contenedor, Keycloak sigue escuchando en el 8080.

**HTTP solo en una red de prueba.** Ese comando sirve para la máquina propia o una red cerrada del consorcio. Por HTTP, las contraseñas y los tokens viajan sin cifrar, así que una instancia publicada en internet va detrás de un proxy que termina HTTPS, y Keycloak se configura para que el emisor sea `https://<host>/realms/ds-2026-realm`. Las opciones dependen de la versión (la imagen trae la 23.0.6): ver las guías «Configuring the hostname» y «Using a reverse proxy» de Keycloak 23. En M2 y en el panel no cambia nada más que `<KC>`, que pasa a empezar con `https://`.

Para apuntar M2 a esa instancia no hace falta cambiar código, solo el entorno. `<KC>` es la dirección pública del realm (`http://<host>:<puerto>/realms/ds-2026-realm`) y `<KC interno>`, la misma dirección vista desde el contenedor; si M2 llega por la dirección pública, son iguales:

| Variable | Valor |
|---|---|
| `M2_MODO_TOKENS` | `jwks` |
| `M2_EMISOR_TOKENS` | `<KC>`, exactamente el `iss` de los tokens |
| `M2_URL_JWKS` | `<KC interno>/protocol/openid-connect/certs` |
| `M2_URL_TOKENS_SERVICIO` | `<KC interno>/protocol/openid-connect/token` |
| `M2_CLIENTE_SERVICIO` | `grupo-17` |
| `M2_SECRETO_SERVICIO` | el secreto de `grupo-17` en esa instancia, desde el entorno. Hoy es el mismo de prueba que en `keycloak/`; si quien la levanta lo cambia, no se copia al repositorio |

Y el panel con inicio de sesión real ([Frontend con Keycloak](#frontend-con-keycloak-spec-083)):

| Variable | Valor |
|---|---|
| `PANEL_OIDC_EMISOR` | `<KC>` |
| `PANEL_OIDC_URL_INTERNA` | `<KC interno>` |
| `PANEL_OIDC_CLIENTE` | `m2-front` |

`m2-front` acepta volver solo a `http://localhost:8083/*` y `http://127.0.0.1:8083/*`. Si el panel corre en otra dirección, hay que sumarla a `redirectUris` y `webOrigins` de `m2-front` con una PR al realm compartido, y al de `keycloak/` si también se usa ahí.

Un cambio en lo que M2 necesita del realm (un rol, un scope, un cliente) va a los dos lados: una PR al realm compartido y el cambio en `keycloak/`.

### Lo que conviene saber

- **El panel solo funciona en modo `hs256`.** El panel firma sus propios tokens con la clave de desarrollo, y en modo `jwks` M2 los rechaza con `401`. El inicio de sesión del panel contra Keycloak es la spec del #83.
- **`m2-front` no sirve para pedir tokens con usuario y contraseña.** Es el cliente público que usará esa spec: solo admite el flujo de código de autorización con PKCE `S256`, y con `grant_type=password` Keycloak contesta `unauthorized_client`. Para probar a mano se usa `m2-desarrollo`.
- **El emisor tiene que coincidir.** M2 compara el `iss` del token con `M2_EMISOR_TOKENS`, que en `ejemplo-keycloak.env` es el `KC_HOSTNAME` de Keycloak (`http://localhost:8080/...`) más el realm. Si es distinto (por ejemplo, `127.0.0.1` en lugar de `localhost`, o un `KEYCLOAK_PUERTO` que no coincide), todo token da `401` con «El emisor del token no es el esperado». Por eso hay que pedir el token por el mismo nombre que figura ahí.
- **Con Keycloak detenido**, M2 atiende con las claves que ya guardó y contesta `503` con `Retry-After` si nunca llegó a bajar una (RNF-13.10 a RNF-13.13). Lo mismo con el token de servicio: mientras tenga uno guardado con 30 s o más de vida, el historial y calificar siguen andando; si no, dan `503` con «Keycloak no está disponible» (spec 125).

### Correr la prueba

```bash
npm ci
npm run keycloak:test
```

Levanta todo por su cuenta en un proyecto de compose aparte (`m2-keycloak`, con M2 en el puerto 18083, Keycloak en el 18080 y el canal de control del M6 simulado en el 13007, para no pisar lo que tengas levantado), corre los escenarios y lo baja con `down -v`. No forma parte de `npm test`. Salida esperada: `Test Files  4 passed (4)` y `Tests  28 passed (28)`, en unos 90 s con las imágenes ya bajadas; la primera vez tarda más. Lo que prueba, por archivo (`pruebas/keycloak/`):

| Archivo | Qué comprueba | Requisito |
|---|---|---|
| `operaciones.test.ts` | Un CLIENTE crea y lee su perfil y no el de otro (403); un OPERADOR registra un bloqueo; la cuenta de servicio de M5 lee el estado de cuenta y no el perfil; el scope de cada operación (sin scopes, solo `clientes:read`, solo `clientes:write`, estado de cuenta con y sin `clientes.estado:read`: 403 o 200); token alterado, HS256 o ID token (401) | RNF-07.13, RNF-12.13 |
| `pkce.test.ts` | El flujo de código con `S256` de `m2-front`, y los rechazos (sin `code_challenge`, `plain`, retorno ajeno, canje sin `code_verifier`, usuario y contraseña, `client_credentials`) | RNF-12.20 |
| `token-servicio.test.ts` | El token de servicio ante M6 (spec 125): el historial (dos veces) y la calificación de `cliente2`, con viajes cargados en el M6 simulado, dan 200 y 201 con el token de `grupo-17`; un solo pedido a Keycloak para las dos consultas; la línea de arranque dice `keycloak`; con Keycloak detenido y sin token guardado, 503 con `Retry-After`, y 200 cuando vuelve | RNF-07, RNF-12, RNF-14.14, RNF-14.15 |
| `caido.test.ts` | Keycloak detenido: con la clave ya guardada M2 atiende (200); reiniciado, arranca y da 503 con `Retry-After`; y al volver Keycloak da 200 sin reiniciar M2 | RNF-13.9 a RNF-13.13 |

Con `M2_DEJAR_LEVANTADO=1 npm run keycloak:test` el entorno queda levantado al terminar, para mirar los logs (`docker compose -p m2-keycloak --env-file ejemplo-keycloak.env logs`); se baja con `docker compose -p m2-keycloak --env-file ejemplo-keycloak.env down -v`. En CI corre en cada PR: el job `keycloak` de `.github/workflows/ci.yml`.

## 10. La caché del estado de cuenta (Redis, spec 107)

M5 y M9 consultan `obtenerEstadoCuenta` en cada operación. Para no recalcular cada vez los bloqueos en la base, M2 guarda la respuesta en Redis (RNF-11). La base sigue siendo la única fuente de verdad: Redis solo tiene copias que se pueden tirar.

**Qué se guarda.** Dos claves por cliente, que lo identifican solo por su `clienteId` (ni nombre, ni motivo, ni token):

- `m2:estado-cuenta:v:<clienteId>`: la versión del cliente, un entero. Sube cada vez que se registra o se levanta un bloqueo. No vence.
- `m2:estado-cuenta:c:<clienteId>:<versión>`: la respuesta `EstadoCuenta` tal cual, en JSON, con vencimiento.

**Cuánto dura.** Lo menor entre `M2_CACHE_TTL_S` (60 s) y lo que falta para el primer `hasta` de los bloqueos vigentes: una copia nunca dice BLOQUEADO por un bloqueo que ya venció.

**Cuándo se descarta.** Cuando la base confirma un alta (`201`) o un levantamiento (`200`) de bloqueo, antes de responder: sube la versión y la copia anterior queda sin uso. Si la base rechaza el cambio (`404`, `409`, `422`), la copia queda como estaba. Si Redis no contesta al descartar, el operador recibe la misma respuesta y M2 no sirve copias de ese cliente hasta poder descartarlas.

**Si Redis falla.** Cada operación espera como máximo `M2_TIEMPO_REDIS_MS` (200 ms); sin conexión, falla en el acto. La consulta sale de la base con la misma respuesta, `/health` no mira a Redis y el log deja un aviso con la operación y un código, sin datos del cliente. Cuando Redis vuelve, M2 se reconecta solo.

**Comprobarlo.** La sección 9 de la demo lo recorre entero. A mano, con el servicio levantado, `$TOKEN` (sección 2) y un `$CLIENTE` con perfil:

```bash
# 1. Una consulta deja la copia, con la versión 0 y su vencimiento.
curl -s -H "Authorization: Bearer $TOKEN" http://localhost:8082/api/v1/clientes/$CLIENTE/estado-cuenta
docker compose exec redis redis-cli --scan --pattern "m2:estado-cuenta:*$CLIENTE*"
docker compose exec redis redis-cli PTTL "m2:estado-cuenta:c:$CLIENTE:0"     # milisegundos que le quedan

# 2. Después de un bloqueo (OPERADOR), la versión es 1 y la consulta siguiente sale de la base.
docker compose exec redis redis-cli GET "m2:estado-cuenta:v:$CLIENTE"

# 3. Sin Redis, todo sigue respondiendo igual.
docker compose stop redis
curl -s -H "Authorization: Bearer $TOKEN" http://localhost:8082/api/v1/clientes/$CLIENTE/estado-cuenta   # 200, el mismo estado
docker compose logs m2 | grep "Redis no responde"                             # el aviso, sin datos del cliente
docker compose start redis
```

Las pruebas: `pruebas/unitarias/redis-cliente.test.ts` y `cache-estado-cuenta.test.ts` (reglas, con Redis falsos), `pruebas/http/estado-cuenta-cache.test.ts` (permisos antes de la copia), y en `pruebas/integracion/`, `estado-cuenta-invalidacion.test.ts`, `estado-cuenta-redis-caido.test.ts` y `estado-cuenta-cache.test.ts` (este último con Redis y PostgreSQL reales en contenedor). El detalle, tarea por tarea, en `specs/107-redis-estado-cuenta/guia.md`.

## 11. Eventos de bloqueo en RabbitMQ (spec 176)

Cada vez que un operador registra o levanta un bloqueo, M2 publica un evento en el exchange `m2.events` de RabbitMQ (RNF-10). Qué trae cada evento y cómo suscribirse está en el [catálogo de eventos](catalogo-eventos.md).

**Cómo sale.** El evento se guarda en la tabla `eventos_salientes` en la misma transacción que el bloqueo, y un despachador dentro de M2 lo publica unos instantes después. Si RabbitMQ no está, el bloqueo responde igual (`201` o `200`) y el evento espera en la base hasta que el broker vuelva. `/health` no mira a RabbitMQ.

**Verlo.** `docker compose up -d --build --wait` levanta también el servicio `rabbitmq`, con su consola en <http://localhost:15672> (usuario `m2`, contraseña `m2-contrasena-de-desarrollo`, de desarrollo).

1. En la consola, **Queues and Streams** → agregar la cola `prueba-bloqueos` (tipo `Classic`, durable, como viene por defecto: RabbitMQ 4 no acepta colas no durables compartidas).
2. Crear un cliente con perfil y bloquearlo con un token de OPERADOR:

   ```bash
   uuid() { node -e 'console.log(crypto.randomUUID())'; }
   CLIENTE=$(uuid)
   TOKEN=$(docker compose exec -T m2 node dist/herramientas/token.js --sub $CLIENTE --roles CLIENTE)
   OPERADOR=$(docker compose exec -T m2 node dist/herramientas/token.js --sub 0be00000-0000-4000-8000-000000000001 --roles OPERADOR)
   curl -s -X POST -H "Authorization: Bearer $TOKEN" -H "Idempotency-Key: $(uuid)" -H 'Content-Type: application/json' \
     -d '{"nombre":"Ana","apellido":"Gomez","telefono":"+5493624987654","fechaNacimiento":"1990-05-17"}' http://localhost:8082/api/v1/clientes
   bloquear() {
     curl -s -X POST -H "Authorization: Bearer $OPERADOR" -H "Idempotency-Key: $(uuid)" -H 'Content-Type: application/json' \
       -d '{"motivo":"Prueba de eventos"}' http://localhost:8082/api/v1/clientes/$CLIENTE/bloqueos
   }
   bloquear
   ```

3. **Exchanges** → `m2.events` (aparece con el primer evento) → **Bindings**: enlazar `prueba-bloqueos` con la routing key `#`.
4. `bloquear` otra vez y, en la cola, **Get messages**: llega un `bloqueo.creado` con el `clienteId`, el `bloqueoId`, `hasta` y `estadoCuenta`, sin el motivo. Su `correlacionId` es el `X-Request-Id` de la respuesta. Lo que llega a un exchange sin colas enlazadas se pierde: el primer bloqueo no aparece en la cola.

Sin RabbitMQ, todo sigue respondiendo:

```bash
docker compose stop rabbitmq
bloquear                                                # responde 201; /health sigue en 200. El evento queda pendiente:
docker compose exec bd psql -U m2 -d m2 -c "SELECT tipo_evento, publicado_en, intentos, ultimo_fallo FROM eventos_salientes ORDER BY secuencia DESC LIMIT 3"
docker compose logs m2 | grep "No se pudo publicar"     # un aviso por reintento, sin datos del cliente
docker compose start rabbitmq                           # en menos de un minuto, el pendiente sale y llega a la cola
```

**Configuración.** `M2_RABBITMQ_URL` (opcional: sin ella no se publica nada y los eventos quedan en la base), `M2_TIEMPO_RABBITMQ_MS` (2000 ms por intento) y `M2_RABBITMQ_ESPERA_MAX_S` (tope de 60 s entre reintentos). En `ejemplo.env`. Los puertos del broker en la máquina son `RABBITMQ_PUERTO` (5672) y `RABBITMQ_PUERTO_CONSOLA` (15672), variables de compose.

Las pruebas: `pruebas/unitarias/mensajeria/`, y en `pruebas/integracion/`, `rabbitmq.test.ts` (el publicador), `despachador.test.ts` y `mensajeria.test.ts` (de punta a punta por HTTP, con concurrencia y dos instancias), con PostgreSQL y RabbitMQ reales en contenedor. El detalle, tarea por tarea, en `specs/176-mensajeria-bloqueos/guia.md`.

## 12. Medir el estado de cuenta (RNF-16)

Spec 189. Antes de ofertar un viaje, M5 consulta `obtenerEstadoCuenta`; el consorcio fijó que de la solicitud a la oferta pasen menos de 2 s (p95). La parte de M2 es una meta propia: **p95 de 200 ms o menos y sin errores, con 50 usuarios virtuales que consultan sin pausa durante 60 s**, con un token de SERVICIO de `grupo-13` (el M5 del consorcio). El último resultado está en [`rendimiento-estado-cuenta.md`](rendimiento-estado-cuenta.md), con el resumen completo de k6 en `rendimiento-estado-cuenta.json`.

```bash
npm run rendimiento:estado-cuenta
```

**Qué hace.** Todo en un proyecto de compose aparte, `m2-rendimiento`, con puertos propios, así que no toca lo que tengas levantado:

1. Comprueba que Docker responde, toma un bloqueo para que no corran dos mediciones a la vez, y comprueba que no hay otro proyecto `m2-rendimiento` y que sus puertos están libres. Si algo falla acá, no toca nada. Los procesos que lanza no heredan las variables de la terminal (salvo las de Docker, el sistema y los proxies): una `M2_URL_BD` o un `COMPOSE_PROFILES` definidos no cambian la medición.
2. Levanta M2 con `ejemplo-keycloak.env` (Keycloak, tokens RS256 y Redis), con imágenes `:rendimiento` que no pisan las `0.1.0`.
3. Carga 1000 clientes con perfil, 200 de ellos bloqueados, directo en la base de ese proyecto.
4. Corre k6 (`grafana/k6:2.4.0`, en un contenedor dentro de la red de compose) con Redis, recrea M2 sin Redis y vuelve a correrlo. La meta se juzga solo con caché; la corrida sin caché es para comparar.
5. Reescribe `docs/rendimiento-estado-cuenta.md` y `.json` (o los deja en otro directorio con `-- --salida <dir>`), muestra un resumen y borra el proyecto con sus volúmenes.

**Cuánto tarda.** Unos 4-5 minutos con las imágenes ya descargadas (dos minutos son las dos corridas de k6). La primera vez suma la descarga de Keycloak, k6 y la construcción de M2.

**Códigos de salida.**

| Código | Qué pasó | ¿Informe? |
|---|---|---|
| 0 | Meta cumplida | Sí |
| 1 | Meta no cumplida (p95 por encima de 200 ms o algún error) | Sí, con los motivos |
| 2 | No se pudo medir: Docker, otra medición en curso, puertos ocupados, otro `m2-rendimiento`, M2 no quedó sano, Keycloak no entregó el token… El mensaje dice qué faltó | No |
| 130 | Interrumpida con Ctrl+C (o SIGTERM) | No |

Con 2 por otra medición en curso, puertos ocupados u otro proyecto presente, no se borró nada. En los demás casos el proyecto ya se borró al salir.

**Puertos.** M2 18092, Keycloak 18090, control del M6 simulado 13017 y RabbitMQ 18676 y 18677: distintos de los del desarrollo y de los de `npm run keycloak:test` e `integracion:m6`. Se cambian con `RENDIMIENTO_PUERTO_M2`, `RENDIMIENTO_PUERTO_KEYCLOAK`, `RENDIMIENTO_PUERTO_CONTROL_M6`, `RENDIMIENTO_PUERTO_RABBITMQ` y `RENDIMIENTO_PUERTO_RABBITMQ_CONSOLA`:

```bash
RENDIMIENTO_PUERTO_M2=28092 npm run rendimiento:estado-cuenta
```

**Si quedaron restos.** Si la medición murió sin poder limpiar (por ejemplo, la terminal se cerró de golpe), la siguiente se niega a correr y dice qué borrar: el bloqueo (`m2-rendimiento.lock`, en el directorio temporal del sistema; en Linux, `/tmp/m2-rendimiento.lock`) y el proyecto, con `docker compose -p m2-rendimiento down -v`. Solo si no hay otra medición en curso.

**Lo que conviene saber.**

- El resultado depende de la máquina: el informe registra procesador, memoria, sistema y versiones. Para una corrida de referencia, la máquina sin otra carga y el árbol sin cambios (si hay cambios sin commitear, el informe lo dice).
- No corre en CI: los runners compartidos varían demasiado para una puerta de latencia.
- El secreto de `grupo-13` sale del realm de `keycloak/` (`RENDIMIENTO_SECRETO_SERVICIO` lo reemplaza) y nunca aparece en la salida ni en el informe: toda línea con el secreto o un token se muestra como `[oculto]`.

Las pruebas: `pruebas/unitarias/rendimiento-datos.test.ts`, `rendimiento-informe.test.ts` (datos, veredicto, informe y filtro de secretos) y `rendimiento-orquestador.test.ts` (entorno de los procesos y bloqueo) y los bloques «medición del estado de cuenta» de `consistencia.test.ts` (k6, override y orquestador). El detalle, tarea por tarea, en `specs/189-rendimiento-estado-cuenta/guia.md`.

## Frontend con Keycloak (spec 083)

Requiere Docker Compose 2.24.4 o posterior. El override elimina la herencia de variables del panel de evaluación; no basta con sumar un mapa environment. Las claves de M2 y las bases permanecen en sus propios servicios. No se publica PostgreSQL ni el canal de control de M6 en este modo.

```bash
docker compose -p m2-front -f docker-compose.yml -f docker-compose.front.yml --env-file ejemplo-front-keycloak.env up -d --build --wait
# Frontend: http://localhost:8083 · Identidad: http://localhost:8080
docker compose -p m2-front -f docker-compose.yml -f docker-compose.front.yml --env-file ejemplo-front-keycloak.env down
```

Usar puertos libres y un proyecto separado del desarrollo. El `down` anterior conserva datos. El realm se importa en una base nueva: los cambios del archivo no se aplican a un volumen ya importado. Para probarlo desde cero sin tocar volúmenes personales, usar el comando automatizado siguiente.

| Usuario local | Acceso | Perfil y viajes |
|---|---|---|
| cliente1, cliente2 | Mi cuenta | Completan su perfil al primer ingreso; dos viajes propios precargados |
| cliente-operador1 | Mi cuenta y Operación | UUID d0b00000-0000-4000-8000-000000000001; cambia espacio sin cambiar identidad |
| operador1 | Operación | No necesita crear un perfil propio |
| conductor1 | Rechazo claro | El rol CONDUCTOR por sí solo no habilita operaciones de M2 |

Contraseña de cada cuenta local: nombre de usuario seguido de `-contrasena-de-desarrollo`. Son exclusivamente ejemplos locales. La app no pide ni almacena esas contraseñas: se ingresan en Keycloak.

El navegador solo conserva una cookie de sesión opaca HttpOnly, SameSite=Lax y Secure con HTTPS. Los tokens quedan en memoria del servidor. El reinicio requiere reingreso; no hay sesión compartida entre réplicas. La sesión vence a las ocho horas, treinta minutos sin actividad de API o antes si vence el refresh token. La consulta `/auth/sesion` no prolonga inactividad. Se renueva el acceso con menos de treinta segundos restantes y una operación compartida por sesión; no se repiten escrituras automáticamente.

Al vencer la sesión o fallar identidad, el formulario permanece montado, con enviar deshabilitado. Copiar datos ofrece también texto seleccionable si Clipboard falla. Volver a ingresar es voluntario y avisa que puede perderse lo escrito; no guarda borradores ni reenvía el formulario tras login. Logout cierra primero la sesión local; Keycloak puede solicitar confirmación. Si no se completa, la sesión local continúa cerrada y la app informa que el cierre remoto no está confirmado.

Con 404 de perfil se ofrece completar datos; 401, 403 y 503 conservan su causa. Alta reintenta con la misma clave y recupera el perfil propio ante 409. M6 simulado precarga viajes por `M6_CLIENTES_PRECARGA`, lista de UUID separada por comas; vacío conserva el comportamiento previo. No crea perfiles ni calificaciones en M2. La etiqueta de viajes sigue indicando que M6 es simulado.

Variables admitidas en el contenedor frontend real:

| Variable | Función |
|---|---|
| PANEL_MODO_AUTH | oidc |
| PANEL_ESCUCHA, PANEL_PUERTO | Escucha del proceso |
| PANEL_URL_M2, PANEL_URL_M2_PUBLICA | API interna y enlace público del diagnóstico |
| PANEL_ORIGEN_PUBLICO | Origen exacto del frontend, HTTPS o HTTP loopback local |
| PANEL_OIDC_EMISOR | Emisor público del realm; sirve para redirecciones y validación |
| PANEL_OIDC_URL_INTERNA | Mismo realm accesible desde el contenedor; token y JWKS |
| PANEL_OIDC_CLIENTE | m2-front, cliente público PKCE S256 |
| PANEL_TIEMPO_IDENTIDAD_MS | 2000 por operación HTTP completa |
| PANEL_M6_SIMULADO | Etiqueta de viajes; no habilita herramientas |

La imagen aporta además sus variables base de Node. No inyectar variables M2_*, POSTGRES_*, PANEL_URL_BD, PANEL_DOCKER, PANEL_SERVICIO_BD ni PANEL_URL_M6_CONTROL. El emisor sigue siendo público aunque JWKS se consulte por la red interna. La CSP permite form-action solo a self y al origen público de Keycloak. Host y Origin se verifican; no se aceptan URLs de retorno elegidas por el navegador. Las páginas reales usan Referrer-Policy=same-origin y las respuestas de autenticación no-referrer.

Para las pruebas automatizadas, Node 24, dependencias del lockfile y Chrome instalado:

```bash
npm test
npm run front:keycloak
npm run keycloak:test
npm run lint
npm run build
npm run panel:build
npm run contrato:test
node scripts/spec-check.mjs --rama impl/083-front-keycloak --base origin/main
```

`front:keycloak` compila y usa el proyecto aislado `m2-front-keycloak`, puertos 28080/28082/28083, realm temporal con retornos exactos y volúmenes propios. Los baja también al fallar; no omite Chrome cuando falta. Prueba POST/303/CSP, perfiles, viajes, calificación, doble rol, operador, formulario vencido, copia y logout con confirmación. El access token de ese realm temporal dura 40 s para comprobar la renovación. El test de contrato usa el servicio de desarrollo en localhost:8082 y Docker; levantar ese entorno antes de ejecutarlo. El proceso de evaluación sigue arrancando con el perfil panel y su puente de base anterior.

La implementación se explica en [guia.md de #83](../specs/083-front-keycloak/guia.md). Este recorrido verifica sesión y reutiliza las pantallas actuales; no declara terminados el rediseño #119 ni la entrega integral #120.
