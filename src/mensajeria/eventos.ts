import { randomUUID } from 'node:crypto';
import type { Bloqueo, EstadoCuenta } from '../clientes/modelo.js';

// Los eventos de bloqueo de la spec 176: qué se guarda en la outbox (`eventos_salientes`) y qué sale al broker. Funciones
// puras. Reciben solo los campos del bloqueo que van en el evento: el motivo, el motivo del levantamiento y los autores no
// entran, así que no se pueden filtrar (RNF-19.176.1).

// Las routing keys del exchange `m2.events`, las mismas que admite la tabla (RNF-10.176.4).
export const TIPOS = ['bloqueo.creado', 'bloqueo.levantado'] as const;
export type TipoEvento = (typeof TIPOS)[number];

// La versión del sobre y de los `datos`. Si un consumidor pide otros campos, sale una 2 sin romper la 1 (spec 176, Supuestos).
export const VERSION_EVENTO = 1;

type EstadoDeCuenta = EstadoCuenta['estado'];

export type DatosCreado = { clienteId: string; bloqueoId: string; hasta: string | null; estadoCuenta: 'BLOQUEADO' };
export type DatosLevantado = { clienteId: string; bloqueoId: string; levantadoEn: string; estadoCuenta: EstadoDeCuenta };

// Un evento listo para guardar en la outbox: lo que pide la fila, sin la secuencia ni el estado de publicación.
export type EventoNuevo = {
  eventoId: string;
  tipoEvento: TipoEvento;
  clienteId: string;
  bloqueoId: string;
  ocurridoEn: string;
  correlacionId: string;
  datos: DatosCreado | DatosLevantado;
};

// Lo que el sobre necesita de un evento guardado. `ocurridoEn` vuelve de la base como Date.
export type EventoParaSobre = Pick<EventoNuevo, 'eventoId' | 'tipoEvento' | 'correlacionId' | 'datos'> & {
  versionEvento: number;
  ocurridoEn: string | Date;
};

// El mensaje que sale al broker (RNF-10.176.5).
export type Sobre = {
  eventoId: string;
  tipoEvento: TipoEvento;
  versionEvento: number;
  ocurridoEn: string;
  correlacionId: string;
  datos: DatosCreado | DatosLevantado;
};

// `bloqueo.creado` (RNF-10.176.1): ocurre en `creadoEn`, y el estado es BLOQUEADO porque el bloqueo recién creado está vigente.
export function eventoCreado(
  { bloqueoId, hasta, creadoEn }: Pick<Bloqueo, 'bloqueoId' | 'hasta' | 'creadoEn'>,
  clienteId: string,
  correlacionId: string,
): EventoNuevo {
  return {
    eventoId: randomUUID(),
    tipoEvento: 'bloqueo.creado',
    clienteId,
    bloqueoId,
    ocurridoEn: creadoEn,
    correlacionId,
    datos: { clienteId, bloqueoId, hasta: hasta ?? null, estadoCuenta: 'BLOQUEADO' },
  };
}

// `bloqueo.levantado` (RNF-10.176.2): ocurre en `levantadoEn`, con el estado del cliente después del levantamiento, que
// calcula quien llama con la fila del cliente trabada.
export function eventoLevantado(
  { bloqueoId, levantadoEn }: Pick<Bloqueo, 'bloqueoId' | 'levantadoEn'>,
  clienteId: string,
  estadoCuenta: EstadoDeCuenta,
  correlacionId: string,
): EventoNuevo {
  if (levantadoEn === undefined) throw new Error('Un bloqueo levantado llegó sin levantadoEn');
  return {
    eventoId: randomUUID(),
    tipoEvento: 'bloqueo.levantado',
    clienteId,
    bloqueoId,
    ocurridoEn: levantadoEn,
    correlacionId,
    datos: { clienteId, bloqueoId, levantadoEn, estadoCuenta },
  };
}

// El sobre de un evento (RNF-10.176.5), con `ocurridoEn` en ISO 8601 UTC. Solo estos seis campos: nada de la fila (cliente,
// intentos, último fallo) sale de M2 si no está acá.
export function sobreDe({ eventoId, tipoEvento, versionEvento, ocurridoEn, correlacionId, datos }: EventoParaSobre): Sobre {
  return {
    eventoId,
    tipoEvento,
    versionEvento,
    ocurridoEn: new Date(ocurridoEn).toISOString(),
    correlacionId,
    datos,
  };
}
