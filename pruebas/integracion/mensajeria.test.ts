import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrar } from '../../src/bd/migraciones.js';
import { crearPool, type PoolBd } from '../../src/bd/pool.js';
import { crearBloqueo, crearCliente, levantarBloqueo, obtenerEstadoCuenta } from '../../src/clientes/operaciones.js';
import { cargarContrato } from '../../src/contrato/cargar.js';
import { crearApp } from '../ayudas/app.js';
import { type BaseDePrueba, crearBaseDePrueba } from '../ayudas/bd.js';
import { armarToken } from '../ayudas/tokens.js';

// Spec 176: los eventos de bloqueo que M2 guarda en su outbox (`eventos_salientes`) y publica en RabbitMQ. Por HTTP, con la
// base real: lo que importa es que el evento quede junto con la operación, o no quede (RNF-10.176.1 a 10.176.3, RNF-09.176.1).

const TIEMPO_BD_MS = 2000;
const contrato = cargarContrato();
const OPERADOR = '0be00000-0000-4000-8000-000000000001';
const ANA = { nombre: 'Ana', apellido: 'Gómez', telefono: '+5493624987654' };

type FilaEvento = {
  secuencia: string;
  evento_id: string;
  tipo_evento: string;
  version_evento: number;
  cliente_id: string;
  bloqueo_id: string;
  ocurrido_en: Date;
  correlacion_id: string;
  datos: Record<string, unknown>;
  publicado_en: Date | null;
};

describe('eventos de bloqueo en la outbox (spec 176)', () => {
  let base: BaseDePrueba;
  let pool: PoolBd;

  beforeAll(async () => {
    base = await crearBaseDePrueba();
    await migrar({ urlBd: base.urlBd, tiempoBdMs: TIEMPO_BD_MS });
    pool = crearPool({ urlBd: base.urlBd, tiempoBdMs: TIEMPO_BD_MS });
  });

  afterAll(async () => {
    await pool?.end();
    await base?.borrar();
  });

  const autorizacion = (sub: string, roles: string[]) => `Bearer ${armarToken({ claims: { sub, roles } })}`;

  function app() {
    return crearApp({ crearCliente, crearBloqueo, levantarBloqueo, obtenerEstadoCuenta }, { contrato, pool });
  }

  async function clienteConPerfil(): Promise<string> {
    const clienteId = randomUUID();
    const respuesta = await app().inject({
      method: 'POST',
      url: '/api/v1/clientes',
      headers: { authorization: autorizacion(clienteId, ['CLIENTE']), 'idempotency-key': randomUUID() },
      payload: ANA,
    });
    expect(respuesta.statusCode).toBe(201);
    return clienteId;
  }

  const bloquear = (clienteId: string, payload: object, clave = randomUUID()) =>
    app().inject({
      method: 'POST',
      url: `/api/v1/clientes/${clienteId}/bloqueos`,
      headers: { authorization: autorizacion(OPERADOR, ['OPERADOR']), 'idempotency-key': clave },
      payload,
    });

  const levantar = (clienteId: string, bloqueoId: string, motivo = 'Regularizó la situación') =>
    app().inject({
      method: 'PATCH',
      url: `/api/v1/clientes/${clienteId}/bloqueos/${bloqueoId}`,
      headers: { authorization: autorizacion(OPERADOR, ['OPERADOR']) },
      payload: { motivo },
    });

  const eventosDe = async (clienteId: string) =>
    (await pool.query<FilaEvento>('SELECT * FROM eventos_salientes WHERE cliente_id = $1 ORDER BY secuencia', [clienteId])).rows;

  describe('crearBloqueo (T2)', () => {
    it('un 201 deja un bloqueo.creado pendiente, con el hasta, BLOQUEADO y la correlación del pedido', async () => {
      const clienteId = await clienteConPerfil();
      const respuesta = await bloquear(clienteId, { motivo: 'Deuda', hasta: '2099-01-01T00:00:00Z' });
      expect(respuesta.statusCode).toBe(201);
      const bloqueo = respuesta.json();

      const [evento, ...otros] = await eventosDe(clienteId);
      expect(otros).toEqual([]);
      expect(evento).toMatchObject({
        tipo_evento: 'bloqueo.creado',
        version_evento: 1,
        bloqueo_id: bloqueo.bloqueoId,
        correlacion_id: respuesta.headers['x-request-id'],
        publicado_en: null,
      });
      expect(evento?.ocurrido_en.toISOString()).toBe(bloqueo.creadoEn);
      expect(evento?.datos).toEqual({
        clienteId,
        bloqueoId: bloqueo.bloqueoId,
        hasta: '2099-01-01T00:00:00.000Z',
        estadoCuenta: 'BLOQUEADO',
      });
    });

    it('sin hasta, el evento lleva hasta null', async () => {
      const clienteId = await clienteConPerfil();
      expect((await bloquear(clienteId, { motivo: 'Fraude' })).statusCode).toBe(201);
      expect((await eventosDe(clienteId))[0]?.datos).toMatchObject({ hasta: null });
    });

    it('un 422 (hasta pasado) no deja eventos', async () => {
      const clienteId = await clienteConPerfil();
      expect((await bloquear(clienteId, { motivo: 'Deuda', hasta: '2000-01-01T00:00:00Z' })).statusCode).toBe(422);
      expect(await eventosDe(clienteId)).toEqual([]);
    });

    it('un 404 (cliente sin perfil) no deja eventos', async () => {
      const clienteId = randomUUID();
      expect((await bloquear(clienteId, { motivo: 'Deuda' })).statusCode).toBe(404);
      expect(await eventosDe(clienteId)).toEqual([]);
    });

    it('la misma Idempotency-Key dos veces deja un solo evento (RNF-09.176.1)', async () => {
      const clienteId = await clienteConPerfil();
      const clave = randomUUID();
      const primera = await bloquear(clienteId, { motivo: 'Deuda' }, clave);
      const segunda = await bloquear(clienteId, { motivo: 'Deuda' }, clave);
      expect(primera.statusCode).toBe(201);
      expect(segunda.statusCode).toBe(201);
      expect(segunda.json()).toEqual(primera.json());
      expect(await eventosDe(clienteId)).toHaveLength(1);
    });
  });

  describe('levantarBloqueo (T3)', () => {
    it('levantar el único bloqueo deja un bloqueo.levantado ACTIVO, con el levantadoEn de la respuesta', async () => {
      const clienteId = await clienteConPerfil();
      const { bloqueoId } = (await bloquear(clienteId, { motivo: 'Deuda' })).json();
      const respuesta = await levantar(clienteId, bloqueoId);
      expect(respuesta.statusCode).toBe(200);
      const levantado = respuesta.json();

      const eventos = await eventosDe(clienteId);
      expect(eventos.map((e) => e.tipo_evento)).toEqual(['bloqueo.creado', 'bloqueo.levantado']);
      const evento = eventos[1];
      expect(evento).toMatchObject({ bloqueo_id: bloqueoId, correlacion_id: respuesta.headers['x-request-id'], publicado_en: null });
      expect(evento?.ocurrido_en.toISOString()).toBe(levantado.levantadoEn);
      expect(evento?.datos).toEqual({ clienteId, bloqueoId, levantadoEn: levantado.levantadoEn, estadoCuenta: 'ACTIVO' });
    });

    it('con dos bloqueos vigentes, levantar uno deja BLOQUEADO', async () => {
      const clienteId = await clienteConPerfil();
      const { bloqueoId } = (await bloquear(clienteId, { motivo: 'Deuda' })).json();
      expect((await bloquear(clienteId, { motivo: 'Otra deuda' })).statusCode).toBe(201);
      expect((await levantar(clienteId, bloqueoId)).statusCode).toBe(200);
      const eventos = await eventosDe(clienteId);
      expect(eventos.at(-1)).toMatchObject({ tipo_evento: 'bloqueo.levantado', datos: { estadoCuenta: 'BLOQUEADO' } });
    });

    it('un 409 (ya levantado) no deja un segundo evento', async () => {
      const clienteId = await clienteConPerfil();
      const { bloqueoId } = (await bloquear(clienteId, { motivo: 'Deuda' })).json();
      expect((await levantar(clienteId, bloqueoId)).statusCode).toBe(200);
      expect((await levantar(clienteId, bloqueoId)).statusCode).toBe(409);
      expect((await eventosDe(clienteId)).map((e) => e.tipo_evento)).toEqual(['bloqueo.creado', 'bloqueo.levantado']);
    });

    it('un 409 (vencido) no deja evento', async () => {
      const clienteId = await clienteConPerfil();
      const { bloqueoId } = (await bloquear(clienteId, { motivo: 'Deuda', hasta: new Date(Date.now() + 1500).toISOString() })).json();
      await new Promise((listo) => setTimeout(listo, 1600));
      expect((await levantar(clienteId, bloqueoId)).statusCode).toBe(409);
      expect((await eventosDe(clienteId)).map((e) => e.tipo_evento)).toEqual(['bloqueo.creado']);
    });

    it('un 404 (bloqueo de otro cliente) no deja evento', async () => {
      const duenio = await clienteConPerfil();
      const otro = await clienteConPerfil();
      const { bloqueoId } = (await bloquear(duenio, { motivo: 'Deuda' })).json();
      expect((await levantar(otro, bloqueoId)).statusCode).toBe(404);
      expect(await eventosDe(otro)).toEqual([]);
      expect((await eventosDe(duenio)).map((e) => e.tipo_evento)).toEqual(['bloqueo.creado']);
    });
  });
});
