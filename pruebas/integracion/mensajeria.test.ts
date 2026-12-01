import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, onTestFinished } from 'vitest';
import type { Config } from '../../src/config.js';
import { migrar } from '../../src/bd/migraciones.js';
import { crearPool, type PoolBd } from '../../src/bd/pool.js';
import { crearBloqueo, crearCliente, levantarBloqueo, obtenerEstadoCuenta } from '../../src/clientes/operaciones.js';
import { cargarContrato } from '../../src/contrato/cargar.js';
import { crearDespachador } from '../../src/mensajeria/despachador.js';
import { eventoCreado } from '../../src/mensajeria/eventos.js';
import { guardarEvento } from '../../src/mensajeria/outbox.js';
import { crearPublicador } from '../../src/mensajeria/rabbitmq.js';
import { verificarSalud } from '../../src/salud.js';
import { crearApp } from '../ayudas/app.js';
import { type BaseDePrueba, crearBaseDePrueba } from '../ayudas/bd.js';
import { capturarLogs } from '../ayudas/logs.js';
import { brokerMudo, escuchar, levantarRabbitmq, type RabbitmqDePrueba, USUARIO_RABBITMQ } from '../ayudas/rabbitmq-real.js';
import { puertoLibre } from '../ayudas/redis-real.js';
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

  const obtenerEstadoReal = async (clienteId: string) =>
    (
      await app().inject({
        method: 'GET',
        url: `/api/v1/clientes/${clienteId}/estado-cuenta`,
        headers: { authorization: autorizacion(OPERADOR, ['OPERADOR']) },
      })
    ).json().estado;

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

    // Revisión de #188 (Codacy): la vigencia y el levantadoEn se miden después de esperar la traba del cliente, no al empezar la
    // transacción. Un bloqueo que vence mientras el levantamiento espera ya no se levanta.
    it('un bloqueo que vence mientras el levantamiento espera la traba del cliente da 409 y no deja evento', async () => {
      const clienteId = await clienteConPerfil();
      const { bloqueoId } = (await bloquear(clienteId, { motivo: 'Deuda', hasta: new Date(Date.now() + 600).toISOString() })).json();
      const otra = await pool.connect();
      try {
        await otra.query('BEGIN');
        await otra.query('SELECT 1 FROM clientes WHERE cliente_id = $1 FOR NO KEY UPDATE', [clienteId]);
        const pendiente = levantar(clienteId, bloqueoId);
        await new Promise((listo) => setTimeout(listo, 1000));
        await otra.query('COMMIT');
        expect((await pendiente).statusCode).toBe(409);
      } finally {
        otra.release();
      }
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

  // T7: la app crea el despachador y lo detiene al cerrarse; acá se lo inicia a mano, como lo hace `arrancar` después de listen.
  describe('con el despachador en la app (T7)', () => {
    let puerto: number;
    let broker: RabbitmqDePrueba;
    const ARRANQUE_MS = 180_000;

    beforeAll(async () => {
      puerto = await puertoLibre();
      broker = await levantarRabbitmq(puerto);
    }, ARRANQUE_MS);

    afterAll(async () => {
      await broker?.contenedor.stop();
    });

    async function appConMensajeria(mensajeria: Partial<Config['mensajeria']>, opciones: { pool?: PoolBd } = {}) {
      const logs = capturarLogs();
      const config = { urlBd: base.urlBd, mensajeria: { url: broker.url, tiempoMs: 1000, esperaMaxS: 1, ...mensajeria } };
      const instancia = crearApp(
        { crearCliente, crearBloqueo, levantarBloqueo, obtenerEstadoCuenta, verificarSalud },
        { contrato, pool: opciones.pool ?? pool, config, flujoLog: logs.flujo },
      );
      // Cada app se cierra al terminar su prueba: si no, su despachador seguiría publicando durante las siguientes.
      onTestFinished(() => instancia.close());
      await instancia.ready();
      await instancia.despachador.iniciar();
      const pedir = (metodo: 'POST' | 'PATCH', url: string, payload: object) =>
        instancia.inject({
          method: metodo,
          url,
          headers: { authorization: autorizacion(OPERADOR, ['OPERADOR']), 'idempotency-key': randomUUID() },
          payload,
        });
      return { instancia, logs, pedir };
    }

    it('un bloqueo y su levantamiento llegan a la cola en orden, con la correlación de cada pedido', async () => {
      const consumidor = await escuchar(broker.url);
      try {
        const clienteId = await clienteConPerfil();
        const { pedir } = await appConMensajeria({});
        const alta = await pedir('POST', `/api/v1/clientes/${clienteId}/bloqueos`, { motivo: 'Motivo privado: Juan Pérez' });
        expect(alta.statusCode).toBe(201);
        const levantamiento = await pedir('PATCH', `/api/v1/clientes/${clienteId}/bloqueos/${alta.json().bloqueoId}`, { motivo: 'Pagó' });
        expect(levantamiento.statusCode).toBe(200);

        // La base es la de todo el archivo: el despachador también publica los pendientes de las pruebas anteriores.
        const deEste = () => consumidor.recibidos.filter((r) => (r.cuerpo.datos as { clienteId: string }).clienteId === clienteId);
        await expect.poll(() => deEste().length, { timeout: 10_000 }).toBe(2);
        const recibidos = deEste();
        expect(recibidos.map((r) => r.routingKey)).toEqual(['bloqueo.creado', 'bloqueo.levantado']);
        expect(recibidos[0]?.cuerpo.correlacionId).toBe(alta.headers['x-request-id']);
        expect(recibidos[1]?.cuerpo.correlacionId).toBe(levantamiento.headers['x-request-id']);
        expect(recibidos[1]?.cuerpo.datos).toMatchObject({ estadoCuenta: 'ACTIVO' });
        await expect.poll(async () => (await eventosDe(clienteId)).every((e) => e.publicado_en !== null), { timeout: 5000 }).toBe(true);
      } finally {
        await consumidor.cerrar();
      }
    });

    it('con el broker detenido, bloquear y levantar responden como siempre, /health también, y al volver salen los pendientes', async () => {
      const clienteId = await clienteConPerfil();
      const { instancia, pedir } = await appConMensajeria({});
      await broker.contenedor.stop();
      try {
        const alta = await pedir('POST', `/api/v1/clientes/${clienteId}/bloqueos`, { motivo: 'Deuda' });
        expect(alta.statusCode).toBe(201);
        expect((await pedir('PATCH', `/api/v1/clientes/${clienteId}/bloqueos/${alta.json().bloqueoId}`, { motivo: 'Pagó' })).statusCode).toBe(200);
        expect((await instancia.inject({ method: 'GET', url: '/health' })).statusCode).toBe(200);
        expect((await eventosDe(clienteId)).map((e) => e.publicado_en)).toEqual([null, null]);
      } finally {
        broker = await levantarRabbitmq(puerto);
      }
      const consumidor = await escuchar(broker.url);
      try {
        await expect.poll(async () => (await eventosDe(clienteId)).every((e) => e.publicado_en !== null), { timeout: 20_000 }).toBe(true);
      } finally {
        await consumidor.cerrar();
      }
    }, ARRANQUE_MS);

    it('sin M2_RABBITMQ_URL los bloqueos funcionan, quedan pendientes y el arranque lo dice en el log', async () => {
      const clienteId = await clienteConPerfil();
      const { pedir, logs } = await appConMensajeria({ url: undefined });
      expect((await pedir('POST', `/api/v1/clientes/${clienteId}/bloqueos`, { motivo: 'Deuda' })).statusCode).toBe(201);
      expect(logs.lineas().some((linea) => String(linea.msg).includes('M2_RABBITMQ_URL'))).toBe(true);
      await new Promise((listo) => setTimeout(listo, 300));
      expect((await eventosDe(clienteId))[0]?.publicado_en).toBeNull();
    });

    it('con un broker mudo, un POST de bloqueo responde enseguida, también con el pool de los pedidos en una conexión', async () => {
      const mudo = await brokerMudo();
      const unaConexion = crearPool({ urlBd: base.urlBd, tiempoBdMs: TIEMPO_BD_MS, maximo: 1 });
      try {
        const clienteId = await clienteConPerfil();
        const { pedir } = await appConMensajeria({ url: mudo.url, tiempoMs: 30_000 }, { pool: unaConexion });
        // El primero deja un evento pendiente; el despachador lo toma y queda esperando al broker mudo.
        expect((await pedir('POST', `/api/v1/clientes/${clienteId}/bloqueos`, { motivo: 'Deuda' })).statusCode).toBe(201);
        await new Promise((listo) => setTimeout(listo, 1500));
        const inicio = performance.now();
        const segundo = await pedir('POST', `/api/v1/clientes/${clienteId}/bloqueos`, { motivo: 'Otra' });
        expect(segundo.statusCode).toBe(201);
        expect(performance.now() - inicio).toBeLessThan(500);
      } finally {
        await unaConexion.end();
        await mudo.cerrar();
      }
    });

    // T8: lo que se garantiza en la base y no solo en el código (RNF-08.176.1, RNF-08.176.2, RNF-10.176.6, RNF-19.176.1).
    describe('concurrencia, dos instancias y privacidad (T8)', () => {
      it('20 rondas de levantar B1 y crear B2 a la vez: los estados de los eventos, en orden, terminan en el estado real', async () => {
        const { pedir } = await appConMensajeria({ url: undefined });
        for (let ronda = 0; ronda < 20; ronda += 1) {
          const clienteId = await clienteConPerfil();
          const b1 = (await pedir('POST', `/api/v1/clientes/${clienteId}/bloqueos`, { motivo: 'B1' })).json();
          const [levantamiento, alta] = await Promise.all([
            pedir('PATCH', `/api/v1/clientes/${clienteId}/bloqueos/${b1.bloqueoId}`, { motivo: 'Fin B1' }),
            pedir('POST', `/api/v1/clientes/${clienteId}/bloqueos`, { motivo: 'B2' }),
          ]);
          expect([levantamiento.statusCode, alta.statusCode]).toEqual([200, 201]);

          const eventos = await eventosDe(clienteId);
          expect(eventos).toHaveLength(3);
          // Aplicar los estados en orden de secuencia termina en lo mismo que el estado de cuenta.
          const ultimo = eventos.at(-1)?.datos.estadoCuenta;
          const estadoReal = await obtenerEstadoReal(clienteId);
          expect(ultimo).toBe(estadoReal);
          expect(estadoReal).toBe('BLOQUEADO');
          // Si el alta de B2 se confirmó antes que el levantamiento, el levantamiento no puede decir ACTIVO.
          const tipos = eventos.map((e) => e.tipo_evento);
          const levantado = eventos.find((e) => e.tipo_evento === 'bloqueo.levantado');
          const b2Antes = tipos.lastIndexOf('bloqueo.creado') < tipos.indexOf('bloqueo.levantado');
          expect(levantado?.datos.estadoCuenta).toBe(b2Antes ? 'BLOQUEADO' : 'ACTIVO');
          // Por cliente, ocurridoEn crece en el orden de la outbox (revisión de #188).
          const instantes = eventos.map((e) => e.ocurrido_en.getTime());
          expect(instantes).toEqual([...instantes].sort((a, b) => a - b));
        }
      }, 60_000);

      it('dos despachadores sobre la misma base y el mismo broker: cada eventoId llega una vez y, por cliente, en orden', async () => {
        const consumidor = await escuchar(broker.url);
        const clientes = Array.from({ length: 5 }, () => randomUUID());
        const guardados: { eventoId: string; clienteId: string }[] = [];
        for (let i = 0; i < 100; i += 1) {
          const clienteId = clientes[i % 5] as string;
          const evento = eventoCreado({ bloqueoId: randomUUID(), creadoEn: new Date().toISOString() }, clienteId, `dos-${i}`);
          await guardarEvento((sql, parametros) => pool.query(sql, parametros), evento);
          guardados.push({ eventoId: evento.eventoId, clienteId });
        }
        const despachadores = [0, 1].map(() =>
          crearDespachador({
            bd: crearPool({ urlBd: base.urlBd, tiempoBdMs: TIEMPO_BD_MS, maximo: 1 }),
            publicador: crearPublicador({ url: broker.url, tiempoMs: 2000 }),
            log: { info: () => {}, warn: () => {}, error: () => {} },
            esperaMaxS: 1,
            intervaloMs: 50,
          }),
        );
        try {
          await Promise.all(despachadores.map((d) => d.iniciar()));
          const nuestros = new Set(guardados.map((g) => g.eventoId));
          const deEstos = () => consumidor.recibidos.filter((r) => nuestros.has(r.cuerpo.eventoId as string));
          await expect.poll(() => deEstos().length, { timeout: 30_000 }).toBeGreaterThanOrEqual(100);
          // Un poco más, por si alguno saliera dos veces.
          await new Promise((listo) => setTimeout(listo, 1000));
          const recibidos = deEstos().map((r) => r.cuerpo.eventoId as string);
          expect(recibidos).toHaveLength(100);
          expect(new Set(recibidos).size).toBe(100);
          for (const clienteId of clientes) {
            const esperados = guardados.filter((g) => g.clienteId === clienteId).map((g) => g.eventoId);
            expect(recibidos.filter((id) => esperados.includes(id))).toEqual(esperados);
          }
        } finally {
          await Promise.all(despachadores.map((d) => d.detener()));
          await consumidor.cerrar();
        }
      }, 60_000);

      it('los mensajes no llevan el motivo ni el sub del operador, y el log no tiene la contraseña del broker', async () => {
        const consumidor = await escuchar(broker.url);
        try {
          const clienteId = await clienteConPerfil();
          const { pedir, instancia } = await appConMensajeria({});
          const alta = await pedir('POST', `/api/v1/clientes/${clienteId}/bloqueos`, { motivo: 'Centinela-motivo-alta Juan Pérez' });
          await pedir('PATCH', `/api/v1/clientes/${clienteId}/bloqueos/${alta.json().bloqueoId}`, { motivo: 'Centinela-motivo-levantamiento' });
          const deEste = () => consumidor.recibidos.filter((r) => (r.cuerpo.datos as { clienteId: string }).clienteId === clienteId);
          await expect.poll(() => deEste().length, { timeout: 10_000 }).toBe(2);
          for (const { mensaje } of deEste()) {
            const texto = `${mensaje.content.toString('utf8')} ${JSON.stringify(mensaje.properties)}`;
            for (const prohibido of ['Centinela-motivo', 'Juan', OPERADOR, 'motivo', 'creadoPor', 'levantadoPor']) expect(texto).not.toContain(prohibido);
          }
          // Su despachador publicaría el evento de abajo antes que el de la contraseña equivocada.
          await instancia.close();
        } finally {
          await consumidor.cerrar();
        }

        // Con una contraseña equivocada, el despachador falla y lo registra: la línea no tiene esa contraseña.
        const CENTINELA = 'contrasena-equivocada-centinela';
        const urlMala = broker.url.replace(/:[^:@/]+@/, `:${CENTINELA}@`);
        expect(urlMala).toContain(`${USUARIO_RABBITMQ}:${CENTINELA}@`);
        const clienteId = await clienteConPerfil();
        const { pedir, logs } = await appConMensajeria({ url: urlMala });
        expect((await pedir('POST', `/api/v1/clientes/${clienteId}/bloqueos`, { motivo: 'Deuda' })).statusCode).toBe(201);
        await expect.poll(() => logs.lineas().some((l) => String(l.msg).includes('No se pudo publicar')), { timeout: 10_000 }).toBe(true);
        expect(logs.texto()).not.toContain(CENTINELA);
      }, 60_000);
    });
  });
});
