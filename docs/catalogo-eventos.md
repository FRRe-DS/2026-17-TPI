# Catálogo de eventos de M2 Clientes

Spec 176 (RNF-10, RNF-03.176.1). M2 publica un evento cada vez que un operador registra o levanta el bloqueo de un cliente. Este catálogo es para los módulos que quieran enterarse: M5 (Solicitudes), M9 (Reservas), M8 (Notificaciones) u otros.

## Lo importante primero

- **Los eventos avisan, no autorizan.** Antes de aceptar un viaje o una reserva, el consumidor sigue consultando `GET /api/v1/clientes/{clienteId}/estado-cuenta` (`obtenerEstadoCuenta`). Un bloqueo con fecha de fin vence sin evento, así que el último evento no siempre es el estado actual.
- **Entrega «al menos una vez».** Un mismo evento puede llegar dos veces, por ejemplo si M2 se cae justo después de que el broker lo recibió. El consumidor descarta los repetidos por `eventoId`.
- **Un consumidor que se suscribe tarde no recibe los eventos anteriores.** RabbitMQ descarta lo que llega a un exchange sin colas enlazadas. Para el estado actual, el consumidor consulta `obtenerEstadoCuenta`.
- **Orden por cliente.** Los eventos de un mismo cliente salen en el orden en que se confirmaron sus operaciones. Entre clientes distintos no hay orden garantizado. El orden que vale es el de llegada, no el de `ocurridoEn`: si dos operaciones sobre el mismo cliente van a la vez, la que se confirmó segunda puede tener un `ocurridoEn` un poco anterior.

## Dónde se publican

| Qué | Valor |
|---|---|
| Broker | RabbitMQ (AMQP 0-9-1). En desarrollo, el servicio `rabbitmq` del compose de M2; en otro entorno, el que indique `M2_RABBITMQ_URL` |
| Exchange | `m2.events`, tipo `topic`, durable |
| Routing keys | `bloqueo.creado` y `bloqueo.levantado` (igual a `tipoEvento`) |
| Colas | Ninguna. Cada consumidor crea la suya y la enlaza al exchange |

Propiedades de cada mensaje:

| Propiedad | Valor |
|---|---|
| `contentType` | `application/json` |
| `deliveryMode` | `2` (persistente) |
| `messageId` | el `eventoId` del sobre |
| `appId` | `M2` |

## El sobre

Todos los eventos tienen el mismo sobre, un objeto JSON con exactamente estos campos:

| Campo | Tipo | Qué es |
|---|---|---|
| `eventoId` | UUID | Identificador único del evento. Para descartar repetidos |
| `tipoEvento` | texto | `bloqueo.creado` o `bloqueo.levantado` |
| `versionEvento` | entero | `1`. Si cambian los `datos`, sale una versión nueva sin romper esta |
| `ocurridoEn` | fecha y hora ISO 8601 en UTC | Cuándo pasó: el `creadoEn` del bloqueo o su `levantadoEn` |
| `correlacionId` | texto | El identificador de correlación del pedido HTTP que originó el evento (encabezado `X-Request-Id` de la respuesta de M2) |
| `datos` | objeto | Lo propio de cada tipo, abajo |

Los eventos no traen el motivo del bloqueo ni del levantamiento, el operador que lo hizo ni datos del perfil del cliente (RNF-19). Quien los necesite los consulta por la API de M2 con su permiso.

## `bloqueo.creado`

Un operador bloqueó al cliente (`crearBloqueo`, `POST /api/v1/clientes/{clienteId}/bloqueos`).

| Campo de `datos` | Tipo | Qué es |
|---|---|---|
| `clienteId` | UUID | El cliente bloqueado |
| `bloqueoId` | UUID | El bloqueo creado |
| `hasta` | fecha y hora ISO 8601 en UTC, o `null` | Cuándo vence. `null` si no tiene fin |
| `estadoCuenta` | texto | Siempre `BLOQUEADO` |

```json
{
  "eventoId": "6f1c2a7e-3b4d-4c5e-9f60-1a2b3c4d5e6f",
  "tipoEvento": "bloqueo.creado",
  "versionEvento": 1,
  "ocurridoEn": "2026-12-01T13:45:10.123Z",
  "correlacionId": "8d1f0c3a-5e2b-4a7c-b9d4-2f6e1a0c7b35",
  "datos": {
    "clienteId": "c1e00000-0000-4000-8000-000000000004",
    "bloqueoId": "b7a1d2c3-4e5f-4a6b-8c7d-9e0f1a2b3c4d",
    "hasta": "2026-12-31T23:59:59.000Z",
    "estadoCuenta": "BLOQUEADO"
  }
}
```

## `bloqueo.levantado`

Un operador levantó un bloqueo del cliente (`levantarBloqueo`, `PATCH /api/v1/clientes/{clienteId}/bloqueos/{bloqueoId}`).

| Campo de `datos` | Tipo | Qué es |
|---|---|---|
| `clienteId` | UUID | El cliente |
| `bloqueoId` | UUID | El bloqueo levantado |
| `levantadoEn` | fecha y hora ISO 8601 en UTC | Cuándo se levantó |
| `estadoCuenta` | texto | El estado del cliente después: `ACTIVO` si no le queda ningún bloqueo vigente, `BLOQUEADO` si le queda alguno |

Un cliente puede tener varios bloqueos vigentes. Levantar uno no lo desbloquea si le queda otro, y entonces el evento dice `BLOQUEADO`.

```json
{
  "eventoId": "0a9b8c7d-6e5f-4a3b-8c1d-2e3f4a5b6c7d",
  "tipoEvento": "bloqueo.levantado",
  "versionEvento": 1,
  "ocurridoEn": "2026-12-02T09:00:00.000Z",
  "correlacionId": "f3e2d1c0-b9a8-4765-8432-10fedcba9876",
  "datos": {
    "clienteId": "c1e00000-0000-4000-8000-000000000004",
    "bloqueoId": "b7a1d2c3-4e5f-4a6b-8c7d-9e0f1a2b3c4d",
    "levantadoEn": "2026-12-02T09:00:00.000Z",
    "estadoCuenta": "ACTIVO"
  }
}
```

## Lo que no genera evento

- Un bloqueo que vence por su fecha `hasta`.
- Una operación rechazada (`4xx` o `5xx`).
- Repetir un alta de bloqueo con la misma `Idempotency-Key`: devuelve la respuesta original y no publica otra vez.
- Los cambios de perfil, direcciones, preferencias y calificaciones.

## Cómo suscribirse

Cada consumidor declara su cola y la enlaza a `m2.events` con la routing key que le interesa: `bloqueo.*` para los dos, o una sola. Puede declarar también el exchange, con los mismos parámetros (`topic`, durable).

Con `amqplib`:

```js
const canal = await conexion.createChannel();
await canal.assertExchange('m2.events', 'topic', { durable: true });
const { queue } = await canal.assertQueue('m9.bloqueos-de-clientes', { durable: true });
await canal.bindQueue(queue, 'm2.events', 'bloqueo.*');
await canal.consume(queue, (mensaje) => {
  const evento = JSON.parse(mensaje.content.toString('utf8'));
  // Descartar si evento.eventoId ya se procesó; si no, reaccionar y anotarlo.
  canal.ack(mensaje);
});
```

Con la consola de RabbitMQ (en desarrollo, <http://localhost:15672>):
1. En **Queues and Streams**, agregar una cola durable, por ejemplo `prueba-bloqueos` (RabbitMQ 4 no acepta colas no durables compartidas).
2. En **Exchanges**, abrir `m2.events` (aparece después del primer evento que publica M2) y, en **Bindings**, enlazar `prueba-bloqueos` con la routing key `#`.
3. Bloquear un cliente y, en la cola, **Get messages** para ver el evento.

Los pasos completos para probarlo en la máquina propia están en [Probar M2](probar-m2.md), sección «Eventos de bloqueo en RabbitMQ».
