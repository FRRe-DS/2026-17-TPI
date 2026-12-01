# Plan 189 — Meta de rendimiento de obtenerEstadoCuenta en el recorrido crítico

Spec: [spec.md](spec.md) · Issue: #189 · Contrato: `contrato/openapi.yml` (sin cambios) · Sin ADR: la herramienta de carga es de medición, no del stack del servicio, y la decisión quedó en la spec.

## Resumen
Un comando, `npm run rendimiento:estado-cuenta`, levanta M2 con Keycloak y Redis en un proyecto de compose aparte (`m2-rendimiento`, con puertos propios), carga 1000 clientes en la base de M2, corre k6 en un contenedor dentro de la red de ese proyecto contra `obtenerEstadoCuenta` (primero con Redis y después sin él), escribe el informe y borra el proyecto con sus volúmenes. No cambia `src/`, el contrato ni la base fuera del proyecto de medición.

## Contrato
- Operación medida: `GET /api/v1/clientes/{clienteId}/estado-cuenta` (`obtenerEstadoCuenta`), sin cambios. Respuesta esperada: `200` con `ACTIVO` o `BLOQUEADO`.

## Estructura

| Archivo | Responsabilidad | Requisitos |
|---|---|---|
| `scripts/rendimiento/datos.mjs` | Genera los 1000 clientes (20 % bloqueados) como SQL y la lista de `clienteId` para k6 | RNF-16.189.2 |
| `scripts/rendimiento/informe.mjs` (+ `informe.d.mts`) | Funciones puras: del resumen de k6 a los números, errores por código, veredicto y el Markdown del informe | RNF-16.189.4 a RNF-16.189.7, RNF-19.189.1 |
| `pruebas/rendimiento/estado-cuenta.js` | Script de k6: token en `setup()`, consulta a un cliente al azar, corte a 10 s, resumen en JSON | RNF-16.189.1, RNF-16.189.3, RNF-16.189.4 |
| `pruebas/rendimiento/compose.yml` | Override de compose para la medición: imágenes con otro nombre y Redis que se puede apagar | RNF-16.189.6, RNF-16.189.8 |
| `scripts/rendimiento-estado-cuenta.mjs` | Orquestador: puertos, entorno, carga, dos corridas, informe, limpieza y código de salida | RNF-16.189.1, RNF-16.189.3, RNF-16.189.6 a RNF-16.189.8, RNF-19.189.1 |
| `package.json` | Script `rendimiento:estado-cuenta` (sin dependencias nuevas) | RNF-16.189.8 |
| `pruebas/unitarias/rendimiento-datos.test.ts`, `rendimiento-informe.test.ts` | Datos generados, veredicto, informe y ausencia de secretos | RNF-07, RNF-16.189.2, RNF-16.189.4 a RNF-16.189.7, RNF-19.189.1 |
| `pruebas/unitarias/consistencia.test.ts` | Imagen de k6 con versión exacta, parámetros del script de k6, proyecto y puertos propios | RNF-16.189.1, RNF-16.189.4, RNF-16.189.8 |
| `docs/rendimiento-estado-cuenta.md`, `.json` | Informe de referencia y resumen completo de k6 de esa corrida | RNF-20.189.1 |
| `docs/probar-m2.md` | Sección «Medir el estado de cuenta (RNF-16)» | RNF-20.189.1 |
| `specs/189-rendimiento-estado-cuenta/guia.md` | Mapa y forma de repetirlo | RNF-20 |

## Datos
Ninguna tabla ni migración nueva. La carga va a la base del proyecto de medición, que se borra al terminar:
- 1000 filas en `clientes` con `cliente_id` generados por `crypto.randomUUID()`, nombre y apellido fijos con número de orden y teléfono E.164 válido (`+549362` y siete dígitos).
- 200 filas en `bloqueos_cliente` (los primeros 200 de la lista mezclada), con `hasta` nulo, `creado_por` `rendimiento` y motivo «Medición de rendimiento (spec 189)».
- Se aplica con `docker compose exec -T bd psql -v ON_ERROR_STOP=1` en una sola transacción, después de que M2 está sano (las migraciones ya corrieron). Nada pasa por la API: no hay 1000 usuarios en Keycloak (decisión de la spec).

## Lógica

### Orquestador (`scripts/rendimiento-estado-cuenta.mjs`)
```
proyecto = m2-rendimiento
puertos  = M2 18092, Keycloak 18090, control del M6 simulado 13017, RabbitMQ 18676 y 18677 (cada uno se puede cambiar por
           variable de entorno RENDIMIENTO_PUERTO_*)
compose  = docker compose -p proyecto --env-file ejemplo-keycloak.env -f docker-compose.yml -f pruebas/rendimiento/compose.yml

levantado = falso
comprobar Docker                                                 -> si no, error de preparación, sin limpiar nada
si `compose ps -a -q`, los volúmenes del proyecto o el contenedor
de k6 devuelven algo                                             -> error de preparación, sin limpiar nada: «ya hay un proyecto
                                                                    m2-rendimiento (otra medición o restos); si no hay otra
                                                                    corriendo: docker compose -p m2-rendimiento down -v»
comprobar que los cinco puertos estén libres                     -> si no, error de preparación, sin limpiar nada
al recibir SIGINT o SIGTERM: limpiar y salir con 130
try:
  dir = mkdtemp; escribir carga.sql y clientes.json (datos.mjs)
  levantado = verdadero
  compose up -d --build --wait                                   -> si falla, error de preparación («M2 no quedó sano»)
  compose exec -T bd psql < carga.sql                            -> si falla, error de preparación
  con   = correr k6 (M2 con Redis)                               -> salida distinta de 0: error de preparación con el motivo de k6
  RENDIMIENTO_URL_REDIS="" compose up -d --no-deps --wait m2    (recrea M2 sin caché)
  sin   = correr k6 (M2 sin Redis)
  escribir docs/rendimiento-estado-cuenta.md y .json (informe.mjs) o en --salida <dir>
  imprimir el resumen corto y salir con 0 si la meta se cumple y 1 si no
catch error de preparación:
  imprimir qué faltó (sin informe) y salir con 2
finally (y limpiar):
  si levantado: compose down -v --remove-orphans
  borrar dir si existe
```
- Los puertos no coinciden con los del desarrollo ni con los de las pruebas `keycloak` (18080, 18083, 13007) y `distribuida` (18081, 18082), y suman los de RabbitMQ, que el compose publica desde la spec 176. *Corregido en la implementación: los primeros números del plan chocaban con esas pruebas y dejaban RabbitMQ en 5672 y 15672.*
- El nombre del proyecto es fijo para que una corrida cortada se pueda limpiar a mano con un comando conocido. Para que eso no ponga en riesgo otra medición en curso, el comando solo borra el proyecto si lo levantó él (`levantado`): las comprobaciones que fallan antes de `compose up` (otro proyecto `m2-rendimiento` presente, puertos ocupados) terminan sin tocar nada. *Agregado por la revisión de #190.*
- `correr k6` = `docker run --rm --network m2-rendimiento_default -v <dir>:/datos -v pruebas/rendimiento:/scripts:ro -e K6_SECRETO_SERVICIO grafana/k6:2.4.0 run --quiet /scripts/estado-cuenta.js`. El secreto pasa por el entorno del proceso hijo (solo el nombre en la línea de comando), leído de `keycloak/ds-2026-realm-realm.json` (cliente `grupo-13`).
- Condiciones del informe: `os.cpus()` (modelo y cantidad), `os.totalmem()`, `os.type()` y `os.release()`, `process.version`, `docker version --format '{{.Server.Version}}'`, `k6 version` de la imagen fijada, `git rev-parse --short HEAD` y si hay cambios sin commitear, y la fecha.
- La salida de compose y de k6 se filtra antes de mostrarse: cualquier línea que contenga el secreto o un token (`eyJ…`) se reemplaza por `[oculto]` (RNF-19.189.1).

### Script de k6 (`pruebas/rendimiento/estado-cuenta.js`)
```
opciones: escenario constant-vus, 50 VUs, 60 s; summaryTrendStats med, p(95), p(99), max
umbrales que siempre pasan, solo para que el resumen traiga las submétricas:
  http_req_duration{consulta:estado-cuenta}, http_reqs{consulta:estado-cuenta}, errores, y errores{codigo:N} para cada N
  en 0 y de 100 a 599 (generados en las opciones: así todo código observado tiene su conteo propio)
setup():   POST al endpoint de tokens (keycloak:8080, red de compose) con client_credentials, grupo-13 y scope clientes.estado:read
           si no es 200 con access_token -> exec.test.abort con el código HTTP (sin el cuerpo)
default(): id = clientes[al azar]; GET m2:<puerto>/api/v1/clientes/{id}/estado-cuenta con Bearer, timeout 10s,
           tag consulta=estado-cuenta; si status != 200 -> errores.add(1, { codigo: status })
handleSummary(): escribe /datos/resumen.json
```
- El pedido del token en `setup()` no lleva el tag `consulta` y queda fuera de las submétricas medidas (RNF-16.189.3).
- El emisor del token es el `KC_HOSTNAME` del compose (`localhost:18080`), aunque k6 lo pida por `keycloak:8080`; coincide con el `M2_EMISOR_TOKENS` que arma `ejemplo-keycloak.env` con el mismo `KEYCLOAK_PUERTO`.
- Un token de Keycloak dura 300 s por defecto; cada corrida pide el suyo y dura 60 s.

### Veredicto e informe (`scripts/rendimiento/informe.mjs`)
```
leerCorrida(resumen) -> { consultas, porSegundo, p50, p95, p99, max, errores: { codigo: cantidad } }
  errores = solo los códigos con cantidad > 0; si su suma no da el total de `errores`, la lectura falla (resumen incompleto)
veredicto({ conCache, sinCache }) -> cumple si p95 <= 200 y errores totales == 0   (la corrida sin caché nunca entra)
informeMarkdown(conCache, sinCache, condiciones, veredicto) -> texto con: meta y de dónde sale (2 s de M5, informe DevOps del
  Grupo 13), tabla de resultados con y sin caché, errores por código, «Meta cumplida» o «Meta no cumplida», condiciones y
  cómo repetirla
```
- `informeMarkdown` no recibe el token ni el secreto; la prueba unitaria igual comprueba que ningún valor con forma de JWT ni el secreto del realm aparezca en el texto.

### Override de compose (`pruebas/rendimiento/compose.yml`)
- `m2` y `m6` con `image:` propios (`m2-clientes:rendimiento`, `m2-m6-simulado:rendimiento`): el `--build` no pisa las etiquetas `0.1.0` del entorno de desarrollo.
- `m2.environment.M2_URL_REDIS: ${RENDIMIENTO_URL_REDIS-redis://redis:6379}`: sin la variable, Redis como siempre; vacía, M2 arranca sin caché (`src/config.ts` toma el vacío como ausente).
- Sin límites de CPU ni memoria (decisión de la spec).

## Integraciones
- Keycloak y Redis son los del propio proyecto de medición. Si Keycloak no entrega el token, `setup()` aborta, el orquestador sale con 2 y dice «Keycloak no entregó el token de grupo-13 (HTTP n)» sin informe. Si M2 no queda sano, `compose up --wait` falla y sale con 2.
- No consume otros módulos. El M6 simulado del perfil keycloak se levanta porque compose lo trae, pero `obtenerEstadoCuenta` no lo llama.

## Decisiones
- **k6 en la red de compose, no desde la máquina.** Evita depender de los puertos publicados y del DNS de la máquina. Alternativa descartada: k6 con `--network host`, que en Docker Desktop no está disponible por defecto.
- **Un orquestador en Node en vez de un script de shell.** Corre igual en Linux, macOS y Windows (`#52`), y las funciones puras se prueban con Vitest. Alternativa descartada: Bash, que no corre en Windows sin WSL.
- **La carga, por `psql` dentro del contenedor de la base.** No suma un cliente de PostgreSQL al script ni publica el puerto de la base. Alternativa descartada: `pg` desde el orquestador, que exige publicar la base.
- **El veredicto lo decide el orquestador, no los umbrales de k6.** Los umbrales solo exponen submétricas; así la corrida sin caché usa el mismo script sin exigir la meta, y el veredicto se prueba como función pura. Alternativa descartada: umbrales reales y el código 99 de k6, que mezcla «no cumple» con «k6 falló».
- **`grafana/k6:2.4.0`.** Última versión estable publicada (2026-11-12), con más de dos semanas. Va en el informe (RNF-16.189.5).
- **Sin prueba automática del comando completo.** Necesita Keycloak y dura minutos; la tarea de corrida de referencia lo comprueba de punta a punta. Lo que tiene lógica (datos, veredicto, informe, ocultamiento) va en pruebas unitarias.

## Pruebas
- Unitarias: `datos.mjs` genera 1000 `clienteId` únicos, 200 bloqueados y un SQL con teléfonos válidos para la restricción de la base; `informe.mjs` calcula el veredicto en los bordes (p95 200 cumple, 201 no; un error no cumple; la corrida sin caché no cuenta), conserva cada código por separado (también varios no habituales, como 418 y 507) y rechaza un resumen cuyos códigos no suman el total, y el Markdown no contiene secreto ni JWT; el filtro de salida oculta el secreto y los tokens.
- Consistencia (texto): la imagen de k6 tiene versión exacta; el script de k6 usa 50 VUs, 60 s y timeout de 10 s; el proyecto es `m2-rendimiento` con puertos distintos de los de desarrollo.
- De punta a punta: la corrida de referencia (T9). Además, `npm test`, lint, build, `npm run contrato:test` y spec-check en verde; nada de esto cambia el servicio.

## Cobertura de requisitos

| Requisito | Parte del plan |
|---|---|
| RNF-16.189.1 | Script de k6 (50 VUs, 60 s, sin pausa), orquestador con `ejemplo-keycloak.env`, override sin límites |
| RNF-16.189.2 | Datos · `datos.mjs`; sin consultas antes de medir |
| RNF-16.189.3 | `setup()` de k6 con `grupo-13`, fuera de las submétricas |
| RNF-16.189.4 | Script de k6: errores por estado distinto de `200` y por falta de respuesta, timeout 10 s |
| RNF-16.189.5 | Veredicto e informe; condiciones del orquestador |
| RNF-16.189.6 | Override con `RENDIMIENTO_URL_REDIS`; segunda corrida sin veredicto |
| RNF-16.189.7 | Veredicto; código de salida 1 |
| RNF-16.189.8 | Orquestador: proyecto y puertos propios, `down -v` en `finally` y en señales, solo si lo levantó |
| RNF-19.189.1 | Secreto por entorno, filtro de salida, informe sin token; pruebas unitarias |
| RNF-20.189.1 | Informe de referencia, `docs/probar-m2.md`, `guia.md` |
| RNF-07 | Pruebas unitarias y de consistencia |
