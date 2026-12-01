# Guía — Spec 176 Eventos de bloqueo con RabbitMQ

## Visión general

(Se escribe al validar.)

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
