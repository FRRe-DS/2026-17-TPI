import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { migrar } from '../../src/bd/migraciones.js';
import { crearPool, type PoolBd } from '../../src/bd/pool.js';
import { crearDespachador, type Despachador, type LogDespachador } from '../../src/mensajeria/despachador.js';
import { eventoCreado, type EventoNuevo } from '../../src/mensajeria/eventos.js';
import { guardarEvento } from '../../src/mensajeria/outbox.js';
import { crearPublicador, FalloPublicacion, type Publicador } from '../../src/mensajeria/rabbitmq.js';
import { type BaseDePrueba, crearBaseDePrueba } from '../ayudas/bd.js';
import { brokerMudo, CONTRASENA_RABBITMQ, escuchar, levantarRabbitmq, type RabbitmqDePrueba } from '../ayudas/rabbitmq-real.js';
import { puertoLibre } from '../ayudas/redis-real.js';

// Spec 176 (T6): el despachador lee la outbox y publica en RabbitMQ. Las filas se insertan con `guardarEvento`, sin pasar por
// HTTP; el broker es real (RNF-10.176.4, 10.176.6, 10.176.8, RNF-09.176.2, RNF-13.176.2, RNF-14.176.1).

const TIEMPO_BD_MS = 2000;
const TIEMPO_MS = 1000;
const ARRANQUE_MS = 180_000;
const CODIGOS = ['sin-conexion', 'sin-confirmacion', 'tiempo-agotado', 'canal-cerrado'];

type Aviso = { nivel: string; datos: Record<string, unknown>; mensaje: string };

function logDePrueba() {
  const avisos: Aviso[] = [];
  const log: LogDespachador = {
    info: (datos, mensaje) => avisos.push({ nivel: 'info', datos, mensaje }),
    warn: (datos, mensaje) => avisos.push({ nivel: 'warn', datos, mensaje }),
    error: (datos, mensaje) => avisos.push({ nivel: 'error', datos, mensaje }),
  };
  return { log, avisos };
}

const esperar = (ms: number) => new Promise((listo) => setTimeout(listo, ms));

async function hasta(condicion: () => Promise<boolean>, ms = 15_000): Promise<void> {
  const limite = Date.now() + ms;
  while (!(await condicion())) {
    if (Date.now() > limite) throw new Error(`La condición no se cumplió en ${ms} ms`);
    await esperar(100);
  }
}

describe('crearDespachador (spec 176, T6)', () => {
  let base: BaseDePrueba;
  let pool: PoolBd;
  let puerto: number;
  let broker: RabbitmqDePrueba;
  const abiertos: { despachador: Despachador; publicador?: Publicador }[] = [];

  beforeAll(async () => {
    puerto = await puertoLibre();
    broker = await levantarRabbitmq(puerto);
  }, ARRANQUE_MS);

  afterAll(async () => {
    await broker?.contenedor.stop();
  });

  beforeEach(async () => {
    base = await crearBaseDePrueba();
    await migrar({ urlBd: base.urlBd, tiempoBdMs: TIEMPO_BD_MS });
    pool = crearPool({ urlBd: base.urlBd, tiempoBdMs: TIEMPO_BD_MS });
  });

  afterEach(async () => {
    for (const { despachador } of abiertos.splice(0)) await despachador.detener();
    await pool.end();
    await base.borrar();
  });

  // Un despachador con su pool propio de una conexión, como lo arma la app. Con `puerta`, mientras está cerrada el publicador
  // falla con `sin-conexion` sin tocar el broker; abierta, publica de verdad (#193).
  function despachador(opciones: { url?: string; tiempoMs?: number; esperaMaxS?: number; puerta?: { cerrada: boolean } } = {}) {
    const { log, avisos } = logDePrueba();
    const url = 'url' in opciones ? opciones.url : broker.url;
    const real = url === undefined ? undefined : crearPublicador({ url, tiempoMs: opciones.tiempoMs ?? TIEMPO_MS });
    const { puerta } = opciones;
    const publicador: Publicador | undefined = real && puerta
      ? { publicar: (sobre) => (puerta.cerrada ? Promise.reject(new FalloPublicacion('sin-conexion')) : real.publicar(sobre)), cerrar: () => real.cerrar() }
      : real;
    const creado = crearDespachador({
      bd: crearPool({ urlBd: base.urlBd, tiempoBdMs: TIEMPO_BD_MS, maximo: 1 }),
      publicador,
      log,
      esperaMaxS: opciones.esperaMaxS ?? 1,
      intervaloMs: 200,
    });
    abiertos.push({ despachador: creado, publicador });
    return { despachador: creado, avisos };
  }

  async function guardar(cantidad: number, clientes = 1): Promise<EventoNuevo[]> {
    const ids = Array.from({ length: clientes }, () => randomUUID());
    const eventos: EventoNuevo[] = [];
    for (let i = 0; i < cantidad; i += 1) {
      const evento = eventoCreado({ bloqueoId: randomUUID(), creadoEn: new Date().toISOString() }, ids[i % clientes] as string, `corr-${i}`);
      await guardarEvento((sql, parametros) => pool.query(sql, parametros), evento);
      eventos.push(evento);
    }
    return eventos;
  }

  const filas = async () =>
    (
      await pool.query<{ evento_id: string; publicado_en: Date | null; intentos: number; ultimo_fallo: string | null }>(
        'SELECT evento_id, publicado_en, intentos, ultimo_fallo FROM eventos_salientes ORDER BY secuencia',
      )
    ).rows;

  const pendientes = async () => (await filas()).filter((fila) => fila.publicado_en === null).length;

  it('publica los pendientes en orden de secuencia, los marca y no los vuelve a publicar', async () => {
    const consumidor = await escuchar(broker.url);
    try {
      const eventos = await guardar(5);
      const { despachador: d } = despachador();
      await d.iniciar();
      const recibidos = await consumidor.esperar(5);
      expect(recibidos.map((r) => r.cuerpo.eventoId)).toEqual(eventos.map((e) => e.eventoId));
      expect(recibidos[0]?.cuerpo).toMatchObject({ tipoEvento: 'bloqueo.creado', versionEvento: 1, correlacionId: 'corr-0' });
      await hasta(async () => (await pendientes()) === 0);
      await esperar(800);
      expect(consumidor.recibidos).toHaveLength(5);
    } finally {
      await consumidor.cerrar();
    }
  });

  it('más de un lote (60 eventos) sale completo y en orden', async () => {
    const consumidor = await escuchar(broker.url);
    try {
      const eventos = await guardar(60, 3);
      const { despachador: d } = despachador();
      await d.iniciar();
      const recibidos = await consumidor.esperar(60, 20_000);
      expect(recibidos.map((r) => r.cuerpo.eventoId)).toEqual(eventos.map((e) => e.eventoId));
      await hasta(async () => (await pendientes()) === 0);
    } finally {
      await consumidor.cerrar();
    }
  });

  it('sin publicador, iniciar avisa con la cantidad pendiente y no programa ciclos', async () => {
    await guardar(3);
    const { despachador: d, avisos } = despachador({ url: undefined });
    await d.iniciar();
    expect(avisos).toEqual([expect.objectContaining({ nivel: 'warn', datos: { pendientes: 3 } })]);
    expect(avisos[0]?.mensaje).toMatch(/M2_RABBITMQ_URL/);
    await esperar(600);
    expect(await pendientes()).toBe(3);
    expect(avisos).toHaveLength(1);
  });

  it('con eventos pendientes al iniciar, lo avisa (RNF-14.176.1)', async () => {
    await guardar(2);
    const { despachador: d, avisos } = despachador();
    await d.iniciar();
    expect(avisos[0]).toMatchObject({ nivel: 'warn', datos: { pendientes: 2 } });
  });

  it('sin pendientes al iniciar, no avisa', async () => {
    const { despachador: d, avisos } = despachador();
    await d.iniciar();
    expect(avisos).toEqual([]);
  });

  it('con el broker detenido, quedan pendientes con su fallo; al volver, salen todos en orden con el mismo eventoId', async () => {
    const eventos = await guardar(4, 2);
    await broker.contenedor.stop();
    const puerta = { cerrada: false };
    const { despachador: d, avisos } = despachador({ esperaMaxS: 1, puerta });
    await d.iniciar();
    await hasta(async () => ((await filas())[0]?.intentos ?? 0) > 0);
    const [primera, ...resto] = await filas();
    expect(primera?.publicado_en).toBeNull();
    expect(primera?.intentos).toBeGreaterThan(0);
    expect(CODIGOS).toContain(primera?.ultimo_fallo);
    // Se corta el lote en el primer fallo: los demás ni se intentan.
    expect(resto.every((fila) => fila.publicado_en === null)).toBe(true);
    const fallos = avisos.filter((aviso) => aviso.mensaje.includes('No se pudo publicar'));
    expect(fallos.length).toBeGreaterThan(0);
    for (const fallo of fallos) {
      expect(fallo.datos).toMatchObject({ pendientes: 4 });
      expect(CODIGOS).toContain(fallo.datos.motivo);
      expect(JSON.stringify(fallo)).not.toMatch(new RegExp(`${eventos[0]!.clienteId}|${CONTRASENA_RABBITMQ}`));
    }

    // El broker que vuelve es uno nuevo, sin colas, y el exchange descarta lo que llega sin una cola enlazada (RNF-10.176.7,
    // spec 176). Si el despachador publicara antes de que el consumidor enlace la suya, los eventos se perderían y la prueba
    // fallaría sin un error del despachador (#193): la puerta lo frena hasta entonces, y al abrirla el publicador real se conecta
    // por primera vez, después de los intentos fallidos. Un `publicar` en vuelo al cerrarla termina en `TIEMPO_MS` como mucho: se
    // espera ese tope antes de levantar el broker nuevo, así ninguno llega a él (revisión de #194).
    puerta.cerrada = true;
    await esperar(TIEMPO_MS);
    broker = await levantarRabbitmq(puerto);
    const consumidor = await escuchar(broker.url);
    puerta.cerrada = false;
    try {
      const recibidos = await consumidor.esperar(4, 30_000);
      expect(recibidos.map((r) => r.cuerpo.eventoId)).toEqual(eventos.map((e) => e.eventoId));
      await hasta(async () => (await pendientes()) === 0);
    } finally {
      await consumidor.cerrar();
    }
  }, ARRANQUE_MS);

  // Revisión de 176/V: la espera crece con cada fallo seguido (RNF-09.176.2) y hay un aviso por espera, no más (RNF-14.176.1).
  it('con el broker rechazando conexiones, espera 1, 2 y 4 s entre intentos, con un aviso por intento', async () => {
    await guardar(1);
    const cerrado = await puertoLibre();
    const { despachador: d, avisos } = despachador({ url: `amqp://m2:${CONTRASENA_RABBITMQ}@127.0.0.1:${cerrado}`, esperaMaxS: 60 });
    const fallos = () => avisos.filter((aviso) => aviso.mensaje === 'No se pudo publicar un evento de bloqueo');
    await d.iniciar();
    await hasta(async () => fallos().length >= 3, 10_000);
    await d.detener();
    expect(fallos().slice(0, 3).map((aviso) => aviso.datos.reintentoEnS)).toEqual([1, 2, 4]);
    expect(fallos().length).toBe((await filas())[0]?.intentos);
  });

  it('detener() en medio de un lote con el broker mudo termina enseguida, sin fallo, y otro despachador lo publica después', async () => {
    const mudo = await brokerMudo();
    try {
      await guardar(1);
      const { despachador: d } = despachador({ url: mudo.url, tiempoMs: 30_000 });
      await d.iniciar();
      await esperar(400);
      const inicio = performance.now();
      await d.detener();
      expect(performance.now() - inicio).toBeLessThan(1000);
      expect(await filas()).toEqual([expect.objectContaining({ publicado_en: null, intentos: 0, ultimo_fallo: null })]);
    } finally {
      await mudo.cerrar();
    }

    const consumidor = await escuchar(broker.url);
    try {
      const { despachador: otro } = despachador();
      await otro.iniciar();
      const [recibido] = await consumidor.esperar(1);
      expect(recibido?.cuerpo.eventoId).toBe((await filas())[0]?.evento_id);
    } finally {
      await consumidor.cerrar();
    }
  });

  it('detener() dos veces no falla', async () => {
    const { despachador: d } = despachador();
    await d.iniciar();
    await d.detener();
    await d.detener();
  });
});
