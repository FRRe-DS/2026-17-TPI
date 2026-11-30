# Plan — Spec 176 Eventos de bloqueo con RabbitMQ

## Resumen
`crearBloqueo` y `levantarBloqueo` guardan su evento en una tabla nueva, `eventos_salientes` (la outbox), dentro de la misma transacción que el bloqueo. Antes de cambiar nada, traban la fila del cliente, así que dos operaciones de bloqueo sobre el mismo cliente se esperan (RNF-08.176.1).

Un despachador dentro de M2 lee los pendientes en orden y los publica en el exchange `m2.events` de RabbitMQ con un canal de confirmación, y marca cada uno con `publicado_en`. Una sola instancia publica a la vez, gracias a un candado de PostgreSQL (RNF-08.176.2). Si el broker falla, espera y vuelve a intentar. El despachador usa su propia conexión a la base, así que nunca le quita una a los pedidos HTTP, y al apagarse no espera la confirmación en curso (RNF-13.176.1, RNF-13.176.2).

El contrato HTTP, sus respuestas y `/health` no cambian. Se agrega la dependencia `amqplib`, aprobada en la spec.

## Estructura
| Archivo | Qué hace | Requisitos |
|---|---|---|
| `migraciones/<ts>_eventos-salientes.sql` (nuevo) | La tabla `eventos_salientes`, con sus restricciones e índices (ver Datos) | RNF-10.176.1, RNF-10.176.2, RNF-10.176.8, RNF-08.176.1, RNF-09.176.1 |
| `src/mensajeria/eventos.ts` (nuevo, puro) | `eventoCreado(bloqueo, clienteId, correlacionId)` y `eventoLevantado(bloqueo, clienteId, estadoCuenta, correlacionId)` arman la fila a guardar. `sobreDe(fila)` arma el mensaje: `{ eventoId, tipoEvento, versionEvento: 1, ocurridoEn, correlacionId, datos }`. `TIPOS = ['bloqueo.creado', 'bloqueo.levantado']`. No reciben el motivo ni el operador, así que no pueden filtrarlos | RNF-10.176.1, RNF-10.176.2, RNF-10.176.5, RNF-19.176.1 |
| `src/mensajeria/outbox.ts` (nuevo) | `guardarEvento(consultar, fila)`: un `INSERT` dentro de la transacción del llamador. `pendientes(consultar, limite)`, `marcarPublicado(consultar, secuencia)`, `marcarFallo(consultar, secuencia, motivo)` y `contarPendientes(consultar)` | RNF-10.176.1 a 3, RNF-10.176.8, RNF-14.176.1 |
| `src/mensajeria/rabbitmq.ts` (nuevo) | `crearPublicador({ url, tiempoMs })` devuelve `{ publicar(sobre), cerrar() }`. Se conecta recién al primer `publicar`, abre un canal de confirmación, declara el exchange topic durable `m2.events` (sin colas) y publica con `persistent`, `contentType`, `messageId` y `appId`. Resuelve solo con la confirmación del broker y, si no llega en `tiempoMs`, cierra la conexión y rechaza. `cerrar()` cierra la conexión en el momento y rechaza la publicación en curso con `canal-cerrado`, sin esperar su confirmación. Escucha `error` y `close` de la conexión y del canal para que un corte no tire el proceso, y la próxima publicación vuelve a conectar | RNF-10.176.4, RNF-10.176.7, RNF-13.176.2 |
| `src/mensajeria/despachador.ts` (nuevo) | `crearDespachador({ bd, publicador?, log, esperaMaxS })` devuelve `{ iniciar(), detener() }`. `bd` es un pool propio de una sola conexión, distinto del de los pedidos HTTP. El ciclo, las esperas y el apagado están en Lógica. `esperaTrasFallo(fallos, maxS)` es pura | RNF-10.176.4, RNF-10.176.6, RNF-09.176.2, RNF-08.176.2, RNF-13.176.1, RNF-13.176.2, RNF-14.176.1 |
| `src/bd/pool.ts` | `PoolBd` y `crearPool` aceptan un `maximo` opcional de conexiones; sin él, siguen las 10 de hoy | RNF-13.176.1 |
| `src/clientes/repositorio.ts` | `trabarCliente(consultar, clienteId)`: `SELECT 1 FROM clientes WHERE cliente_id = $1 FOR NO KEY UPDATE` (ver Datos). Devuelve si existe. `estadoTrasCambio(consultar, clienteId)`: `ACTIVO` o `BLOQUEADO`, con la misma condición `BLOQUEO_VIGENTE` que `obtenerEstadoCuenta` | RNF-08.176.1, RNF-10.176.2 |
| `src/clientes/servicio.ts` | `crearBloqueo` recibe `correlacionId`. Dentro de la función `alta` de `conIdempotencia`: `trabarCliente`, el `crearBloqueo` del repositorio y `guardarEvento(eventoCreado(…))`. `levantarBloqueo` pasa a una transacción con `trabarCliente`, el `levantarBloqueo` del repositorio, `estadoTrasCambio` y `guardarEvento(eventoLevantado(…))`. La invalidación de la caché sigue igual, después del `COMMIT` | RNF-10.176.1, RNF-10.176.2, RNF-10.176.3, RNF-09.176.1, RNF-08.176.1 |
| `src/clientes/operaciones.ts` | `crearBloqueo` y `levantarBloqueo` pasan `request.id`, el identificador de correlación (RNF-14), como `correlacionId` | RNF-10.176.5 |
| `src/config.ts` | `mensajeria: { url?, tiempoMs, esperaMaxS }`, leído de `M2_RABBITMQ_URL` (opcional, solo `amqp://` o `amqps://`), `M2_TIEMPO_RABBITMQ_MS` (por defecto 2000, entero de 100 a 60 000) y `M2_RABBITMQ_ESPERA_MAX_S` (por defecto 60, entero de 1 a 3600) | RNF-06.176.1 |
| `src/logs.ts` | `secretosDeConfig` suma la contraseña y la URL completa de `M2_RABBITMQ_URL`, para que ningún log las muestre | RNF-19.176.1 |
| `src/app.ts`, `src/arranque.ts` | `app.ts` crea el publicador (si hay URL), el pool de una conexión del despachador y el despachador, y los decora en la app. `arranque.ts` llama a `despachador.iniciar()` después de `listen`, sin esperar al broker. En `detenerEnOrden`, `despachador.detener()` va antes de `pool.end()`, y cierra su propio pool | RNF-13.176.1, RNF-13.176.2, RNF-14.176.1 |
| `docker-compose.yml`, `ejemplo.env` | El servicio `rabbitmq` (ver Integraciones), y `M2_RABBITMQ_URL` en `ejemplo.env` con credenciales de desarrollo. `m2` no depende de `rabbitmq`: arranca igual si no está | RNF-04.176.1, RNF-06.176.1 |
| `package.json` | `amqplib` con versión exacta, `2.4.0`, publicada el 2026-11-16. No necesita `@types/amqplib`, porque la 2.x trae sus tipos | RNF-10.176.4 |
| `docs/catalogo-eventos.md` (nuevo) | El catálogo (ver Documentación) | RNF-03.176.1 |
| `pruebas/ayudas/rabbitmq-real.ts` (nuevo) | `levantarRabbitmq()` con `GenericContainer`, como `redis-real.ts`, y `escuchar(url)`: una cola exclusiva enlazada a `m2.events` con `#`, que junta los mensajes | RNF-07.176.1 |

`src/salud.ts` no cambia (RNF-14.176.2).

## Contrato
No se agrega ni cambia ninguna operación. `crearBloqueo` y `levantarBloqueo` responden lo mismo que hoy, también en los errores: el `404` de un cliente que no existe sigue saliendo del mismo lugar, porque `trabarCliente` no lanza si no lo encuentra. `npm run contrato:test` lo comprueba sin cambios.

## Datos
### Tabla `eventos_salientes`
```sql
CREATE TABLE eventos_salientes (
  secuencia bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,   -- el orden de publicación
  evento_id uuid NOT NULL CONSTRAINT eventos_salientes_evento_unico UNIQUE,
  tipo_evento text NOT NULL CONSTRAINT eventos_salientes_tipo_valido
    CHECK (tipo_evento IN ('bloqueo.creado', 'bloqueo.levantado')),
  version_evento smallint NOT NULL DEFAULT 1,
  cliente_id uuid NOT NULL,          -- sin clave foránea: el evento es traza y sobrevive al perfil
  bloqueo_id uuid NOT NULL,
  ocurrido_en timestamptz NOT NULL,
  correlacion_id text NOT NULL,
  datos jsonb NOT NULL,
  publicado_en timestamptz,          -- NULL mientras está pendiente (RNF-10.176.8)
  intentos integer NOT NULL DEFAULT 0,
  ultimo_fallo text,                 -- un código fijo, nunca el mensaje del error (RNF-19)
  -- Un solo evento por bloqueo y tipo, también con reintentos o pedidos a la vez (RNF-08, RNF-09)
  CONSTRAINT eventos_salientes_bloqueo_tipo_unico UNIQUE (bloqueo_id, tipo_evento)
);
CREATE INDEX eventos_salientes_pendientes ON eventos_salientes (secuencia) WHERE publicado_en IS NULL;
```
El `Down` hace `DROP TABLE eventos_salientes`. La prueba de migraciones que ya existe la recorre en los dos sentidos.

### Por qué así
- **Una restricción única por bloqueo y tipo.** El alta guarda un solo `bloqueo.creado` aunque algo llame dos veces, y el levantamiento ya no puede pasar dos veces (RF-2.6.3.1). La garantía queda en la base (constitución, punto 5).
- **`secuencia` en lugar de `ocurrido_en` para ordenar.** Dos operaciones pueden tener el mismo instante. Con la fila del cliente trabada, las operaciones de un cliente insertan y confirman en orden, así que su `secuencia` sigue el orden de confirmación (RNF-10.176.6). Entre clientes distintos el orden no importa.
- **`FOR NO KEY UPDATE` y no `FOR UPDATE`.** Dos operaciones de bloqueo sobre el mismo cliente se esperan, pero un alta de dirección o de calificación, que solo comprueba la clave foránea (`FOR KEY SHARE`), no espera. Así se traba lo mínimo.
- **Los publicados se conservan,** con `publicado_en`, como traza (spec, Fuera de alcance). Son dos filas por bloqueo, y no hace falta purgarlos para el TPI.

### Cambio en las transacciones
- `crearBloqueo` ya corre en la transacción de `conIdempotencia`. Se le suma la traba del cliente al principio de `alta`, después de reservar la clave, y el `INSERT` del evento al final. Una repetición con la misma clave vuelve antes de `alta` (`repetida`), así que no guarda un evento nuevo (RNF-09.176.1).
- `levantarBloqueo` hoy es una sola sentencia sin transacción. Pasa a `transaccion()`, con la traba, el `UPDATE` de siempre, el estado y el evento. Si el `UPDATE` no cambia nada, lanza el `404` o el `409` de siempre, y el `ROLLBACK` descarta todo (RNF-10.176.3).

## Lógica
### Estado después del cambio
```
crearBloqueo (dentro de alta):
  trabarCliente(c)                       # espera a otra operación de bloqueo de c, si la hay
  b = repositorio.crearBloqueo(...)      # 404 o 422 como hoy: lanza y se deshace todo
  guardarEvento(eventoCreado(b, c, correlacionId))      # estadoCuenta: 'BLOQUEADO' (b está vigente)

levantarBloqueo (transaccion):
  trabarCliente(c)
  b = repositorio.levantarBloqueo(...)   # 404 o 409 como hoy
  estado = estadoTrasCambio(c)           # la sentencia ve lo confirmado antes de la traba, y el UPDATE propio
  guardarEvento(eventoLevantado(b, c, estado, correlacionId))
```
En READ COMMITTED, cada sentencia ve lo confirmado hasta que empieza. Como `estadoTrasCambio` corre después de conseguir la traba, ve todas las operaciones de ese cliente que se confirmaron antes (RNF-08.176.1).

**Cómo quedan los `datos`:**
- `ocurridoEn` es `b.creadoEn` o `b.levantadoEn`.
- `bloqueo.creado` lleva `{ clienteId, bloqueoId, hasta, estadoCuenta }`, con `hasta` en ISO 8601 UTC o `null`.
- `bloqueo.levantado` lleva `{ clienteId, bloqueoId, levantadoEn, estadoCuenta }`.

### Despachador
```
estado: fallos = 0, temporizador, cicloEnCurso, deteniendo = false
iniciar():
  si no hay publicador: log.warn('Sin M2_RABBITMQ_URL: los eventos quedan pendientes', { pendientes }) y no programa nada
  si hay pendientes al arrancar: log.warn({ pendientes }, 'Hay eventos sin publicar')        # RNF-14.176.1
  programar(0)

ciclo():                                # corre en el pool propio de una conexión (bd), nunca en el de los pedidos HTTP
  transaccion(bd):
    si not pg_try_advisory_xact_lock(CANDADO_M2_EVENTOS): return 'ocupado'     # otra instancia publica (RNF-08.176.2)
    lote = pendientes(LOTE = 50)          # ORDER BY secuencia, solo publicado_en IS NULL
    para e en lote, en orden:
      si deteniendo: return 'detenido'                                   # no empieza otro evento al apagarse
      try   publicador.publicar(sobreDe(e)); marcarPublicado(e.secuencia)
      catch si deteniendo: return 'detenido'                             # cerrar() cortó la publicación: no es un fallo
            marcarFallo(e.secuencia, codigo(error)); return 'fallo'     # corta el lote: nada sale antes que e
    return lote.length == LOTE ? 'hay-mas' : 'al-dia'

después de cada ciclo:
  'detenido'         → no programa nada
  'hay-mas'          → fallos = 0; programar(0)
  'al-dia', 'ocupado' → fallos = 0; programar(INTERVALO = 1 s)
  'fallo' o un error de la base → fallos += 1;
       log.warn({ pendientes, motivo }, 'No se pudo publicar un evento');   # uno por espera (RNF-14.176.1)
       programar(esperaTrasFallo(fallos, esperaMaxS))

esperaTrasFallo(fallos, maxS) = min(2^(fallos-1), maxS) segundos       # 1, 2, 4, … hasta el tope (RNF-09.176.2)

detener():
  deteniendo = true; cancela el temporizador
  publicador.cerrar()                    # corta en el momento la publicación en curso, sin esperar su confirmación
  espera el ciclo en curso               # ya no espera al broker: solo el ROLLBACK, acotado por tiempoBdMs
  bd.end()
```
- **El candado** es `pg_try_advisory_xact_lock` de transacción: se libera solo con el `COMMIT` o el `ROLLBACK`, y una instancia que se cae no lo deja tomado. La otra instancia no espera: prueba de nuevo en el próximo ciclo.
- **Un evento publicado** cuya marca no llega a confirmarse (por ejemplo, si se corta la base) se vuelve a publicar con el mismo `eventoId`. Es la entrega «al menos una vez» de la spec.
- **El motivo de un fallo** es un código fijo (`sin-conexion`, `sin-confirmacion`, `tiempo-agotado`, `canal-cerrado`), nunca el mensaje de `amqplib`, que podría traer la URL (RNF-19.176.1).
- **Al apagarse,** el evento que estaba saliendo queda pendiente (la transacción se deshace) y sale en el próximo arranque, con el mismo `eventoId`. Si el broker ya lo había recibido, el consumidor lo descarta por repetido. Así `detener()` no depende de `tiempoMs`, que puede llegar a 60 s, y el apagado entra en los 8 s de `CORTE_MS` (RNF-04.5, RNF-13.176.2).
- **El primer intento de un evento nuevo** sale en el próximo ciclo, como mucho a 1 s del `COMMIT`. El pedido HTTP nunca espera al broker (RNF-13.176.1).
- **Con el broker caído durante horas,** la espera queda en el tope (60 s) y no crece más. Hay una línea de log por intento, o sea una por minuto.

## Integraciones
| Dependencia | Cómo se usa | Si falla |
|---|---|---|
| RabbitMQ (`M2_RABBITMQ_URL`) | Una conexión perezosa y un canal de confirmación; solo el exchange `m2.events`. En el compose: `rabbitmq:4.x-management-alpine` con versión exacta, fijada al implementar con `docker pull`, puertos `127.0.0.1:5672` y `127.0.0.1:15672` (la consola), usuario y contraseña de desarrollo por variables, `healthcheck` con `rabbitmq-diagnostics -q ping` y un volumen de datos | No hay conexión, no confirma o se corta: el evento queda pendiente, con espera creciente (RNF-09.176.2). Los pedidos HTTP no se enteran (RNF-13.176.1) |
| PostgreSQL | La outbox, en la transacción de cada pedido; el candado y los pendientes, en la conexión propia del despachador | Una base caída corta el ciclo como un fallo. Los pedidos HTTP dan el `503` de siempre |

**API de `amqplib` 2.x:** se confirma con Context7 antes de escribir `rabbitmq.ts`. Es una versión mayor reciente (de la 0.10 se pasó a la 2), y M6 usa la 0.10 con `@types/amqplib`.

## Decisiones
- **Despachador dentro de M2, y no un proceso aparte.** Comparte la configuración, la base y el apagado ordenado, y no suma otra imagen. Con varias instancias, el candado deja publicar a una sola. Alternativa descartada: un contenedor aparte, que suma una imagen, un healthcheck y un despliegue para algo que corre cada segundo.
- **Sondeo cada segundo, y no `LISTEN`/`NOTIFY`.** El índice parcial deja la consulta en casi nada, y el sondeo también recupera los pendientes que quedaron de un arranque anterior. `NOTIFY` necesitaría una conexión dedicada y su propia reconexión, por menos de un segundo de demora.
- **Cortar el lote en el primer fallo,** en lugar de seguir con los demás. Así nada sale antes que un evento que falló, y se conserva el orden por cliente sin llevar la cuenta por cliente. Como un fallo es casi siempre del broker entero, seguir con los demás fallaría igual.
- **Un pool propio de una conexión para el despachador.** El ciclo mantiene una transacción abierta (la del candado) mientras espera al broker. En el pool común, de 10 conexiones, ocuparía una que necesitan los pedidos HTTP. Alternativa descartada: soltar la transacción antes de publicar, que obligaría a cambiar el candado de transacción por uno de sesión, con una conexión fija igual y el riesgo de dejarlo tomado si la conexión vuelve al pool sin liberarlo.
- **`detener()` no espera la confirmación en curso.** Esperarla podía tardar `tiempoMs` × lote, mucho más que los 8 s de la parada. Cortarla deja el evento pendiente, que es lo que la entrega «al menos una vez» ya contempla. Alternativa descartada: terminar solo el evento en curso, que igual puede tardar `tiempoMs`, hasta 60 s.
- **Trabar la fila del cliente,** y no `SERIALIZABLE`. `SERIALIZABLE` haría fallar con `40001` a una de las dos operaciones, que M2 tendría que reintentar sin cambiar la respuesta. La traba solo hace esperar unos milisegundos.
- **`amqplib` 2.4.0,** la última publicada hace al menos dos semanas, con sus propios tipos. Alternativa descartada: la 0.10.x que usa M6, porque está por quedar sin mantenimiento.

## Pruebas
### Unitarias (`pruebas/unitarias/mensajeria/`)
- `eventos.test.ts`: el sobre y los `datos` de los dos tipos, con `hasta` `null` o con fecha; que no salen `motivo`, `creadoPor` ni `levantadoPor` aunque el bloqueo los traiga.
- `despachador.test.ts`: `esperaTrasFallo` da 1, 2, 4, …, el tope y se queda en el tope.
- `config.test.ts`: los valores por defecto, la URL inválida (`http://`) y los rangos.
- `secretos.test.ts`: la contraseña de la URL queda oculta.

### Integración (`pruebas/integracion/mensajeria.test.ts`, con la base de siempre y RabbitMQ en `GenericContainer`)
1. Un bloqueo y su levantamiento publican `bloqueo.creado` y `bloqueo.levantado`, en ese orden, con el sobre, los `datos`, el `messageId`, `persistent` y `appId` de RNF-10.176.4 y 10.176.5, y la fila queda con `publicado_en`.
2. Un `422` al crear, un `409` al levantar y un `404` no guardan eventos.
3. La misma `Idempotency-Key` dos veces da una sola fila y un solo mensaje.
4. Con el broker detenido, los bloqueos responden `201` y `200`, y las filas quedan pendientes con `intentos` > 0. Al volver el broker, salen en orden de `secuencia`.
5. Sin `M2_RABBITMQ_URL`, los bloqueos funcionan, las filas quedan pendientes y el log tiene el aviso al arrancar.
6. **Concurrencia:** 20 veces, el levantamiento de B1 y el alta de B2 de un mismo cliente a la vez. Recorrer sus eventos por `secuencia` y aplicar cada `estadoCuenta` termina en lo mismo que `obtenerEstadoCuenta`, y ningún `bloqueo.levantado` dice `ACTIVO` si había otro vigente confirmado antes.
7. **Dos despachadores** sobre la misma base: cada `eventoId` se recibe una sola vez y en orden.
8. **Un broker que acepta la conexión TCP y nunca responde** (un `net.Server` mudo): el intento termina en `M2_TIEMPO_RABBITMQ_MS` más un margen, y un `POST` de bloqueo en ese momento responde en el mismo tiempo que sin broker.
9. **Privacidad:** el cuerpo de los mensajes no tiene el motivo ni el `sub` del operador, y el log de la corrida no tiene la contraseña del broker.
10. **Conexiones a la base:** con el pool de los pedidos HTTP limitado a una conexión y el `net.Server` mudo como broker, mientras el despachador espera la confirmación, un `POST` de bloqueo responde en el mismo tiempo que sin broker.
11. **Apagado durante un lote:** con el `net.Server` mudo y `M2_TIEMPO_RABBITMQ_MS` en 30 000, `detener()` termina en menos de 1 s, el evento en curso queda pendiente y el siguiente arranque lo publica.

El contenedor de RabbitMQ se levanta en `beforeAll` de ese archivo, como el de Redis en sus pruebas, así que el resto de `npm test` no lo espera.

### Contrato y regresión
- `npm run contrato:test` no cambia.
- Las pruebas existentes de bloqueos siguen en verde: las de `pruebas/integracion/clientes.test.ts` y las del panel (`pruebas/panel/integracion/pantalla-operador.test.ts` y `pantalla-estado-cuenta.test.ts`). Si alguna llama al servicio directamente, se le pasa el `correlacionId`.

## Documentación
`docs/catalogo-eventos.md` tiene:
- el exchange y su tipo;
- las dos routing keys;
- el sobre, campo por campo;
- los `datos` de cada evento, con un ejemplo JSON;
- la garantía «al menos una vez» y el descarte de repetidos por `eventoId`;
- que los eventos avisan un cambio pero no autorizan: antes de aceptar un viaje o una reserva, el consumidor consulta `obtenerEstadoCuenta`;
- que no hay evento al vencer, que un consumidor que se suscribe tarde no ve lo anterior y que, para el estado actual, consulta `obtenerEstadoCuenta`;
- cómo enlazar una cola, con un ejemplo con la consola de RabbitMQ.

`docs/probar-m2.md` suma una sección corta para ver los eventos en `http://localhost:15672`.

## Cobertura de requisitos
| Requisito | Dónde |
|---|---|
| RNF-10.176.1 | `servicio.crearBloqueo`, `eventoCreado`, `guardarEvento`; prueba 1 |
| RNF-10.176.2 | `servicio.levantarBloqueo`, `estadoTrasCambio`, `eventoLevantado`; pruebas 1 y 6 |
| RNF-10.176.3 | El `ROLLBACK` de la transacción; prueba 2 |
| RNF-10.176.4 | `rabbitmq.ts`; prueba 1 |
| RNF-10.176.5 | `sobreDe`, `correlacionId` desde `operaciones.ts`; unitaria y prueba 1 |
| RNF-10.176.6 | `secuencia`, la traba por cliente y el corte del lote; pruebas 4, 6 y 7 |
| RNF-10.176.7 | `rabbitmq.ts` declara solo el exchange; prueba 1 (la cola la crea la prueba) |
| RNF-10.176.8 | `publicado_en` y el filtro de pendientes; la marca va en la misma transacción que lee el lote, así que solo cuenta la confirmación registrada; pruebas 1, 7 y 11 |
| RNF-09.176.1 | `conIdempotencia` vuelve antes de `alta`; restricción `bloqueo_tipo_unico`; prueba 3 |
| RNF-09.176.2 | `esperaTrasFallo`, `marcarFallo`; unitaria y prueba 4 |
| RNF-08.176.1 | `trabarCliente` con `FOR NO KEY UPDATE`; prueba 6 |
| RNF-08.176.2 | `pg_try_advisory_xact_lock`; prueba 7 |
| RNF-13.176.1 | El evento va a la outbox y el pedido no espera al broker; el pool propio del despachador; pruebas 4, 5, 8 y 10 |
| RNF-13.176.2 | `tiempoMs` en `rabbitmq.ts`; `detener()` corta la publicación en curso; pruebas 8 y 11 |
| RNF-14.176.1 | Los avisos de `iniciar` y de cada fallo; pruebas 4 y 5 |
| RNF-14.176.2 | `salud.ts` sin cambios; la prueba de salud de siempre con el broker caído (prueba 4) |
| RNF-19.176.1 | `eventos.ts` no recibe motivo ni operador; `secretosDeConfig`; motivos con código fijo; prueba 9 |
| RNF-06.176.1 | `config.ts`; unitaria y prueba 5 |
| RNF-03.176.1 | `docs/catalogo-eventos.md` |
| RNF-04.176.1 | El servicio `rabbitmq` en `docker-compose.yml` con versión fija y healthcheck |
| RNF-07.176.1 | `pruebas/integracion/mensajeria.test.ts` |

## Tamaño
Estimación para `/sdd-tasks`:
1. Migración y `eventos.ts`.
2. Traba del cliente y evento en `crearBloqueo`.
3. `levantarBloqueo` en transacción, con su estado y su evento.
4. Configuración y secretos.
5. `rabbitmq.ts` y su ayuda de prueba.
6. Despachador, con su pool propio y el apagado sin esperar al broker.
7. Integración en la app y el arranque.
8. Pruebas de concurrencia y de dos instancias.
9. Compose y catálogo.

Son 9, dentro del tope de 10.
