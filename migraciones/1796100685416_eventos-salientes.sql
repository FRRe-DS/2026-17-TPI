-- Up Migration
-- Spec 176 (plan, Datos): la outbox de los eventos de bloqueo. Cada evento se guarda en la misma transacción que el bloqueo o
-- su levantamiento, y el despachador lo publica en RabbitMQ después (RNF-10.176.1, RNF-10.176.2). Sin clave foránea al
-- cliente ni al bloqueo: el evento es traza y sobrevive al perfil. Los publicados se conservan (spec 176, Fuera de alcance).

CREATE TABLE eventos_salientes (
  -- El orden de publicación. Con la fila del cliente trabada, las operaciones de un mismo cliente insertan y confirman en
  -- orden, así que su secuencia sigue el orden de confirmación (RNF-10.176.6).
  secuencia bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  -- El messageId del mensaje: el consumidor descarta repetidos por él.
  evento_id uuid NOT NULL CONSTRAINT eventos_salientes_evento_unico UNIQUE,
  tipo_evento text NOT NULL CONSTRAINT eventos_salientes_tipo_valido
    CHECK (tipo_evento IN ('bloqueo.creado', 'bloqueo.levantado')),
  version_evento smallint NOT NULL DEFAULT 1,
  cliente_id uuid NOT NULL,
  bloqueo_id uuid NOT NULL,
  ocurrido_en timestamptz NOT NULL,
  correlacion_id text NOT NULL,
  datos jsonb NOT NULL,
  -- NULL mientras está pendiente; el instante en que se registró la confirmación del broker (RNF-10.176.8).
  publicado_en timestamptz,
  intentos integer NOT NULL DEFAULT 0,
  -- Un código fijo (sin-conexion, sin-confirmacion, tiempo-agotado, canal-cerrado), nunca el mensaje del error (RNF-19).
  ultimo_fallo text,
  -- Un solo evento por bloqueo y tipo, también con reintentos o pedidos a la vez (RNF-08, RNF-09.176.1).
  CONSTRAINT eventos_salientes_bloqueo_tipo_unico UNIQUE (bloqueo_id, tipo_evento)
);

-- Los pendientes, en orden: lo único que lee el despachador en cada ciclo.
CREATE INDEX eventos_salientes_pendientes ON eventos_salientes (secuencia) WHERE publicado_en IS NULL;

-- Down Migration
DROP TABLE eventos_salientes;
