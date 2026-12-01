import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { crearBaseDePrueba, type BaseDePrueba } from '../ayudas/bd.js';
import { migrar } from '../../src/bd/migraciones.js';
import { crearPool, type PoolBd } from '../../src/bd/pool.js';
import { crearBloqueo, obtenerEstadoCuenta } from '../../src/clientes/servicio.js';
import { calificarConductor } from '../../src/calificaciones/servicio.js';
import type { CacheEstadoCuenta } from '../../src/cache/estado-cuenta.js';
import type { M6 } from '../../src/historial/m6.js';

const contadores = vi.hoisted(() => ({ bloqueosCreados: { add: vi.fn() }, consultasEstadoCuenta: { add: vi.fn() },
  calificacionesRegistradas: { add: vi.fn() } }));
vi.mock('../../src/telemetria.js', () => ({ obtenerMetricasModulo: () => contadores }));
let base: BaseDePrueba;
let pool: PoolBd;
const cliente = randomUUID();
const operador = { sub: 'operador', roles: ['OPERADOR'] as ['OPERADOR'] };
const identidad = { sub: cliente, roles: ['CLIENTE'] as ['CLIENTE'] };
const cache: CacheEstadoCuenta = { leer: (_id, calcular) => calcular(), invalidar: async () => {} };
beforeAll(async () => {
  base = await crearBaseDePrueba();
  await migrar({ urlBd: base.urlBd, tiempoBdMs: 2000 });
  pool = crearPool({ urlBd: base.urlBd, tiempoBdMs: 2000 });
  await pool.consultar('INSERT INTO clientes (cliente_id,nombre,apellido,telefono) VALUES ($1,$2,$3,$4)',
    [cliente, 'Nombre', 'Apellido', '+5493624000000']);
});
beforeEach(() => vi.clearAllMocks());
afterAll(async () => { await pool?.end(); await base?.borrar(); });

it('cuenta una sola creación bajo concurrencia y repetición; el 422 cuenta rechazo', async () => {
  const clave = randomUUID();
  const crear = () => crearBloqueo(pool, cache, operador, cliente, clave, { motivo: 'Prueba' }, 'telemetria');
  const respuestas = await Promise.all([crear(), crear()]);
  expect(respuestas[0]).toEqual(respuestas[1]);
  await crear();
  expect(contadores.bloqueosCreados.add.mock.calls).toEqual([[1, { resultado: 'creado' }]]);
  await expect(crearBloqueo(pool, cache, operador, cliente, clave, { motivo: 'Otro' }, 'telemetria')).rejects.toMatchObject({ codigo: 422 });
  expect(contadores.bloqueosCreados.add).toHaveBeenLastCalledWith(1, { resultado: 'rechazado' });
});
it('calificaciones concurrentes e idempotentes cuentan una sola creación', async () => {
  const m6: M6 = { listarViajes: vi.fn(), obtenerViaje: async () => ({ estado: 'COMPLETED', conductorId: randomUUID() }) };
  const clave = randomUUID();
  const datos = { viajeId: randomUUID(), puntaje: 5 };
  const crear = () => calificarConductor(pool, m6, identidad, ['CLIENTE'], cliente, clave, datos, 'prueba');
  const respuestas = await Promise.all([crear(), crear()]);
  expect(respuestas[0]).toEqual(respuestas[1]);
  await crear();
  expect(contadores.calificacionesRegistradas.add.mock.calls).toEqual([[1, { resultado: 'creada' }]]);
  await expect(calificarConductor(pool, m6, identidad, ['CLIENTE'], cliente, clave, { ...datos, puntaje: 4 }, 'prueba'))
    .rejects.toMatchObject({ codigo: 422 });
  expect(contadores.calificacionesRegistradas.add).toHaveBeenLastCalledWith(1, { resultado: 'rechazada' });
});
it('bloqueos cuentan 404 de negocio, pero no errores de infraestructura', async () => {
  await expect(crearBloqueo(pool, cache, operador, randomUUID(), randomUUID(), { motivo: 'Prueba' }, 'telemetria'))
    .rejects.toMatchObject({ codigo: 404 });
  expect(contadores.bloqueosCreados.add).toHaveBeenCalledWith(1, { resultado: 'rechazado' });
  const caida: CacheEstadoCuenta = { ...cache, invalidar: async () => { throw new Error('Infraestructura'); } };
  await expect(crearBloqueo(pool, caida, operador, cliente, randomUUID(), { motivo: 'Prueba' }, 'telemetria'))
    .rejects.toThrow('Infraestructura');
  expect(contadores.bloqueosCreados.add).toHaveBeenCalledTimes(1);
});
it('calificaciones cuentan 404 de negocio, pero no errores de infraestructura', async () => {
  const m6: M6 = { listarViajes: vi.fn(), obtenerViaje: async () => null };
  const datos = { viajeId: randomUUID(), puntaje: 5 };
  await expect(calificarConductor(pool, m6, identidad, ['CLIENTE'], cliente, randomUUID(), datos, 'prueba'))
    .rejects.toMatchObject({ codigo: 404 });
  expect(contadores.calificacionesRegistradas.add).toHaveBeenCalledWith(1, { resultado: 'rechazada' });
  const caida: M6 = { ...m6, obtenerViaje: async () => { throw new Error('Infraestructura'); } };
  await expect(calificarConductor(pool, caida, identidad, ['CLIENTE'], cliente, randomUUID(), datos, 'prueba'))
    .rejects.toThrow('Infraestructura');
  expect(contadores.calificacionesRegistradas.add).toHaveBeenCalledTimes(1);
});
it('cada lectura desde caché cuenta y un error inesperado no cuenta rechazo', async () => {
  const estado = await obtenerEstadoCuenta(pool, cache, identidad, ['CLIENTE'], cliente);
  const copia: CacheEstadoCuenta = { ...cache, leer: async () => estado };
  await obtenerEstadoCuenta(pool, copia, identidad, ['CLIENTE'], cliente);
  expect(contadores.consultasEstadoCuenta.add).toHaveBeenCalledTimes(2);
  await expect(obtenerEstadoCuenta(pool, copia, { ...identidad, sub: randomUUID() }, ['CLIENTE'], cliente))
    .rejects.toMatchObject({ codigo: 403 });
  expect(contadores.consultasEstadoCuenta.add).toHaveBeenLastCalledWith(1, { resultado: 'rechazada' });
  const caida: CacheEstadoCuenta = { ...cache, leer: async () => { throw new Error('Infraestructura'); } };
  await expect(obtenerEstadoCuenta(pool, caida, identidad, ['CLIENTE'], cliente)).rejects.toThrow('Infraestructura');
  expect(contadores.consultasEstadoCuenta.add).toHaveBeenCalledTimes(3);
});
