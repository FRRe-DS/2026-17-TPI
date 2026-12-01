import { describe, expect, it } from 'vitest';
import type { PoolBd } from '../../../src/bd/pool.js';
import { crearDespachador, esperaTrasFallo, type LogDespachador } from '../../../src/mensajeria/despachador.js';
import type { Publicador } from '../../../src/mensajeria/rabbitmq.js';

// Spec 176 (RNF-09.176.2): la espera entre reintentos crece en cada fallo hasta el tope y se queda ahí.
describe('esperaTrasFallo', () => {
  it('da 1, 2, 4 y 8 segundos en los primeros fallos', () => {
    expect([1, 2, 3, 4].map((fallos) => esperaTrasFallo(fallos, 60))).toEqual([1, 2, 4, 8]);
  });

  it('llega al tope y se queda ahí', () => {
    expect([6, 7, 8, 50, 1000].map((fallos) => esperaTrasFallo(fallos, 60))).toEqual([32, 60, 60, 60, 60]);
  });

  it('con un tope chico, el tope manda desde el principio', () => {
    expect([1, 2, 3].map((fallos) => esperaTrasFallo(fallos, 1))).toEqual([1, 1, 1]);
  });

  it('sin fallos no espera', () => {
    expect(esperaTrasFallo(0, 60)).toBe(0);
  });
});

// Revisión de 176/V: con la base caída al arrancar no se sabe si hay pendientes. El aviso tiene que decir eso, y no que los hay.
describe('crearDespachador.iniciar con la base caída', () => {
  it('avisa que no pudo contar los pendientes, sin decir que los hay', async () => {
    const avisos: { nivel: string; datos: Record<string, unknown>; mensaje: string }[] = [];
    const log: LogDespachador = {
      info: (datos, mensaje) => avisos.push({ nivel: 'info', datos, mensaje }),
      warn: (datos, mensaje) => avisos.push({ nivel: 'warn', datos, mensaje }),
      error: (datos, mensaje) => avisos.push({ nivel: 'error', datos, mensaje }),
    };
    const bd = {
      consultar: () => Promise.reject(new Error('connect ECONNREFUSED')),
      connect: () => Promise.reject(new Error('connect ECONNREFUSED')),
      end: async () => {},
      tiempoBdMs: 100,
    } as unknown as PoolBd;
    const publicador: Publicador = { publicar: async () => {}, cerrar: async () => {} };
    const despachador = crearDespachador({ bd, publicador, log, esperaMaxS: 60 });

    await despachador.iniciar();
    await despachador.detener();

    expect(avisos).toEqual([
      { nivel: 'warn', datos: { motivo: 'base-no-disponible' }, mensaje: 'No se pudieron contar los eventos de bloqueo pendientes' },
    ]);
  });
});
