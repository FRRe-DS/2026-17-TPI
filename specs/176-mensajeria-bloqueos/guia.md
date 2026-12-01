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
