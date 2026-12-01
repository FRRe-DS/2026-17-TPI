# Spec 176 — Eventos de bloqueo con RabbitMQ

Estado: implementada
Issue: #176
Etapa: TP2
Responsable: @sandobaitt

## Contexto y objetivo
RNF-10 pide RabbitMQ, o una alternativa aprobada, para los flujos asíncronos que se acuerden, y es el único RNF de la cátedra sin spec en M2. La consulta al profe del 2026-11-09 sigue sin respuesta, así que se sigue lo que ya implementó el consorcio. El relevamiento del 2026-11-30 encontró:
- **M6 (Grupo 12)** publica sus eventos de viaje en un exchange topic propio, `m6.events`. Usa una outbox en su base (una tabla donde el evento espera hasta que sale), un canal con confirmación del broker y un sobre con identificador, tipo, versión, instante y correlación. Sin broker, los eventos quedan en la outbox.
- **M9 (Grupo 9)** publica eventos de reserva hacia M8. Con M2 usa solo HTTP.
- **M8 (Grupo 10)** consume eventos de M5, M6, M7 y M9.
- **M5 (Grupo 13)** tiene un catálogo propuesto, sin implementar.

Ningún módulo espera todavía eventos de M2. Lo que les importa de M2 es si un cliente puede operar: M5 y M9 consultan `obtenerEstadoCuenta` antes de aceptar un viaje o una reserva, y M8 podría avisarle al cliente.

Esta spec hace que M2 publique un evento cada vez que un operador registra o levanta un bloqueo, con el mismo diseño que M6. El evento sale de una outbox escrita en la misma transacción que el bloqueo, así que no se pierde ni se inventa, y bloquear sigue funcionando aunque el broker no esté. El contrato HTTP no cambia. Depende de la spec 004 (bloqueos) y de la 107 (caché del estado de cuenta), las dos implementadas.

## Usuarios
- **M5, M9 y M8:** consumidores posibles. Se suscriben al exchange de M2 con su propia cola.
- **OPERADOR:** registra y levanta bloqueos, como hoy. No ve nada nuevo.
- **Quien opera M2:** necesita saber si hay eventos sin publicar, sin leer datos de ningún cliente.

## Historias de usuario
- HU-1. Como módulo que acepta viajes o reservas, quiero enterarme cuando cambia el estado de cuenta de un cliente, para reaccionar al cambio sin esperar a la próxima consulta. Para autorizar una operación sigo consultando `obtenerEstadoCuenta`, porque un bloqueo que vence no genera evento.
- HU-2. Como operador, quiero que un bloqueo se registre aunque la mensajería no funcione, para no depender de ella en una tarea de seguridad.
- HU-3. Como consumidor, quiero descartar un evento repetido por su identificador, para no aplicar dos veces el mismo cambio.

## Requisitos funcionales

## Requisitos no funcionales
- RNF-10.176.1: CUANDO un OPERADOR registra un bloqueo y M2 responde `201`, EL SISTEMA guarda en la misma transacción un evento `bloqueo.creado` cuyos `datos` son `clienteId`, `bloqueoId`, `hasta` (o `null` si no tiene fin) y `estadoCuenta`, que vale `BLOQUEADO`.
- RNF-10.176.2: CUANDO un OPERADOR levanta un bloqueo y M2 responde `200`, EL SISTEMA guarda en la misma transacción un evento `bloqueo.levantado` cuyos `datos` son `clienteId`, `bloqueoId`, `levantadoEn` y `estadoCuenta`, que es el estado del cliente después del levantamiento: `ACTIVO` si no le queda ningún bloqueo vigente y `BLOQUEADO` si le queda alguno.
- RNF-10.176.3: SI una operación de bloqueo responde un error (`4xx` o `5xx`), ENTONCES EL SISTEMA no guarda ningún evento.
- RNF-10.176.4: EL SISTEMA publica cada evento guardado en el exchange topic durable `m2.events`, con la routing key igual a su `tipoEvento`, como mensaje persistente con `contentType` `application/json`, `messageId` igual a su `eventoId` y `appId` `M2`, y lo da por publicado solo cuando el broker confirma.
- RNF-10.176.5: EL SISTEMA envía cada evento con un sobre que tiene `eventoId` (UUID), `tipoEvento`, `versionEvento` (`1`), `ocurridoEn` (el `creadoEn` del bloqueo o su `levantadoEn`, en ISO 8601 UTC), `correlacionId` (el identificador de correlación del pedido HTTP que lo originó) y `datos`.
- RNF-10.176.6: EL SISTEMA publica los eventos de un mismo cliente en el orden en que se confirmaron sus operaciones.
- RNF-10.176.8: EL SISTEMA conserva cada evento publicado con el instante en que el broker lo confirmó (`publicadoEn`), y nunca lo vuelve a publicar después de registrar esa confirmación en la base. Si el broker confirma y la base no llega a registrarlo, lo vuelve a publicar con el mismo `eventoId` (entrega «al menos una vez»).
- RNF-10.176.7: EL SISTEMA declara solo el exchange `m2.events`, y no colas, porque cada consumidor crea y enlaza la suya.
- RNF-09.176.1: CUANDO un OPERADOR repite un alta de bloqueo con la misma `Idempotency-Key` y M2 devuelve la respuesta original (RF-2.6.1.3), EL SISTEMA no guarda un evento nuevo.
- RNF-09.176.2: SI la publicación de un evento falla o el broker no confirma dentro de `M2_TIEMPO_RABBITMQ_MS`, ENTONCES EL SISTEMA deja ese evento pendiente y lo vuelve a intentar, con el mismo `eventoId`, después de una espera que crece en cada fallo hasta el tope `M2_RABBITMQ_ESPERA_MAX_S` (60 por defecto), sin bloquear ningún pedido HTTP, el arranque ni el apagado.
- RNF-08.176.1: MIENTRAS haya operaciones de bloqueo concurrentes sobre un mismo cliente, EL SISTEMA las hace esperar una a la otra en la base, de modo que cada evento lleva el `estadoCuenta` que resulta de aplicar todas las operaciones confirmadas antes que la suya.
- RNF-08.176.2: MIENTRAS corren varias instancias de M2 sobre la misma base, EL SISTEMA publica desde una sola instancia a la vez, así que no envía el mismo evento desde dos instancias y conserva el orden por cliente.
- RNF-13.176.1: SI el broker no responde, no confirma o no está configurado, ENTONCES EL SISTEMA registra y levanta los bloqueos con las mismas respuestas que hoy, sin esperar al broker dentro del pedido HTTP ni ocupar, mientras lo espera, las conexiones a la base que usan los pedidos HTTP, y conserva los eventos para publicarlos cuando el broker vuelva.
- RNF-13.176.2: EL SISTEMA espera la conexión y la confirmación del broker como mucho `M2_TIEMPO_RABBITMQ_MS` por intento, y nunca bloquea indefinidamente el arranque, el apagado ni un pedido HTTP por la mensajería. Al apagarse, deja de publicar sin esperar la confirmación en curso, así que el apagado termina en su tiempo de siempre (RNF-04.5) aunque `M2_TIEMPO_RABBITMQ_MS` sea mayor.
- RNF-14.176.1: CUANDO M2 arranca con eventos pendientes o falla un intento de publicación, EL SISTEMA registra en sus logs estructurados la cantidad pendiente y el motivo del fallo, como mucho una vez por espera y sin datos de clientes.
- RNF-14.176.2: EL SISTEMA responde `/health` según la base, como hoy, sin depender del broker.
- RNF-19.176.1: EL SISTEMA no incluye en los eventos el motivo del bloqueo o del levantamiento, el `sub` del operador ni datos del perfil del cliente, y no escribe en los logs la URL del broker con sus credenciales.
- RNF-06.176.1: EL SISTEMA toma la dirección del broker de `M2_RABBITMQ_URL`, el tiempo máximo por intento de `M2_TIEMPO_RABBITMQ_MS` y el tope de espera de `M2_RABBITMQ_ESPERA_MAX_S`; sin `M2_RABBITMQ_URL` no se conecta a ningún broker y guarda los eventos igual.
- RNF-03.176.1: EL SISTEMA documenta en `docs/catalogo-eventos.md` el exchange, las routing keys, el sobre, los `datos` de cada evento con un ejemplo, la garantía de entrega (al menos una vez), que el consumidor descarta repetidos por `eventoId`, que los eventos avisan un cambio pero no reemplazan a `obtenerEstadoCuenta` para autorizar una operación, y que un consumidor que se suscribe tarde no recibe los eventos anteriores y consulta `obtenerEstadoCuenta` para el estado actual.
- RNF-04.176.1: EL SISTEMA incluye en el compose un servicio RabbitMQ con versión fija y su healthcheck, al que M2 se conecta en desarrollo y en las pruebas.
- RNF-07.176.1: EL SISTEMA incluye en el proyecto `integracion` de `npm test` pruebas con PostgreSQL y RabbitMQ reales en contenedores que comprueban la publicación, el reintento tras una caída del broker, la repetición idempotente sin evento nuevo, el estado y el orden con operaciones concurrentes sobre un mismo cliente, y que dos instancias no publican el mismo evento.

## Contrato y dependencias
- Operaciones del contrato que cubre: ninguna nueva. Cambia lo que pasa detrás de `crearBloqueo` y `levantarBloqueo`, sin cambiar sus respuestas.
- Operaciones de otros módulos que consume: ninguna. M2 no consume eventos de otros módulos.
- **RabbitMQ:** el broker propio del compose, o el que indique `M2_RABBITMQ_URL`. Si no responde, se aplica RNF-13.176.1.
- **Consumidores:** M5, M9 y M8, cuando lo acuerden. Se les avisa con el catálogo; ese aviso lo manda @sandobaitt.

## Casos límite
- **Broker caído durante horas:** los bloqueos siguen respondiendo `201` y `200`, y los eventos se acumulan. Cuando el broker vuelve, salen todos, en orden por cliente.
- **El broker recibe el mensaje pero la confirmación no llega:** M2 lo reintenta con el mismo `eventoId`, y el consumidor lo recibe dos veces. Es la garantía «al menos una vez»; el consumidor descarta el repetido.
- **Un cliente con dos bloqueos vigentes:** levantar uno publica `bloqueo.levantado` con `estadoCuenta` `BLOQUEADO`, porque le queda el otro.
- **Bloqueo y levantamiento concurrentes sobre el mismo cliente:** un operador levanta B1 mientras otro crea B2. La segunda operación espera a la primera, así que el levantamiento no publica `ACTIVO` si B2 ya quedó vigente, y los eventos salen en el orden en que se confirmaron (RNF-08.176.1, RNF-10.176.6).
- **Nadie escucha todavía:** el exchange descarta los eventos que no tienen una cola enlazada. Un consumidor que se suscribe tarde no recibe los anteriores y, para el estado actual, consulta `obtenerEstadoCuenta` (RNF-03.176.1).
- **Un bloqueo con `hasta` que vence:** no se publica nada en ese momento. El consumidor tiene la fecha en `bloqueo.creado` y, para el estado exacto, consulta `obtenerEstadoCuenta`.
- **Alta repetida con la misma `Idempotency-Key`:** devuelve la respuesta original y no agrega un evento.
- **Levantar un bloqueo ya levantado o vencido:** responde `409` y no guarda evento.
- **M2 se apaga con eventos pendientes:** quedan en la base y salen en el próximo arranque.
- **M2 se apaga mientras espera una confirmación:** no la espera. El evento queda pendiente y sale en el próximo arranque; si el broker ya lo había recibido, el consumidor lo ve dos veces y descarta el repetido.
- **Broker lento con todas las conexiones de la base ocupadas por pedidos HTTP:** el despachador no compite por ellas, porque usa la suya, y los pedidos no esperan al broker.
- **Dos instancias de M2:** no publican el mismo evento a la vez.
- **Sin `M2_RABBITMQ_URL`:** M2 funciona igual y los eventos quedan pendientes, con un aviso en el log al arrancar.

## Fuera de alcance
- Consumir eventos de otros módulos.
- Un evento cuando un bloqueo vence por su fecha.
- Eventos de perfil, direcciones, preferencias o calificaciones.
- Un catálogo en AsyncAPI o en el repositorio de la cátedra: se pasa ahí si el consorcio acuerda un formato común.
- Un broker compartido del consorcio, o usar el de M6.
- Cambiar el contrato HTTP o las respuestas de `crearBloqueo` y `levantarBloqueo`.
- Borrar los eventos ya publicados: se conservan como traza (RNF-19).

## Criterios de finalización
- Un bloqueo y un levantamiento publican sus eventos en `m2.events` con el sobre y los `datos` de RNF-10.176.1 a RNF-10.176.5, verificados en una prueba de integración con RabbitMQ real.
- Con el broker caído, los bloqueos responden como hoy, y al volver se publican los pendientes en orden.
- Una repetición idempotente y un error no agregan eventos.
- `docs/catalogo-eventos.md` describe los dos eventos con ejemplos.
- El compose levanta RabbitMQ y M2 publica en él.
- `npm test`, lint, build, `npm run contrato:test` y spec-check en verde.

## Decisiones
- **Eventos por bloqueo, con el estado resultante:** son `bloqueo.creado` y `bloqueo.levantado`, cada uno con el `estadoCuenta` posterior. Un cliente puede tener varios bloqueos vigentes, así que nunca se avisa «desbloqueado» mientras siga bloqueado por otro, y un consumidor que solo quiere saber si puede operar mira ese campo. Decidido por @sandobaitt el 2026-11-30.
- **Sin evento al vencer:** `bloqueo.creado` lleva `hasta`, y el estado exacto se consulta por la API. Se evita un proceso programado con sus propios casos de reinicio y duplicados. Decidido por @sandobaitt el 2026-11-30.
- **Solo identificadores en el evento:** sin el motivo, que es texto libre y puede tener datos personales, ni el `sub` del operador (RNF-19). Quien necesite más lo consulta por la API con su permiso. Decidido por @sandobaitt el 2026-11-30.
- **El bloqueo no depende del broker:** el evento espera en la outbox y se reintenta, con entrega «al menos una vez» y descarte de repetidos por `eventoId`, como en M6. Bloquear es una tarea de seguridad del operador y no puede fallar por la mensajería. Decidido por @sandobaitt el 2026-11-30.
- **Catálogo en `docs/catalogo-eventos.md`:** en Markdown, como M5 y M9, dentro de esta spec. Un `asyncapi.yml` en `contrato/` exigiría otra rama y otra PR antes de implementar. Decidido por @sandobaitt el 2026-11-30.
- **Broker propio con URL configurable:** RabbitMQ en el compose para desarrollo y pruebas, y `M2_RABBITMQ_URL` para otro. M2 declara solo su exchange. Si el consorcio arma un broker común, se cambia la variable sin tocar código (RNF-06, RNF-18). Decidido por @sandobaitt el 2026-11-30.
- **Diseño de M6 como referencia:** outbox, exchange topic propio, canal con confirmación y el mismo sobre, para que un consumidor del consorcio lea los eventos de M2 y de M6 de la misma forma. Decidido por @sandobaitt el 2026-11-30.
- **Sobre en español:** `eventoId`, `tipoEvento`, `versionEvento`, `ocurridoEn`, `correlacionId` y `datos`, por la constitución (punto 7: dominio en español), y parecido a los sobres de M9 y M8, los que más eventos consumen. Se descartan los nombres en inglés de M6. Aceptado por @sandobaitt el 2026-11-30.
- **Operaciones de un mismo cliente en serie:** las de bloqueo sobre un mismo cliente se esperan en la base, así el `estadoCuenta` y el orden de los eventos quedan garantizados ahí y no solo en el código (constitución, punto 5). Cuesta unos milisegundos de espera entre operaciones del mismo cliente; entre clientes distintos no cambia nada. Aceptado por @sandobaitt el 2026-11-30.
- **Reintentos acotados por intento:** cada intento tiene su tiempo máximo, y el evento pendiente se vuelve a intentar con espera creciente hasta un tope, sin bloquear nada (RNF-13). Se descarta limitar la cantidad de intentos: marcarlo como fallido perdería el evento sin aviso, que es lo que la outbox evita. Aceptado por @sandobaitt el 2026-11-30.
- **Suscripción tardía:** los eventos que llegan sin una cola enlazada se descartan, y el catálogo lo dice. Se descartan que M2 cree las colas de cada consumidor (contradice RNF-10.176.7) y reenviar eventos viejos (cambio de contrato). Aceptado por @sandobaitt el 2026-11-30.
- **Pruebas en `npm test`:** con RabbitMQ en un contenedor genérico de Testcontainers, sin dependencia nueva, para que corran en CI como las de PostgreSQL. Aceptado por @sandobaitt el 2026-11-30.
- **Dependencia y esquema:** se aprueban la dependencia `amqplib`, el cliente de RabbitMQ que usan M6 y M9, y la tabla nueva de eventos en la base de M2. Sin una outbox en la base no se puede garantizar que el evento salga junto con el bloqueo. Aprobado por @sandobaitt el 2026-11-30.
- **Revisión de la PR #178 (Codacy):**
  - Los eventos avisan pero no autorizan: un consumidor sigue consultando `obtenerEstadoCuenta` antes de aceptar una operación (HU-1, RNF-03.176.1).
  - «Nunca lo vuelve a publicar» cuenta desde que la confirmación quedó registrada en la base, no desde que el broker la mandó (RNF-10.176.8).
  - Al apagarse, M2 no espera la confirmación en curso (RNF-13.176.2).
  - Mientras espera al broker, el despachador no ocupa las conexiones a la base de los pedidos HTTP (RNF-13.176.1).

  Aceptado por @sandobaitt el 2026-11-30.
- **Supuesto, consumidores:** alcanza con publicar y documentar; M5, M9 y M8 se suscriben con su propia cola si quieren. Si piden otros campos, sale una versión 2 del evento (`versionEvento`) sin romper la 1.
- **Supuesto, respuesta del profe sobre RNF-10:** RabbitMQ sirve, porque es lo que nombra el enunciado. Si pide otra alternativa o dice que no hace falta, la spec queda como trabajo adelantado y la outbox sirve igual con otro transporte.
- **Supuesto, broker común:** el consorcio no tiene uno. Si se arma, se cambia `M2_RABBITMQ_URL` sin tocar código.

## Dudas abiertas
