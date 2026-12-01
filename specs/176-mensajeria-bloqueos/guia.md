# Guía — Spec 176 Eventos de bloqueo con RabbitMQ

## Visión general

- **Qué se construyó y para qué.** Cada vez que un operador bloquea a un cliente o levanta un bloqueo, M2 publica un evento en RabbitMQ (`bloqueo.creado` o `bloqueo.levantado`, exchange `m2.events`). Así M5, M9 y M8 pueden enterarse sin preguntar. El evento se guarda primero en la base, en la misma transacción que el bloqueo, y sale después: si el broker no está, el bloqueo responde igual y el evento espera.
- **Recorrido: `POST /api/v1/clientes/{clienteId}/bloqueos` con el broker arriba.**
  1. `src/clientes/operaciones.ts:crearBloqueo` llama a `servicio.crearBloqueo` con el cuerpo y `request.id`, que es la correlación del pedido.
  2. `src/clientes/servicio.ts:crearBloqueo` corre dentro de `conIdempotencia` (`src/bd/idempotencia.ts`), que abre la transacción. Ahí `repositorio.trabarCliente` toma la fila del cliente con `FOR NO KEY UPDATE`, `repositorio.crearBloqueo` inserta el bloqueo y `outbox.guardarEvento` inserta en `eventos_salientes` el evento armado por `eventos.eventoCreado`. El `COMMIT` confirma las tres cosas o ninguna. La respuesta `201` no cambió.
  3. Dentro de M2, `src/mensajeria/despachador.ts` despierta cada segundo. Cada ciclo abre una transacción en su pool propio de una conexión, toma `pg_try_advisory_xact_lock(CANDADO_M2_EVENTOS)` (si otra instancia lo tiene, no hace nada) y lee hasta 50 pendientes en orden de `secuencia` (`outbox.pendientes`).
  4. Para cada uno, `src/mensajeria/rabbitmq.ts:publicar` manda `eventos.sobreDe(evento)` por un canal con confirmación y espera el `ack` del broker, con `M2_TIEMPO_RABBITMQ_MS` de tope. Con el `ack`, `outbox.marcarPublicado`. Con un fallo, `outbox.marcarFallo` guarda el código, el lote se corta ahí y el ciclo siguiente espera 1, 2, 4… s, hasta `M2_RABBITMQ_ESPERA_MAX_S`, con un `warn` por espera.
  - `PATCH …/bloqueos/{bloqueoId}` sigue el mismo camino con `servicio.levantarBloqueo`, que ahora corre en `transaccion()`: traba, `UPDATE`, `repositorio.estadoTrasCambio` (el estado que queda, con la misma condición que `obtenerEstadoCuenta`) y `eventoLevantado`.
- **Mapa:**
  - `migraciones/1796100685416_eventos-salientes.sql`: la tabla outbox, sus restricciones y el índice de pendientes. RNF-10.176.1, RNF-09.176.1.
  - `src/mensajeria/eventos.ts`: arma los eventos y el sobre, sin motivo ni operador. RNF-10.176.5, RNF-19.176.1.
  - `src/mensajeria/outbox.ts`: guardar, leer pendientes, marcar publicado o fallido, contar. RNF-10.176.1, RNF-10.176.8.
  - `src/mensajeria/rabbitmq.ts`: el publicador, con conexión perezosa, confirmación, tiempo y códigos de fallo fijos. RNF-10.176.4, RNF-13.176.1, RNF-19.176.1.
  - `src/mensajeria/despachador.ts`: el ciclo, el candado, el orden, la espera creciente y la parada. RNF-08.176.2, RNF-09.176.2, RNF-10.176.6, RNF-13.176.2, RNF-14.176.1.
  - `src/clientes/servicio.ts` y `repositorio.ts`: el evento en la transacción del bloqueo, la traba y el estado. RNF-10.176.1 a 10.176.3, RNF-08.176.1.
  - `src/config.ts`, `src/logs.ts`, `ejemplo.env`: las tres variables y el tachado de la URL. RNF-06.176.1, RNF-19.176.1.
  - `src/app.ts`, `src/arranque.ts`: crear, iniciar y detener el despachador. RNF-04.5, RNF-13.176.2.
  - `docker-compose.yml` (servicio `rabbitmq`), `docs/catalogo-eventos.md`, `docs/probar-m2.md` sección 11. RNF-04.176.1, RNF-03.176.1.
- **Decisiones clave** (detalle en `plan.md`, Decisiones):
  - Outbox en la base y despachador dentro de M2, no un proceso aparte. Descartado: publicar directo desde el pedido, que perdería eventos si el broker no está o si M2 se cae después del `COMMIT`.
  - Trabar la fila del cliente, no `SERIALIZABLE`, para que dos operaciones sobre el mismo cliente salgan en el orden en que confirmaron.
  - Pool propio de una conexión, para que la espera al broker no le quite conexiones a los pedidos.
  - Cortar el lote en el primer fallo, para no adelantar eventos de un cliente.
- **Conceptos que conviene entender:** patrón outbox (transactional outbox); entrega «al menos una vez» y descarte de repetidos por `eventoId`; *publisher confirms* de RabbitMQ; exchange `topic` y routing keys; candados consultivos de PostgreSQL (`pg_try_advisory_xact_lock`); `SELECT … FOR NO KEY UPDATE`.
- **Cómo probarlo uno mismo:** `docker compose up -d --build --wait` y los pasos de `docs/probar-m2.md`, sección 11: una cola enlazada desde la consola (<http://localhost:15672>), un bloqueo con curl y **Get messages**; después `docker compose stop rabbitmq`, otro bloqueo (`201`) y `docker compose start rabbitmq`. Las pruebas: `pruebas/integracion/mensajeria.test.ts`, `despachador.test.ts` y `rabbitmq.test.ts`, con PostgreSQL y RabbitMQ reales.
- **Preguntas de comprobación:**
  1. Si M2 se cae justo después de que el broker confirmó un evento y antes de `marcarPublicado`, ¿qué pasa con ese evento y qué tiene que hacer el consumidor?
  2. ¿Por qué un consumidor no puede usar el último evento para decidir si un cliente está bloqueado ahora?
  3. Con dos instancias de M2, ¿qué impide que las dos publiquen el mismo lote?
  4. Si se levanta un bloqueo y a la vez se crea otro para el mismo cliente, ¿qué garantiza que el `estadoCuenta` del último evento coincida con `obtenerEstadoCuenta`?
  5. ¿Por qué el despachador tiene su propio pool y no usa el de los pedidos HTTP?

## Tareas

### T1 — Migración de `eventos_salientes` y armado de los eventos · commit `176/T1`

- **Qué cambió:**
  - `migraciones/1796100685416_eventos-salientes.sql`: la outbox. `secuencia` (identidad) ordena la publicación, `publicado_en` en `NULL` marca los pendientes, y `intentos` y `ultimo_fallo` guardan los reintentos. Restricciones `eventos_salientes_evento_unico`, `eventos_salientes_tipo_valido` y `eventos_salientes_bloqueo_tipo_unico`, e índice parcial `eventos_salientes_pendientes`. El `Down` borra la tabla.
  - `src/mensajeria/eventos.ts`: `eventoCreado` y `eventoLevantado` arman la fila a guardar, con un `eventoId` nuevo; `sobreDe` arma el mensaje con los seis campos del sobre y `ocurridoEn` en ISO 8601 UTC. `TIPOS` y `VERSION_EVENTO`.
- **Por qué así:**
  - La restricción única por bloqueo y tipo deja en la base la garantía de un solo evento por operación (RNF-08, RNF-09.176.1), aunque el código se llame dos veces.
  - Las funciones reciben un `Pick` del bloqueo con solo los campos que van al evento. El motivo y los autores ni siquiera entran (RNF-19.176.1).
  - `sobreDe` acepta `ocurridoEn` como texto o como `Date`, porque la base lo devuelve como `Date`.
- **Cómo se conecta:** todavía nada lo usa. T2 y T3 guardan las filas desde el servicio de bloqueos, y T6 las lee y publica con `sobreDe`.
- **Tests:**
  - `pruebas/integracion/migraciones.test.ts`, bloque «eventos_salientes»: valores por defecto, secuencia creciente, `23505` por bloqueo y tipo y por `evento_id`, `23514` por tipo, el índice parcial y el `Down`. Primero en rojo (sin la tabla), después en verde.
  - `pruebas/unitarias/mensajeria/eventos.test.ts`: los `datos` de los dos tipos, `hasta` `null` y con fecha, el sobre exacto y que no salen motivo, autores ni datos del motivo. Primero en rojo (sin el módulo), después 8 de 8.
- **Para mirar con atención:** la prueba del `Down` deshace solo la última migración aplicada, que es esta porque tiene la marca de tiempo más nueva. Una migración posterior tendrá que ajustar esa prueba.

### T2 — Traba del cliente y evento en `crearBloqueo` · commit `176/T2`

- **Qué cambió:**
  - `src/clientes/repositorio.ts:trabarCliente`: `SELECT 1 … FOR NO KEY UPDATE` sobre el perfil. Devuelve si existe y no lanza.
  - `src/mensajeria/outbox.ts:guardarEvento`: el `INSERT` del evento como pendiente, con `datos` en `jsonb`.
  - `src/clientes/servicio.ts:crearBloqueo`: recibe `correlacionId` y, dentro de la función `alta` de `conIdempotencia`, traba el cliente, crea el bloqueo y guarda `eventoCreado`. `src/clientes/operaciones.ts:crearBloqueo` le pasa `request.id`.
- **Por qué así:**
  - Todo va en la transacción que ya abre `conIdempotencia`. Un `404` o un `422` lanza dentro de `alta` y el `ROLLBACK` se lleva también el evento (RNF-10.176.3). Una repetición de la clave vuelve en `repetida`, antes de `alta`, así que no guarda otro evento (RNF-09.176.1).
  - La traba va antes del `INSERT` del bloqueo para que dos operaciones de bloqueo sobre el mismo cliente se esperen (RNF-08.176.1). `trabarCliente` no lanza con un cliente sin perfil: el `404` sigue saliendo de `exigirPerfil`, como antes.
  - `request.id` es el identificador de correlación que ya valida `idCorrelacion` y que vuelve en `X-Request-Id` (RNF-14).
- **Cómo se conecta:** con la idempotencia de la spec 004 (`src/bd/idempotencia.ts`) y con la tabla de T1. La invalidación de la caché (spec 107) no cambia: sigue después del `COMMIT`.
- **Tests:**
  - `pruebas/integracion/mensajeria.test.ts` (nuevo), bloque «crearBloqueo (T2)»: la fila de un `201` con sus `datos`, `ocurrido_en` igual a `creadoEn` y la correlación de la respuesta; `hasta` `null`; un `422` y un `404` sin filas; la misma clave dos veces con una sola fila. Primero en rojo (3 fallas), después 5 de 5.
  - `pruebas/integracion/telemetria.test.ts` pasa el `correlacionId` en sus llamadas directas al servicio. Siguen en verde `clientes.test.ts`, `clientes-http.test.ts` y las pruebas HTTP (`pruebas/http`).
- **Para mirar con atención:** la traba también corre cuando el cliente no existe. No traba nada, y `exigirPerfil` da el `404` en la sentencia siguiente.

### T3 — `levantarBloqueo` en transacción, con su estado y su evento · commit `176/T3`

- **Qué cambió:**
  - `src/clientes/servicio.ts:levantarBloqueo`: recibe `correlacionId` y corre en `transaccion()`: `trabarCliente`, el `levantarBloqueo` del repositorio, `estadoTrasCambio` y `guardarEvento(eventoLevantado(…))`. La caché se invalida después del `COMMIT`, como antes. `operaciones.ts:levantarBloqueo` le pasa `request.id`.
  - `src/clientes/repositorio.ts:estadoTrasCambio`: `EXISTS` sobre los bloqueos vigentes del cliente con la misma condición `BLOQUEO_VIGENTE` de `obtenerEstadoCuenta`.
- **Por qué así:**
  - Antes era una sola sentencia en autocommit. Para que el evento quede o no quede junto con el levantamiento hace falta una transacción (RNF-10.176.3). Los rechazos del repositorio (`404`, `409`) no son errores de la base: lanzan dentro de la transacción y el `ROLLBACK` deshace la traba y nada más.
  - El estado se calcula después de la traba. En READ COMMITTED esa sentencia ve todo lo que otra operación del mismo cliente confirmó antes, y el `UPDATE` propio (RNF-08.176.1). Así un levantamiento no anuncia `ACTIVO` si otro operador acaba de crear un bloqueo.
  - `CURRENT_TIMESTAMP` es el instante de inicio de la transacción. `levantado_en` y la condición de vigencia de `estadoTrasCambio` usan el mismo instante, así que no pueden contradecirse.
- **Cómo se conecta:** con `transaccion()` de `src/bd/transaccion.ts`, la misma de las altas. El repositorio no cambió su lógica de rechazo.
- **Tests:** `pruebas/integracion/mensajeria.test.ts`, bloque «levantarBloqueo (T3)»: `ACTIVO` con `levantadoEn` igual al de la respuesta y la correlación del pedido; `BLOQUEADO` con otro vigente; `409` por ya levantado y por vencido, y `404` por bloqueo de otro cliente, sin evento. Primero en rojo (3 fallas), después en verde. Siguen en verde `clientes.test.ts`, `clientes-http.test.ts`, `estado-cuenta-invalidacion.test.ts` y las del panel `pantalla-operador.test.ts` y `pantalla-estado-cuenta.test.ts`.
- **Para mirar con atención:** el levantamiento ahora ocupa una conexión del pool durante cuatro sentencias en vez de una. Son milisegundos, y la traba solo hace esperar a otra operación de bloqueo del mismo cliente.

### T4 — Configuración y secretos de la mensajería · commit `176/T4`

- **Qué cambió:**
  - `src/config.ts`: `Config.mensajeria` (`ConfigMensajeria`: `url`, `tiempoMs`, `esperaMaxS`), leída en `cargarConfig` de `M2_RABBITMQ_URL` (regla `urlAmqp`), `M2_TIEMPO_RABBITMQ_MS` (2000, de 100 a 60 000) y `M2_RABBITMQ_ESPERA_MAX_S` (60, de 1 a 3600).
  - `src/logs.ts:secretosDeConfig`: suma la URL del broker entera y su contraseña, tal como está escrita y decodificada.
  - `ejemplo.env`: las tres variables con su comentario. La URL por defecto apunta al servicio `rabbitmq` del compose, que llega en T9.
  - `pruebas/ayudas/app.ts`: `CONFIG` suma `mensajeria` sin URL.
- **Por qué así:**
  - La URL es opcional, como la de Redis: sin ella M2 no se conecta a ningún broker y los eventos esperan en la base (RNF-06.176.1, RNF-13.176.1).
  - `urlAmqp` exige host y nunca repite el valor en su error, porque la URL puede traer la contraseña (RNF-19.176.1).
  - Se tacha también la URL completa. `amqplib` puede citarla en un error, y con la contraseña sola se vería el usuario y el host. Eso no es secreto, pero así la regla es una sola.
- **Cómo se conecta:** `construirApp` ya pasa `secretosDeConfig(config)` al logger, así que todo log de la app tacha la URL. T5 y T7 leen `config.mensajeria`.
- **Tests:**
  - `pruebas/unitarias/config.test.ts`: los valores por defecto y con todas las variables suman `mensajeria`. Bloque «mensajería con RabbitMQ»: `amqp`, `amqps` y mayúsculas, vacía como ausente, los bordes de los rangos, los rechazos (`http://`, sin host, sin esquema, fuera de rango) y que el error no repite la contraseña.
  - `pruebas/unitarias/secretos.test.ts`: la URL y su contraseña codificada y decodificada, un log que no la muestra y nada sin URL.
  - `pruebas/unitarias/ejemplo-env.test.ts`: las tres variables en `DEL_SERVICIO`.
  - Primero en rojo (21 fallas), después en verde. Todo el proyecto `unitarias`: 5430 de 5430.

### T5 — Publicador de RabbitMQ y su ayuda de prueba · commit `176/T5`

- **API de `amqplib` 2.4.0 (confirmada con Context7 y con `node_modules/amqplib/index.d.ts`):**
  - `connect(url, socketOptions)` sin `recovery` devuelve un `ChannelModel` común, sin reconexión automática. La recuperación de la 2.x es opcional (`recovery`), y no se usa: el despachador ya reintenta con su propia espera.
  - `createConfirmChannel()`; `publish(exchange, routingKey, contenido, opciones, callback)`, donde el callback recibe el `ack` (sin error) o el `nack` (con error).
  - `assertExchange(nombre, 'topic', { durable: true })`.
  - Hay que escuchar `error` en la conexión y en el canal: sin oyente, el proceso se cae.
  - `socketOptions` se copia tal cual a `net.connect`/`tls.connect`. Así pasan `timeout`, que corta un saludo que no termina, y `signal`, que destruye el socket al abortarlo, también a medio conectar. No es una opción documentada de amqplib: sale de leer `lib/connect.js` y de las opciones de `net.Socket`.
  - No necesita `@types/amqplib`: la 2.x trae sus tipos.
- **Qué cambió:**
  - `package.json`: `amqplib` `2.4.0` exacto, como fija el plan (publicada el 2026-11-16; ya hay 2.4.3, pero el plan pide la que tiene al menos dos semanas). Sin dependencias propias.
  - `src/mensajeria/rabbitmq.ts:crearPublicador`: la conexión se abre en el primer `publicar`. Abre un canal de confirmación, declara `m2.events` y publica con `persistent`, `contentType`, `messageId` y `appId`. Resuelve con el `ack`. Un plazo de `tiempoMs` cubre conectar, publicar y confirmar; al vencer, destruye la conexión. `cerrar()` aborta la conexión y rechaza lo que esté en curso. Los errores son `FalloPublicacion` con un `codigo` fijo.
  - `pruebas/ayudas/rabbitmq-real.ts`: `IMAGEN_RABBITMQ` (`rabbitmq:4.4.1-management-alpine`, fijada con `docker pull`: es la misma imagen que `4-management-alpine` hoy), `levantarRabbitmq(puerto)`, `rabbitmqctl`, `escuchar(url)` (cola exclusiva enlazada con `#`) y `brokerMudo()`.
- **Por qué así:**
  - Abortar el socket en lugar de `close()`: con un broker mudo, `close()` espera un `CloseOk` que no llega. Abortar destruye el socket en el momento (RNF-13.176.2).
  - Cada conexión tiene su `AbortController`. El aviso de `close` de una conexión vieja no descarta la nueva.
  - Los códigos fijos reemplazan el mensaje de amqplib, que puede traer la URL con la contraseña (RNF-19.176.1).
- **Cómo se conecta:** T6 lo usa desde el despachador; T7 lo crea en `construirApp` si hay `M2_RABBITMQ_URL`.
- **Tests:** `pruebas/integracion/rabbitmq.test.ts` (nuevo), con RabbitMQ en un contenedor de Testcontainers:
  - el exchange aparece recién con el primer `publicar`, topic y durable, sin colas;
  - la routing key, `deliveryMode` 2, `contentType`, `messageId` y `appId`, y el cuerpo igual al sobre;
  - con el contenedor detenido rechaza `sin-conexion` sin la contraseña y, con otro contenedor en el mismo puerto, el siguiente `publicar` reconecta solo;
  - después de `cerrar()`, `canal-cerrado`;
  - contra el broker mudo, `tiempo-agotado` entre `tiempoMs` y `tiempoMs` + 500 ms;
  - `cerrar()` en medio de un `publicar` lo rechaza con `canal-cerrado` en menos de 500 ms.
  - Primero en rojo (sin el módulo), después 6 de 6, dos veces.
- **Para mirar con atención:**
  - `sin-confirmacion` (un `nack`) no tiene prueba: RabbitMQ solo lo manda ante un error interno, y provocarlo no es práctico.
  - El exchange se declara en cada conexión nueva. Si un consumidor lo declaró antes con otros parámetros, la declaración falla y la publicación sale como `sin-conexion`.

### T6 — Despachador · commit `176/T6`

- **Qué cambió:**
  - `src/bd/pool.ts`: `OpcionesPool` con `maximo` opcional. `PoolBd` y `crearPool` lo usan como `max`; sin él, siguen las 10.
  - `src/mensajeria/outbox.ts`: `pendientes` (por `secuencia`, con el índice parcial), `marcarPublicado` (`publicado_en` y un intento más), `marcarFallo` (un intento más y el código) y `contarPendientes`.
  - `src/mensajeria/despachador.ts`:
    - `crearDespachador({ bd, publicador, log, esperaMaxS, intervaloMs })` devuelve `iniciar()` y `detener()`.
    - `esperaTrasFallo(fallos, maxS)` es pura.
    - `CANDADO_M2_EVENTOS` es el identificador del candado de transacción.
- **Cómo funciona un ciclo (`ciclo`):**
  1. Abre una transacción en el pool propio y prueba `pg_try_advisory_xact_lock`. Si otra instancia lo tiene, el resultado es `ocupado` (RNF-08.176.2).
  2. Lee hasta 50 pendientes y publica uno por uno. Marca cada confirmado.
  3. Ante el primer fallo, marca ese evento y corta el lote (RNF-10.176.6).
  4. Al apagarse, sale con `detenido` sin marcar nada.
- **Qué pasa después de cada ciclo (`correr`):**
  - `hay-mas`: otro ciclo enseguida.
  - `al-dia` u `ocupado`: otro ciclo a `intervaloMs` (1 s).
  - Un fallo, del broker o de la base: suma uno a `fallos`, escribe un aviso con `pendientes`, `motivo` y `reintentoEnS`, y espera `esperaTrasFallo`.
- **Por qué así:**
  - El pool propio de una conexión evita que una transacción abierta mientras se espera al broker le quite una conexión a los pedidos HTTP (RNF-13.176.1). Lo cierra `detener()`.
  - La marca va en la misma transacción que leyó el lote. Si la base no llega a confirmarla, el evento vuelve a salir con el mismo `eventoId` (RNF-10.176.8, «al menos una vez»).
  - `detener()` cierra primero el publicador, que corta la publicación en curso, después espera el ciclo, que solo tiene que confirmar, y por último cierra el pool. No depende de `tiempoMs` (RNF-13.176.2).
  - **Diferencia con el plan:** la nota del plan dice que al apagarse «la transacción se deshace», pero su pseudocódigo devuelve `detenido` desde dentro de la transacción, que entonces confirma. Se siguió el pseudocódigo: confirma las marcas de los eventos ya confirmados por el broker en ese lote, así salen menos repetidos en el próximo arranque. El evento en curso queda pendiente igual, que es lo que pide la spec.
  - Los temporizadores llevan `unref()`: el despachador no mantiene vivo el proceso por su cuenta.
  - El motivo de un fallo de la base es `base-no-disponible`, también un código fijo.
- **Cómo se conecta:** con `transaccion()` de `src/bd/transaccion.ts`, que da el tope de tiempo a cada sentencia, y con el publicador de T5. T7 lo crea en la app y lo arranca y detiene en `arranque.ts`.
- **Tests:**
  - `pruebas/unitarias/bd.test.ts`: `maximo` 1 da `max` 1 y sin él sigue en 10. Primero en rojo.
  - `pruebas/unitarias/mensajeria/despachador.test.ts`: `esperaTrasFallo` da 1, 2, 4, 8, llega al tope y se queda ahí. Primero en rojo (sin el módulo).
  - `pruebas/integracion/despachador.test.ts` (nuevo, broker real): orden y marca, sin volver a publicar; 60 eventos en dos lotes; sin publicador, un solo aviso y nada más; aviso de pendientes al iniciar y ninguno sin pendientes; broker detenido, con el lote cortado, el código fijo, avisos sin cliente ni contraseña, y todos en orden al volver; `detener()` con el broker mudo y `tiempoMs` 30 000 en menos de 1 s, sin fallo, y otro despachador lo publica; `detener()` dos veces. Se escribió antes que el código, pero la primera corrida fue con el código ya escrito: 8 de 8.
- **Para mirar con atención:** el ciclo mantiene una transacción abierta mientras espera al broker, como mucho `tiempoMs` por evento. Es en la conexión propia, pero cuenta como una sesión más de la base.

### T7 — Despachador en la app y en el arranque · commit `176/T7`

- **Qué cambió:**
  - `src/app.ts:construirApp`:
    - crea el publicador si hay `M2_RABBITMQ_URL`, el pool propio de una conexión (`crearPool` con `maximo: 1`) y el despachador, con el logger de la app;
    - lo decora como `app.despachador`;
    - lo detiene en un `onClose`.
  - `src/arranque.ts`:
    - `arrancar` llama a `app.despachador.iniciar()` después de `listen`, sin esperarlo;
    - `detenerEnOrden` lo detiene apenas empieza la parada. El `onClose` de `app.close()` vuelve a pedirlo, y es la misma parada. Las dos van antes de `pool.end()`.
  - `src/mensajeria/despachador.ts:iniciar`:
    - sin publicador y sin pendientes, la línea es de nivel `info`; con pendientes, `warn`;
    - en ese caso cierra su pool enseguida, porque ya no lo va a usar.
- **Por qué así:**
  - Crear el despachador en la app y no en el arranque deja que las pruebas lo usen con `crearApp` y que `app.close()` lo detenga siempre. El pool no se conecta hasta la primera consulta, así que una app que no lo inicia no abre nada.
  - Ni el arranque ni ningún pedido espera al broker (RNF-13.176.1). La parada no espera la confirmación en curso (RNF-13.176.2). `/health` no cambió (RNF-14.176.2).
  - **Ajuste sobre el plan, para que lo revise el grupo:** sin `M2_RABBITMQ_URL` y sin pendientes, el aviso de arranque sale como `info`. Es una configuración válida, como sin Redis, y las pruebas de parada exigen cero líneas `warn` en un arranque normal. Con eventos pendientes es `warn`, como pide RNF-14.176.1. La línea dice siempre `M2_RABBITMQ_URL`, que es el aviso de la spec (Casos límite).
  - Sin broker, el pool propio se cierra después de contar. Así no deja una sesión abierta en la base, que las pruebas de parada cuentan.
- **Cómo se conecta:** con `prepararParada` y `detenerEnOrden` (RNF-04.5) y con el logger de la app, que tacha la URL del broker (T4).
- **Tests:**
  - `pruebas/integracion/mensajeria.test.ts`, bloque «con el despachador en la app (T7)», con RabbitMQ real:
    - bloqueo y levantamiento por HTTP llegan en orden con la correlación de cada pedido, y quedan marcados;
    - con el broker detenido, `201`, `200` y `/health` `200`, y al volver salen los pendientes;
    - sin URL, el bloqueo funciona, queda pendiente y el log nombra `M2_RABBITMQ_URL`;
    - con el broker mudo y el pool de los pedidos en una conexión, un `POST` responde en menos de 500 ms mientras el despachador espera.
  - `pruebas/integracion/parada.test.ts`: con un evento pendiente, el broker mudo y `M2_TIEMPO_RABBITMQ_MS` en 30 000, la parada sale con 0 en menos de 1 s y el evento queda pendiente sin fallo.
  - Siguen en verde `arranque.test.ts`, `salud.test.ts` y `despachador.test.ts` (148 en los cinco archivos) y todo el proyecto `unitarias` (5435).
  - Las pruebas nuevas se escribieron antes del cableado, pero no se corrieron en rojo por separado. Sin `app.despachador` fallaban por construcción.

### T8 — Concurrencia, dos instancias y privacidad · commit `176/T8`

- **Qué cambió:** solo pruebas, en `pruebas/integracion/mensajeria.test.ts`, bloque «concurrencia, dos instancias y privacidad (T8)». El código de T2, T3 y T6 pasó todas sin arreglos.
- **Qué comprueba:**
  - **Concurrencia (RNF-08.176.1):** 20 rondas, cada una con un cliente nuevo y su B1, de un levantamiento de B1 y un alta de B2 a la vez.
    - El último `estadoCuenta` por `secuencia` es el de `obtenerEstadoCuenta`, que siempre es `BLOQUEADO` porque B2 queda vigente.
    - El `bloqueo.levantado` dice `BLOQUEADO` si el alta de B2 se confirmó antes, y `ACTIVO` si se confirmó después.
  - **Dos instancias (RNF-08.176.2, RNF-10.176.6):** dos despachadores con su pool y su publicador sobre la misma base y el mismo broker, con 100 eventos de cinco clientes. Llegan 100 `eventoId` distintos, ninguno repetido un segundo después, y los de cada cliente en el orden en que se guardaron.
  - **Privacidad (RNF-19.176.1):**
    - el cuerpo y las propiedades de los mensajes no tienen los motivos centinela, el `sub` del operador ni los campos `motivo`, `creadoPor` o `levantadoPor`;
    - con una contraseña equivocada en `M2_RABBITMQ_URL`, el despachador registra el fallo y el log no tiene esa contraseña.
- **Por qué así:** la concurrencia y las dos instancias se garantizan en la base, con la traba del cliente y el candado de transacción. Por eso se prueban con la base y el broker reales y muchas repeticiones, no con dobles.
- **Para mirar con atención:**
  - La prueba de privacidad cierra la primera app antes de abrir la de la contraseña equivocada. Si no, el despachador con la contraseña buena publica el evento primero y no hay fallo que registrar. Fue el único ajuste: la primera corrida de esa prueba falló por eso, no por el código.
  - La base es la misma para todo el archivo, así que cada prueba filtra los mensajes de sus clientes: el despachador también publica lo que dejaron las anteriores.
  - `mensajeria.test.ts`, `rabbitmq.test.ts` y `despachador.test.ts` están en `pruebas/integracion/`, dentro del proyecto `integracion` de `npm test`. Cada uno levanta su RabbitMQ en `beforeAll`.

### T9 — Compose, catálogo y cierre · commit `176/T9`

- **Qué cambió:**
  - `docker-compose.yml` suma el servicio `rabbitmq`, sin perfil, y el volumen `datos-rabbitmq`:
    - imagen `rabbitmq:4.4.1-management-alpine`, la misma `IMAGEN_RABBITMQ` de las pruebas;
    - `hostname: rabbitmq`, porque el nodo guarda sus datos bajo su nombre de host y, sin uno fijo, el volumen no serviría al recrear el contenedor;
    - AMQP (`5672`) y la consola (`15672`) publicados solo en `127.0.0.1`;
    - `RABBITMQ_DEFAULT_USER` y `RABBITMQ_DEFAULT_PASS` desde `${RABBITMQ_USUARIO:-m2}` y `${RABBITMQ_CLAVE:-m2-contrasena-de-desarrollo}`;
    - `healthcheck` con `rabbitmq-diagnostics -q ping`.
  - `m2` no depende de `rabbitmq` y recibe `M2_RABBITMQ_URL` por `ejemplo.env` (T4).
  - `docs/catalogo-eventos.md` (nuevo): el exchange, las routing keys, las propiedades de los mensajes, el sobre, los `datos` de cada tipo con un ejemplo JSON, lo que no genera evento y cómo suscribirse. Arranca con el aviso de que los eventos no reemplazan a `obtenerEstadoCuenta` para autorizar.
  - `docs/probar-m2.md`, sección 11 «Eventos de bloqueo en RabbitMQ»: ver los eventos en una cola enlazada desde la consola, y qué pasa con el broker detenido.
- **Por qué así:**
  - El servicio no lee `ejemplo.env`, como Keycloak: el archivo tiene variables de M2 que no le corresponden, y la prueba del secreto de servicio exige que solo `bd`, `m6` y `panel`, además de `m2`, lo carguen. La contraseña por defecto se repite en la URL de `ejemplo.env`, y una prueba comprueba que coinciden.
  - Sin perfil: el broker es parte del entorno normal de M2. Como `m2` no depende de él, `docker compose up` con el broker caído sigue levantando M2 (RNF-13.176.1).
- **Cómo se conecta:** con `M2_RABBITMQ_URL` de T4 y el despachador de T6 y T7.
- **Tests:**
  - `pruebas/unitarias/consistencia.test.ts`:
    - `rabbitmq` en la lista de servicios y entre los que no tienen perfil, y `datos-rabbitmq` entre los volúmenes;
    - un bloque nuevo: imagen igual a `IMAGEN_RABBITMQ`, nombre de host y volumen, puertos solo en `127.0.0.1`, el `healthcheck`, credenciales por variables y sin `ejemplo.env`, que la URL de `ejemplo.env` use las credenciales por defecto del servicio, y que `m2` no dependa de `rabbitmq`.
    - Se corrieron en rojo antes de tocar el compose: fallaron 9.
  - `npm test` completo en verde (194 archivos, 6430 pruebas), y también lint, build, `npm run contrato:test` (181 comprobaciones, 3660 casos generados) y `spec-check`. `git diff origin/main --stat` no toca `contrato/`.
  - A mano, con `docker compose up -d --build --wait` (los cuatro servicios sanos) y siguiendo la sección 11 de `probar-m2.md`, con la API de la consola en vez de los clics:
    - un bloqueo y su levantamiento hechos con curl llegaron a `prueba-bloqueos`, con `app_id` `M2`, `message_id` igual al `eventoId`, `delivery_mode` 2 y `correlacionId` igual al `X-Request-Id` de cada respuesta. El levantamiento dijo `BLOQUEADO` porque al cliente le quedaba otro bloqueo vigente;
    - con `docker compose stop rabbitmq`, el bloqueo respondió `201`, `/health` `200`, la fila quedó pendiente con `sin-conexion` y el log mostró los avisos con esperas de 1, 2 y 4 s. Con `docker compose start rabbitmq`, el evento salió en unos 9 s y llegó a la cola, que siguió enlazada gracias al volumen.
- **Para mirar con atención:**
  - RabbitMQ 4 no acepta colas no durables compartidas (`transient_nonexcl_queues` está deprecado). Una cola creada desde la consola es durable por defecto. La guía y el catálogo lo avisan.
  - La consola tarda unos segundos en actualizar la cantidad de mensajes de una cola: un `0` justo después de publicar no quiere decir que no llegó.

### Correcciones tras la revisión independiente · commit `176/T6`

La revisión de validación (subagente `reviewer`) aprobó la rama sin hallazgos bloqueantes. Estos menores se corrigieron antes de `176/V`:

- **Qué cambió:**
  - `src/mensajeria/rabbitmq.ts:publicar`: un error de amqplib que no pasa por el callback de confirmación (por ejemplo, `publish` sobre un canal ya cerrado, que lanza en el momento) ahora descarta la conexión y rechaza con `sin-conexion`. Antes salía el error crudo: el despachador lo registraba como `base-no-disponible`, y su mensaje podía traer la URL.
  - `src/mensajeria/despachador.ts:iniciar`: si no puede contar los pendientes al arrancar, avisa «No se pudieron contar los eventos de bloqueo pendientes» con `motivo: base-no-disponible`. Antes decía «Hay eventos de bloqueo sin publicar» con `pendientes` indefinido, aunque no hubiera ninguno.
  - `docs/catalogo-eventos.md`: el orden por cliente es el de llegada, no el de `ocurridoEn`. `levantado_en` y `creado_en` toman la hora del inicio de la transacción, antes de esperar la traba del cliente.
- **Tests:**
  - `pruebas/unitarias/mensajeria/rabbitmq.test.ts` (nuevo): con amqplib reemplazado por un doble, un `publish` que lanza da `sin-conexion`, sin la contraseña de la URL, y la publicación siguiente vuelve a conectar. En rojo antes del cambio: salía el error crudo con la contraseña.
  - `pruebas/unitarias/mensajeria/despachador.test.ts`: `iniciar` con la base caída da un solo aviso, el nuevo. En rojo antes del cambio.
  - `pruebas/integracion/despachador.test.ts`: con un puerto que rechaza conexiones y `esperaMaxS` 60, los avisos dicen `reintentoEnS` 1, 2 y 4, y hay tantos avisos como `intentos` en la fila (RNF-09.176.2 y RNF-14.176.1 cableados, no solo `esperaTrasFallo`). Se comprobó que falla con la espera rota a propósito (daba 1, 1, 1).
  - `pruebas/integracion/mensajeria.test.ts`: `appConMensajeria` cierra cada app al terminar su prueba. Antes, los despachadores de las pruebas T7 seguían corriendo, y la prueba de dos despachadores corría con más instancias. Sus aserciones valían igual.
- **Lo que quedó sin cambiar, a propósito:**
  - La segunda mitad de RNF-10.176.8 (si la marca no llega a confirmarse, el evento vuelve a salir) se prueba solo de forma indirecta, con la prueba de `detener()`: el evento queda pendiente y otro despachador lo publica. La garantía es estructural: la marca y el candado van en la misma transacción.
  - La nota de `plan.md` sobre el apagado («la transacción se deshace») no coincide con lo hecho en T6, que siguió el pseudocódigo. Corregirla toca el plan, que va en una rama `spec/`, no acá.

### Correcciones de la revisión de la PR #188 (CI y Codacy) · commit `176/T3`

El primer CI de #188 falló en el job `keycloak`, y Codacy dejó cinco hilos. Los cinco eran reales.

- **Qué cambió:**
  - **Puertos del broker (falla de CI, introducida en T9).** `docker-compose.yml` publicaba `127.0.0.1:5672` y `15672` fijos. El job `keycloak` corre `keycloak:test` (proyecto `m2-keycloak`, que queda arriba) y después `front:keycloak` (proyecto `m2-front-keycloak`), y el segundo no arrancaba: «Bind for 127.0.0.1:5672 failed: port is already allocated».
    - Ahora son `${RABBITMQ_PUERTO:-5672}` y `${RABBITMQ_PUERTO_CONSOLA:-15672}`, como `M2_PUERTO` o `KEYCLOAK_PUERTO`.
    - Cada entorno de prueba con su propio proyecto de compose fija los suyos: `pruebas/keycloak/ayudas/entorno.ts` (18672 y 18673), `pruebas/front-keycloak/entorno.ts` (28672 y 28673) y `pruebas/distribuida/ayudas/entorno.ts` (18674 y 18675).
  - **Instante del levantamiento (Codacy, riesgo alto, introducido en T3).** `src/clientes/repositorio.ts:levantarBloqueo` y `estadoTrasCambio` miden la vigencia y guardan `levantado_en` con `statement_timestamp()` en lugar de `CURRENT_TIMESTAMP`.
    - Desde T3 el levantamiento corre en una transacción que primero espera la traba del cliente. `CURRENT_TIMESTAMP` es el inicio de la transacción, anterior a esa espera. Un bloqueo que vencía mientras se esperaba se levantaba con `200` en lugar de `409`, y su `levantadoEn` podía quedar antes que el `creadoEn` de la operación que se confirmó primero.
    - `statement_timestamp()` es el inicio de la sentencia, posterior a la traba. `crearBloqueo` ya usaba `clock_timestamp()`. Con eso, por cliente, `ocurridoEn` crece en el orden de la outbox, y el catálogo lo dice.
    - `obtenerEstadoCuenta` y el historial siguen con `CURRENT_TIMESTAMP`: son una sola sentencia, o una transacción que necesita un único instante.
  - **URL de RabbitMQ (Codacy).** `src/config.ts:urlAmqp` rechaza un usuario o una contraseña con un `%` que no sea un escape `%XX` de un carácter ASCII. amqplib los decodifica con `unescape()`: `%zz` o una `ñ` no llegarían como se escribieron, y cada conexión fallaría con un `sin-conexion` que no explica la causa.
  - **La URL del broker en otros contenedores (Codacy).** `bd`, `m6` y `panel` cargan `ejemplo.env`. Ahora dejan `M2_RABBITMQ_URL` vacía en su `environment`, como ya hacían con `M2_SECRETO_SERVICIO` (RNF-19.176.1).
  - **Plazo del publicador (Codacy).** `src/mensajeria/rabbitmq.ts:publicar` guarda el control de la conexión que usa. Al vencer su plazo, o ante un error de amqplib, descarta solo esa conexión, y no la que esté en uso en ese momento, que puede ser una más nueva.
  - **`docs/catalogo-eventos.md`.** Una línea en blanco antes de la lista (Codacy), y el orden de `ocurridoEn` por cliente.
- **Tests:**
  - `pruebas/unitarias/consistencia.test.ts`:
    - puertos del broker por variables;
    - los tres entornos de prueba con puertos de RabbitMQ propios y distintos de los por defecto;
    - `M2_RABBITMQ_URL` vacía en `bd`, `m6` y `panel`.
  - `pruebas/unitarias/config.test.ts`: acepta un `%40` en la contraseña, y rechaza `%zz`, un `%` suelto, `%C3%B1` y una `ñ` escrita tal cual.
  - `pruebas/unitarias/mensajeria/rabbitmq.test.ts`: el plazo vencido de una publicación no aborta la conexión que abrió otra publicación después.
  - `pruebas/integracion/mensajeria.test.ts`:
    - con la traba del cliente tomada por otra transacción hasta después del `hasta`, el levantamiento da `409` y no deja evento;
    - en las 20 rondas de T8, `ocurridoEn` crece por cliente en el orden de `secuencia`.
  - En rojo antes de cada cambio, salvo la del orden de `ocurridoEn`: en 20 rondas no se dio la carrera, así que queda como resguardo. La del vencimiento durante la espera dio `200` en lugar de `409`.
  - A mano: `npm run keycloak:test` y después `npm run front:keycloak`, en ese orden, como el job de CI: 28 y 7 pruebas en verde.
