import type { Consultar } from '../bd/transaccion.js';
import type { EventoNuevo, EventoParaSobre, TipoEvento } from './eventos.js';

// La outbox de la spec 176 (`eventos_salientes`). `guardarEvento` corre dentro de la transacción de la operación de bloqueo:
// el evento queda si la operación confirma y desaparece con su ROLLBACK (RNF-10.176.1 a 10.176.3). Las demás las usa el
// despachador, en su propia conexión.

// Guarda `evento` como pendiente. jsonb explícito: pg convertiría una lista de JS en un arreglo de PostgreSQL. La restricción
// `eventos_salientes_bloqueo_tipo_unico` impide un segundo evento del mismo bloqueo y tipo (RNF-08, RNF-09.176.1).
export async function guardarEvento(consultar: Consultar, evento: EventoNuevo): Promise<void> {
  await consultar(
    `INSERT INTO eventos_salientes (evento_id, tipo_evento, cliente_id, bloqueo_id, ocurrido_en, correlacion_id, datos)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
    [
      evento.eventoId,
      evento.tipoEvento,
      evento.clienteId,
      evento.bloqueoId,
      evento.ocurridoEn,
      evento.correlacionId,
      JSON.stringify(evento.datos),
    ],
  );
}

// Un evento pendiente, como lo lee el despachador: lo que pide el sobre y su secuencia para marcarlo.
export type EventoPendiente = EventoParaSobre & { secuencia: string };

type FilaPendiente = {
  secuencia: string;
  evento_id: string;
  tipo_evento: TipoEvento;
  version_evento: number;
  ocurrido_en: Date;
  correlacion_id: string;
  datos: EventoParaSobre['datos'];
};

// Los primeros `limite` pendientes, en el orden de publicación (RNF-10.176.6). Usa el índice parcial de pendientes.
export async function pendientes(consultar: Consultar, limite: number): Promise<EventoPendiente[]> {
  const { rows } = await consultar<FilaPendiente>(
    `SELECT secuencia, evento_id, tipo_evento, version_evento, ocurrido_en, correlacion_id, datos
     FROM eventos_salientes WHERE publicado_en IS NULL ORDER BY secuencia LIMIT $1`,
    [limite],
  );
  return rows.map((fila) => ({
    secuencia: fila.secuencia,
    eventoId: fila.evento_id,
    tipoEvento: fila.tipo_evento,
    versionEvento: fila.version_evento,
    ocurridoEn: fila.ocurrido_en,
    correlacionId: fila.correlacion_id,
    datos: fila.datos,
  }));
}

// Registra la confirmación del broker (RNF-10.176.8): desde que esto confirma, el evento no vuelve a salir.
export async function marcarPublicado(consultar: Consultar, secuencia: string): Promise<void> {
  await consultar(
    'UPDATE eventos_salientes SET publicado_en = clock_timestamp(), intentos = intentos + 1 WHERE secuencia = $1',
    [secuencia],
  );
}

// Registra un intento fallido con su código fijo (RNF-09.176.2, RNF-19). El evento sigue pendiente.
export async function marcarFallo(consultar: Consultar, secuencia: string, motivo: string): Promise<void> {
  await consultar('UPDATE eventos_salientes SET intentos = intentos + 1, ultimo_fallo = $2 WHERE secuencia = $1', [
    secuencia,
    motivo,
  ]);
}

// Cuántos eventos esperan publicarse, para los avisos del log (RNF-14.176.1).
export async function contarPendientes(consultar: Consultar): Promise<number> {
  const { rows } = await consultar<{ cantidad: number }>(
    'SELECT count(*)::int AS cantidad FROM eventos_salientes WHERE publicado_en IS NULL',
  );
  return rows[0]?.cantidad ?? 0;
}
