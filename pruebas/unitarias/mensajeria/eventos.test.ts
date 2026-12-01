import { describe, expect, it } from 'vitest';
import type { Bloqueo } from '../../../src/clientes/modelo.js';
import { eventoCreado, eventoLevantado, sobreDe, TIPOS } from '../../../src/mensajeria/eventos.js';

// Spec 176 (RNF-10.176.1, 10.176.2, 10.176.5, RNF-19.176.1): qué se guarda en la outbox y qué sale al broker.

const CLIENTE = 'c1e00000-0000-4000-8000-000000000004';
const OPERADOR = '0be00000-0000-4000-8000-000000000001';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const ISO_UTC = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;

// Un bloqueo como lo devuelve el repositorio, con todo lo que no debe salir: el motivo y los autores.
const bloqueo = (extra: Partial<Bloqueo> = {}): Bloqueo => ({
  bloqueoId: 'b1000000-0000-4000-8000-000000000001',
  motivo: 'Deuda con datos personales: Juan Pérez, DNI 12345678',
  vigente: true,
  desde: '2026-12-01T10:00:00.000Z',
  creadoEn: '2026-12-01T10:00:00.000Z',
  creadoPor: OPERADOR,
  ...extra,
});

describe('eventos de bloqueo', () => {
  it('los tipos son los dos del catálogo', () => {
    expect(TIPOS).toEqual(['bloqueo.creado', 'bloqueo.levantado']);
  });

  it('bloqueo.creado sin fin: hasta null y estadoCuenta BLOQUEADO', () => {
    const evento = eventoCreado(bloqueo(), CLIENTE, 'corr-1');
    expect(evento.eventoId).toMatch(UUID);
    expect(evento).toMatchObject({
      tipoEvento: 'bloqueo.creado',
      clienteId: CLIENTE,
      bloqueoId: 'b1000000-0000-4000-8000-000000000001',
      ocurridoEn: '2026-12-01T10:00:00.000Z',
      correlacionId: 'corr-1',
    });
    expect(evento.datos).toEqual({
      clienteId: CLIENTE,
      bloqueoId: 'b1000000-0000-4000-8000-000000000001',
      hasta: null,
      estadoCuenta: 'BLOQUEADO',
    });
  });

  it('bloqueo.creado con fecha: hasta en ISO 8601 UTC', () => {
    const evento = eventoCreado(bloqueo({ hasta: '2026-12-31T23:59:59.000Z' }), CLIENTE, 'corr-1');
    expect(evento.datos).toMatchObject({ hasta: '2026-12-31T23:59:59.000Z' });
  });

  it('cada evento tiene su propio eventoId', () => {
    expect(eventoCreado(bloqueo(), CLIENTE, 'c').eventoId).not.toBe(eventoCreado(bloqueo(), CLIENTE, 'c').eventoId);
  });

  it('bloqueo.levantado lleva levantadoEn como ocurridoEn y el estado que se le pasa', () => {
    const levantado = bloqueo({
      vigente: false,
      levantadoEn: '2026-12-01T11:00:00.000Z',
      levantadoPor: OPERADOR,
      motivoLevantamiento: 'Pagó la deuda: Juan Pérez',
    });
    for (const estadoCuenta of ['ACTIVO', 'BLOQUEADO'] as const) {
      const evento = eventoLevantado(levantado, CLIENTE, estadoCuenta, 'corr-2');
      expect(evento).toMatchObject({ tipoEvento: 'bloqueo.levantado', ocurridoEn: '2026-12-01T11:00:00.000Z', correlacionId: 'corr-2' });
      expect(evento.datos).toEqual({
        clienteId: CLIENTE,
        bloqueoId: 'b1000000-0000-4000-8000-000000000001',
        levantadoEn: '2026-12-01T11:00:00.000Z',
        estadoCuenta,
      });
    }
  });

  it('un bloqueo levantado sin levantadoEn es un error de programación', () => {
    expect(() => eventoLevantado(bloqueo(), CLIENTE, 'ACTIVO', 'c')).toThrow();
  });

  it('no salen el motivo, el motivo del levantamiento ni los autores', () => {
    const levantado = bloqueo({ levantadoEn: '2026-12-01T11:00:00.000Z', levantadoPor: OPERADOR, motivoLevantamiento: 'Pagó: Juan Pérez' });
    for (const evento of [eventoCreado(levantado, CLIENTE, 'c'), eventoLevantado(levantado, CLIENTE, 'ACTIVO', 'c')]) {
      const texto = JSON.stringify(sobreDe({ ...evento, versionEvento: 1 }));
      for (const prohibido of ['motivo', 'creadoPor', 'levantadoPor', 'Juan', OPERADOR]) expect(texto).not.toContain(prohibido);
    }
  });

  it('el sobre tiene exactamente los seis campos, con versionEvento 1 y ocurridoEn en ISO 8601 UTC', () => {
    const evento = eventoCreado(bloqueo(), CLIENTE, 'corr-3');
    // Desde la base, ocurrido_en vuelve como Date: el sobre lo pasa a texto UTC.
    const sobre = sobreDe({ ...evento, ocurridoEn: new Date(evento.ocurridoEn), versionEvento: 1 });
    expect(Object.keys(sobre).sort()).toEqual(['correlacionId', 'datos', 'eventoId', 'ocurridoEn', 'tipoEvento', 'versionEvento']);
    expect(sobre).toMatchObject({ eventoId: evento.eventoId, tipoEvento: 'bloqueo.creado', versionEvento: 1, correlacionId: 'corr-3' });
    expect(sobre.ocurridoEn).toMatch(ISO_UTC);
    expect(sobre.datos).toEqual(evento.datos);
  });
});
