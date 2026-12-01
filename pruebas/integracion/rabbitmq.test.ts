import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Sobre } from '../../src/mensajeria/eventos.js';
import { crearPublicador, EXCHANGE, FalloPublicacion } from '../../src/mensajeria/rabbitmq.js';
import { brokerMudo, CONTRASENA_RABBITMQ, escuchar, levantarRabbitmq, type RabbitmqDePrueba, rabbitmqctl } from '../ayudas/rabbitmq-real.js';
import { puertoLibre } from '../ayudas/redis-real.js';

// Spec 176 (RNF-10.176.4, 10.176.7, RNF-13.176.2, RNF-19.176.1): el publicador contra un RabbitMQ real y contra un broker mudo.

const TIEMPO_MS = 1000;
const MARGEN_MS = 500;
const ARRANQUE_MS = 180_000;

const sobre = (tipoEvento: Sobre['tipoEvento'] = 'bloqueo.creado'): Sobre => ({
  eventoId: randomUUID(),
  tipoEvento,
  versionEvento: 1,
  ocurridoEn: new Date().toISOString(),
  correlacionId: 'corr-rabbitmq',
  datos: { clienteId: randomUUID(), bloqueoId: randomUUID(), hasta: null, estadoCuenta: 'BLOQUEADO' },
});

// El error con el que rechaza `promesa`, o falla si resuelve.
async function rechazo(promesa: Promise<unknown>): Promise<FalloPublicacion> {
  try {
    await promesa;
  } catch (error) {
    if (error instanceof FalloPublicacion) return error;
    throw error;
  }
  throw new Error('La publicación resolvió y se esperaba un rechazo');
}

describe('crearPublicador con RabbitMQ (spec 176, T5)', () => {
  let puerto: number;
  let broker: RabbitmqDePrueba;

  beforeAll(async () => {
    puerto = await puertoLibre();
    broker = await levantarRabbitmq(puerto);
  }, ARRANQUE_MS);

  afterAll(async () => {
    await broker?.contenedor.stop();
  });

  it('declara el exchange m2.events, topic y durable, y ninguna cola', async () => {
    const publicador = crearPublicador({ url: broker.url, tiempoMs: TIEMPO_MS });
    try {
      expect((await rabbitmqctl(broker.contenedor, 'list_exchanges', 'name')).flat()).not.toContain(EXCHANGE);
      await publicador.publicar(sobre());
      const exchanges = await rabbitmqctl(broker.contenedor, 'list_exchanges', 'name', 'type', 'durable');
      expect(exchanges).toContainEqual([EXCHANGE, 'topic', 'true']);
      expect(await rabbitmqctl(broker.contenedor, 'list_queues', 'name')).toEqual([]);
    } finally {
      await publicador.cerrar();
    }
  });

  it('publica con la routing key del tipo, persistente, JSON, messageId y appId M2', async () => {
    const consumidor = await escuchar(broker.url);
    const publicador = crearPublicador({ url: broker.url, tiempoMs: TIEMPO_MS });
    try {
      const creado = sobre('bloqueo.creado');
      const levantado = sobre('bloqueo.levantado');
      await publicador.publicar(creado);
      await publicador.publicar(levantado);
      const [primero, segundo] = await consumidor.esperar(2);
      expect(primero?.routingKey).toBe('bloqueo.creado');
      expect(segundo?.routingKey).toBe('bloqueo.levantado');
      expect(primero?.cuerpo).toEqual(creado);
      expect(primero?.mensaje.properties).toMatchObject({
        deliveryMode: 2,
        contentType: 'application/json',
        messageId: creado.eventoId,
        appId: 'M2',
      });
      // Solo la cola del consumidor: M2 no crea colas (RNF-10.176.7).
      expect(await rabbitmqctl(broker.contenedor, 'list_queues', 'name')).toHaveLength(1);
    } finally {
      await publicador.cerrar();
      await consumidor.cerrar();
    }
  });

  it('con el broker detenido rechaza con sin-conexion y, al volver, el siguiente publicar reconecta solo', async () => {
    const publicador = crearPublicador({ url: broker.url, tiempoMs: TIEMPO_MS });
    try {
      await publicador.publicar(sobre());
      await broker.contenedor.stop();
      const error = await rechazo(publicador.publicar(sobre()));
      expect(error.codigo).toBe('sin-conexion');
      expect(`${error.message} ${error.stack} ${JSON.stringify(error)}`).not.toContain(CONTRASENA_RABBITMQ);

      broker = await levantarRabbitmq(puerto);
      const consumidor = await escuchar(broker.url);
      try {
        const nuevo = sobre();
        await publicador.publicar(nuevo);
        const [recibido] = await consumidor.esperar(1);
        expect(recibido?.cuerpo.eventoId).toBe(nuevo.eventoId);
      } finally {
        await consumidor.cerrar();
      }
    } finally {
      await publicador.cerrar();
    }
  }, ARRANQUE_MS);

  it('después de cerrar, publicar rechaza con canal-cerrado', async () => {
    const publicador = crearPublicador({ url: broker.url, tiempoMs: TIEMPO_MS });
    await publicador.publicar(sobre());
    await publicador.cerrar();
    expect((await rechazo(publicador.publicar(sobre()))).codigo).toBe('canal-cerrado');
  });
});

describe('crearPublicador con un broker que no contesta (spec 176, T5)', () => {
  it('rechaza con tiempo-agotado en tiempoMs más un margen, sin la contraseña', async () => {
    const mudo = await brokerMudo();
    const publicador = crearPublicador({ url: mudo.url, tiempoMs: TIEMPO_MS });
    try {
      const inicio = performance.now();
      const error = await rechazo(publicador.publicar(sobre()));
      const duracion = performance.now() - inicio;
      expect(error.codigo).toBe('tiempo-agotado');
      expect(duracion).toBeGreaterThanOrEqual(TIEMPO_MS - 20);
      expect(duracion).toBeLessThan(TIEMPO_MS + MARGEN_MS);
      expect(`${error.message} ${error.stack} ${JSON.stringify(error)}`).not.toContain(CONTRASENA_RABBITMQ);
    } finally {
      await publicador.cerrar();
      await mudo.cerrar();
    }
  });

  it('cerrar() en medio de un publicar lo rechaza con canal-cerrado en menos de 500 ms', async () => {
    const mudo = await brokerMudo();
    const publicador = crearPublicador({ url: mudo.url, tiempoMs: 30_000 });
    try {
      const publicacion = rechazo(publicador.publicar(sobre()));
      await new Promise((listo) => setTimeout(listo, 100));
      const inicio = performance.now();
      const cierre = publicador.cerrar();
      const error = await publicacion;
      await cierre;
      expect(error.codigo).toBe('canal-cerrado');
      expect(performance.now() - inicio).toBeLessThan(500);
    } finally {
      await mudo.cerrar();
    }
  });
});
