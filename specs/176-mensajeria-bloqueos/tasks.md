# Tareas — Spec 176: eventos de bloqueo con RabbitMQ

Nueve tareas en orden de dependencia. Cada una deja en verde `npm test`, lint y build, y escribe sus pruebas antes del código (en rojo). Hasta T7 ningún pedido HTTP publica nada: los eventos quedan en `eventos_salientes` y las pruebas los leen de la tabla. Modelo sugerido:
- Sonnet: T1, T4 y T9.
- Opus: T2, T3, T5, T6, T7 y T8, que tocan transacciones, trabas, la conexión con el broker o el arranque y el apagado.

## Outbox

- [x] **T1. Migración de `eventos_salientes` y armado de los eventos.** RNF-10.176.1, RNF-10.176.2, RNF-10.176.5, RNF-10.176.8, RNF-09.176.1, RNF-19.176.1
  - Hecho cuando: `migraciones/<ts>_eventos-salientes.sql` crea la tabla del plan (Datos) con `eventos_salientes_evento_unico`, `eventos_salientes_tipo_valido`, `eventos_salientes_bloqueo_tipo_unico` y el índice parcial `eventos_salientes_pendientes`, y su `Down` la borra.
    - `migraciones.test.ts` sigue en verde en los dos sentidos y suma que un segundo `INSERT` con el mismo `bloqueo_id` y `tipo_evento` falla con `23505` y que un `tipo_evento` fuera de los dos falla con `23514`.
    - `src/mensajeria/eventos.ts` exporta `TIPOS`, `eventoCreado`, `eventoLevantado` y `sobreDe`, sin parámetros para el motivo ni el operador.
    - `pruebas/unitarias/mensajeria/eventos.test.ts` comprueba el sobre (`eventoId`, `tipoEvento`, `versionEvento: 1`, `ocurridoEn` en ISO 8601 UTC, `correlacionId`, `datos`) y los `datos` de los dos tipos, con `hasta` `null` y con fecha, y que no aparecen `motivo`, `creadoPor` ni `levantadoPor` aunque el bloqueo los traiga.
- [x] **T2. Traba del cliente y evento en `crearBloqueo`.** RNF-10.176.1, RNF-10.176.3, RNF-09.176.1, RNF-08.176.1
  - Hecho cuando: `repositorio.trabarCliente` hace el `SELECT … FOR NO KEY UPDATE` del plan y no lanza si el cliente no existe.
    - `src/mensajeria/outbox.ts` exporta `guardarEvento`.
    - `servicio.crearBloqueo` recibe `correlacionId` y, dentro de `alta`, traba el cliente, crea el bloqueo y guarda `eventoCreado`; `operaciones.ts` le pasa `request.id`.
    - Las llamadas directas de `pruebas/integracion/telemetria.test.ts` pasan el `correlacionId`.
    - `pruebas/integracion/mensajeria.test.ts` (nuevo, solo con PostgreSQL por ahora) comprueba por HTTP:
      - un `201` deja una fila `bloqueo.creado` pendiente, con `estadoCuenta` `BLOQUEADO`, el `hasta` del bloqueo y el `correlacionId` igual al encabezado de correlación de la respuesta;
      - un `422` (`hasta` pasado) y un `404` (cliente sin perfil) no dejan filas;
      - la misma `Idempotency-Key` dos veces deja una sola fila.
    - `clientes.test.ts`, `clientes-http.test.ts` y `npm run contrato:test` siguen en verde sin cambios en las respuestas.
- [x] **T3. `levantarBloqueo` en transacción, con su estado y su evento.** RNF-10.176.2, RNF-10.176.3, RNF-08.176.1
  - Hecho cuando: `servicio.levantarBloqueo` recibe `correlacionId` y corre en `transaccion()` con `trabarCliente`, el `UPDATE` de siempre, `repositorio.estadoTrasCambio` y `guardarEvento(eventoLevantado(…))`; la caché se invalida después del `COMMIT`, como hoy, y `operaciones.ts` le pasa `request.id`.
    - `estadoTrasCambio` usa la misma condición `BLOQUEO_VIGENTE` que `obtenerEstadoCuenta`.
    - `mensajeria.test.ts` suma por HTTP:
      - levantar el único bloqueo deja `bloqueo.levantado` con `estadoCuenta` `ACTIVO` y `levantadoEn` igual al de la respuesta;
      - con dos bloqueos vigentes, levantar uno deja `BLOQUEADO`;
      - un `409` (ya levantado y vencido) y un `404` (bloqueo de otro cliente) no dejan filas.
    - Las pruebas de bloqueos de `clientes.test.ts` y de `pruebas/panel/integracion/pantalla-operador.test.ts` siguen en verde.

## Publicación

- [ ] **T4. Configuración y secretos de la mensajería.** RNF-06.176.1, RNF-19.176.1
  - Hecho cuando: `cargarConfig` devuelve `mensajeria: { url?, tiempoMs, esperaMaxS }` desde `M2_RABBITMQ_URL`, `M2_TIEMPO_RABBITMQ_MS` (2000 por defecto, de 100 a 60 000) y `M2_RABBITMQ_ESPERA_MAX_S` (60 por defecto, de 1 a 3600).
    - `config.test.ts` comprueba los valores por defecto, que sin `M2_RABBITMQ_URL` `url` queda sin definir, que `http://…` y los valores fuera de rango se rechazan, y que `amqp://` y `amqps://` se aceptan.
    - `secretosDeConfig` suma la contraseña y la URL completa del broker, y `pruebas/unitarias/secretos.test.ts` (el que ya prueba `secretosDeConfig`; el plan lo llama `logs.test.ts`) comprueba que un log con la URL no muestra la contraseña.
    - `ejemplo.env` suma las tres variables con su comentario, y `ejemplo-env.test.ts` las agrega a `DEL_SERVICIO`.
- [ ] **T5. Publicador de RabbitMQ y su ayuda de prueba.** RNF-10.176.4, RNF-10.176.7, RNF-13.176.2, RNF-19.176.1
  - Hecho cuando: la API de `amqplib` 2.4.0 se confirmó con Context7 y se anotó en la guía; `package.json` tiene `amqplib` `2.4.0` exacto y el lockfile actualizado.
    - `src/mensajeria/rabbitmq.ts` exporta `crearPublicador({ url, tiempoMs })` como dice el plan (Estructura), y sus errores salen con uno de los códigos fijos del plan, sin el mensaje de `amqplib`.
    - `pruebas/ayudas/rabbitmq-real.ts` exporta `IMAGEN_RABBITMQ` (versión exacta, fijada con `docker pull`), `levantarRabbitmq()` y `escuchar(url)`.
    - `pruebas/integracion/rabbitmq.test.ts` (nuevo) comprueba con el broker real:
      - un `publicar` resuelve y la cola de `escuchar` recibe el cuerpo con `persistent`, `contentType` `application/json`, `messageId` y `appId` `M2`, y routing key igual al `tipoEvento`;
      - el exchange `m2.events` es topic y durable, y la única cola es la de la prueba;
      - con el contenedor detenido, `publicar` rechaza con `sin-conexion` y, al volver, el siguiente `publicar` reconecta solo;
      - contra un `net.Server` que acepta y no responde, `publicar` rechaza con `tiempo-agotado` en `tiempoMs` más 500 ms;
      - contra ese mismo servidor, `cerrar()` en medio de un `publicar` lo rechaza con `canal-cerrado` en menos de 500 ms;
      - ningún error ni log incluye la contraseña de la URL.
- [ ] **T6. Despachador.** RNF-10.176.4, RNF-10.176.6, RNF-10.176.8, RNF-09.176.2, RNF-08.176.2, RNF-13.176.1, RNF-13.176.2, RNF-14.176.1
  - Hecho cuando: `outbox.ts` suma `pendientes`, `marcarPublicado`, `marcarFallo` y `contarPendientes`, y `src/mensajeria/despachador.ts` exporta `crearDespachador` y `esperaTrasFallo` con el ciclo del plan (Lógica), incluidos `pg_try_advisory_xact_lock`, el corte del lote en el primer fallo y `detener()` sin esperar la confirmación en curso.
    - `PoolBd` y `crearPool` aceptan `maximo`; sin él siguen en 10, y `pruebas/unitarias/bd.test.ts` lo comprueba.
    - `pruebas/unitarias/mensajeria/despachador.test.ts` comprueba que `esperaTrasFallo` da 1, 2, 4, 8 s, llega al tope y se queda ahí.
    - `pruebas/integracion/despachador.test.ts` (nuevo, con filas insertadas con `guardarEvento` y el broker real) comprueba:
      - que los pendientes salen en orden de `secuencia` y quedan con `publicado_en`, y que un evento publicado no vuelve a salir;
      - más de un lote (60 eventos) sale completo;
      - con el broker detenido, las filas quedan pendientes con `intentos` > 0 y `ultimo_fallo` con un código fijo, y hay un solo aviso de log por espera con `pendientes` y `motivo`, sin `clienteId`;
      - al volver el broker, salen todas en orden y con el mismo `eventoId`;
      - sin publicador, `iniciar()` registra el aviso con la cantidad pendiente y no programa ciclos;
      - con eventos pendientes al iniciar, registra el aviso de RNF-14.176.1;
      - con el `net.Server` mudo y `tiempoMs` en 30 000, `detener()` en medio de un lote termina en menos de 1 s, sin `marcarFallo`, y el evento en curso queda pendiente; otro despachador lo publica después con el mismo `eventoId`.

## Integración y verificación

- [ ] **T7. Despachador en la app y en el arranque.** RNF-13.176.1, RNF-13.176.2, RNF-14.176.1, RNF-14.176.2, RNF-10.176.5, RNF-06.176.1
  - Hecho cuando: `app.ts` crea el publicador (si hay URL), el pool de una conexión del despachador y el despachador, y los decora en la app; `arranque.ts` llama a `despachador.iniciar()` después de `listen`, y `detenerEnOrden` llama a `despachador.detener()` antes de `pool.end()`.
    - `mensajeria.test.ts` pasa a levantar RabbitMQ en `beforeAll` y suma:
      - un bloqueo y su levantamiento por HTTP llegan a la cola de prueba como `bloqueo.creado` y `bloqueo.levantado`, en ese orden, con el `correlacionId` del pedido, y las filas quedan con `publicado_en`;
      - con el broker detenido, los bloqueos responden `201` y `200`, `/health` responde como siempre y, al volver, salen los pendientes;
      - sin `M2_RABBITMQ_URL`, los bloqueos funcionan y el log de arranque tiene el aviso;
      - con el `net.Server` mudo como broker, un `POST` de bloqueo responde en menos de 500 ms, también con el pool de los pedidos HTTP limitado a una conexión.
    - `arranque.test.ts`, `parada.test.ts` y `salud.test.ts` siguen en verde, y `parada.test.ts` suma que, con el broker mudo y `M2_TIEMPO_RABBITMQ_MS` en 30 000, el apagado termina antes de los 8 s de `CORTE_MS`.
- [ ] **T8. Concurrencia, dos instancias y privacidad.** RNF-08.176.1, RNF-08.176.2, RNF-10.176.6, RNF-07.176.1, RNF-19.176.1
  - Hecho cuando: `mensajeria.test.ts` suma:
    - 20 rondas del levantamiento de B1 y el alta de B2 de un mismo cliente a la vez: recorrer sus eventos por `secuencia` y aplicar cada `estadoCuenta` termina en lo mismo que `obtenerEstadoCuenta`, y ningún `bloqueo.levantado` dice `ACTIVO` con otro bloqueo vigente confirmado antes;
    - dos despachadores sobre la misma base y el mismo broker, con 100 eventos de cinco clientes: cada `eventoId` llega una sola vez y, por cliente, en orden de `secuencia`;
    - el cuerpo de los mensajes no tiene el motivo ni el `sub` del operador, y el log de la corrida no tiene la contraseña del broker.
    - Si alguna falla, el arreglo va en esta tarea y la guía lo anota.
    - `mensajeria.test.ts`, `rabbitmq.test.ts` y `despachador.test.ts` corren en el proyecto `integracion` de `npm test`.
- [ ] **T9. Compose, catálogo y cierre.** RNF-04.176.1, RNF-03.176.1, RNF-06.176.1
  - Hecho cuando: `docker-compose.yml` tiene el servicio `rabbitmq` con `IMAGEN_RABBITMQ`, los puertos `127.0.0.1:5672` y `127.0.0.1:15672`, credenciales por variables, `healthcheck` con `rabbitmq-diagnostics -q ping` y su volumen; `m2` recibe `M2_RABBITMQ_URL` y no depende de `rabbitmq`.
    - `consistencia.test.ts` suma `rabbitmq` a la lista de servicios y comprueba que su imagen es `IMAGEN_RABBITMQ`.
    - Con `docker compose up -d --build --wait`, un bloqueo hecho con curl aparece en una cola enlazada a mano desde `http://localhost:15672`.
    - `docs/catalogo-eventos.md` tiene lo que pide el plan (Documentación), con un ejemplo JSON por evento y el aviso de que los eventos no reemplazan a `obtenerEstadoCuenta` para autorizar, y `docs/probar-m2.md` suma la sección para ver los eventos.
    - `git diff origin/main --stat` no toca `contrato/`.
    - `npm test`, lint, build, `npm run contrato:test` y `spec-check` en verde.
