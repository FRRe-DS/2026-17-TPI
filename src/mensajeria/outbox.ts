import type { Consultar } from '../bd/transaccion.js';
import type { EventoNuevo } from './eventos.js';

// La outbox de la spec 176 (`eventos_salientes`). `guardarEvento` corre dentro de la transacción de la operación de bloqueo:
// el evento queda si la operación confirma y desaparece con su ROLLBACK (RNF-10.176.1 a 10.176.3).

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
