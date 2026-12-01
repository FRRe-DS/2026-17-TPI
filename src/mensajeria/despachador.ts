import type { PoolBd } from '../bd/pool.js';
import { type Consultar, transaccion } from '../bd/transaccion.js';
import { sobreDe } from './eventos.js';
import { contarPendientes, marcarFallo, marcarPublicado, pendientes } from './outbox.js';
import { FalloPublicacion, type Publicador } from './rabbitmq.js';

// El despachador de la spec 176 (plan, Lógica): lee los eventos pendientes de la outbox en orden y los publica en RabbitMQ.
// Corre dentro de M2, en su propio pool de una conexión: mientras espera al broker no le quita conexiones a los pedidos HTTP
// (RNF-13.176.1). Una sola instancia publica a la vez, gracias a un candado de PostgreSQL (RNF-08.176.2).

// El candado de transacción que toma cada ciclo. Se libera solo con el COMMIT o el ROLLBACK, así que una instancia que se cae
// no lo deja tomado. Es distinto del de node-pg-migrate.
export const CANDADO_M2_EVENTOS = 1_760_176;

// Cuántos eventos lee cada ciclo, y cada cuánto vuelve a mirar si no hay más.
const LOTE = 50;
const INTERVALO_MS = 1000;

// Lo que el despachador escribe en el log: un objeto con los datos y el mensaje, como pino. Nunca datos de clientes
// (RNF-14.176.1, RNF-19.176.1).
export type LogDespachador = {
  info(datos: Record<string, unknown>, mensaje: string): void;
  warn(datos: Record<string, unknown>, mensaje: string): void;
  error(datos: Record<string, unknown>, mensaje: string): void;
};

export type Despachador = {
  // Avisa si hay pendientes (o si no hay broker) y programa el primer ciclo. Espera solo la consulta de la cantidad, acotada por
  // el tiempo de base, nunca al broker. No rechaza: un error de la base queda en el log.
  iniciar(): Promise<void>;
  // Deja de publicar sin esperar la confirmación en curso y cierra el pool propio. Se puede llamar más de una vez.
  detener(): Promise<void>;
};

type ResultadoCiclo = 'detenido' | 'hay-mas' | 'al-dia' | 'ocupado' | { fallo: string };

// La espera en segundos después de `fallos` fallos seguidos: 1, 2, 4, … hasta `maxS` (RNF-09.176.2).
export function esperaTrasFallo(fallos: number, maxS: number): number {
  if (fallos <= 0) return 0;
  return Math.min(2 ** Math.min(fallos - 1, 30), maxS);
}

// El código de un fallo, para la fila y el log. Nunca el mensaje del error (RNF-19.176.1).
const codigoDe = (error: unknown): string => (error instanceof FalloPublicacion ? error.codigo : 'base-no-disponible');

export function crearDespachador({
  bd,
  publicador,
  log,
  esperaMaxS,
  intervaloMs = INTERVALO_MS,
}: {
  bd: PoolBd;
  publicador: Publicador | undefined;
  log: LogDespachador;
  esperaMaxS: number;
  intervaloMs?: number;
}): Despachador {
  let fallos = 0;
  let temporizador: NodeJS.Timeout | undefined;
  let cicloEnCurso: Promise<void> | undefined;
  let deteniendo = false;
  let detenido: Promise<void> | undefined;

  const consultar: Consultar = (sql, parametros) => bd.consultar(sql, parametros);
  let poolCerrado: Promise<void> | undefined;
  const cerrarPool = () => (poolCerrado ??= bd.end());
  const cantidadPendiente = () => contarPendientes(consultar).catch(() => undefined);

  function programar(ms: number) {
    if (deteniendo) return;
    temporizador = setTimeout(() => {
      cicloEnCurso = correr().finally(() => {
        cicloEnCurso = undefined;
      });
    }, ms);
    // El despachador no mantiene vivo el proceso: lo detiene el apagado ordenado.
    temporizador.unref();
  }

  // Un ciclo, en una transacción de la conexión propia: el candado, el lote y la marca de cada evento confirmado. Corta en el
  // primer fallo, así nada sale antes que un evento que falló (RNF-10.176.6). La transacción confirma lo que alcanzó a marcar.
  async function ciclo(publicar: Publicador): Promise<ResultadoCiclo> {
    return transaccion(bd, async (dentro) => {
      const { rows } = await dentro<{ tomado: boolean }>('SELECT pg_try_advisory_xact_lock($1) AS tomado', [CANDADO_M2_EVENTOS]);
      if (!rows[0]?.tomado) return 'ocupado';
      const lote = await pendientes(dentro, LOTE);
      for (const evento of lote) {
        if (deteniendo) return 'detenido';
        try {
          await publicar.publicar(sobreDe(evento));
        } catch (error) {
          // `cerrar()` cortó la publicación al apagarse: no es un fallo, y el evento queda como estaba.
          if (deteniendo) return 'detenido';
          const motivo = codigoDe(error);
          await marcarFallo(dentro, evento.secuencia, motivo);
          return { fallo: motivo };
        }
        await marcarPublicado(dentro, evento.secuencia);
      }
      return lote.length === LOTE ? 'hay-mas' : 'al-dia';
    });
  }

  async function correr(): Promise<void> {
    if (publicador === undefined || deteniendo) return;
    let resultado: ResultadoCiclo;
    try {
      resultado = await ciclo(publicador);
    } catch (error) {
      resultado = deteniendo ? 'detenido' : { fallo: codigoDe(error) };
    }
    if (resultado === 'detenido') return;
    if (typeof resultado === 'object') {
      fallos += 1;
      const espera = esperaTrasFallo(fallos, esperaMaxS);
      // Uno por espera (RNF-14.176.1): la cantidad pendiente y el código, sin datos de clientes.
      log.warn({ pendientes: await cantidadPendiente(), motivo: resultado.fallo, reintentoEnS: espera }, 'No se pudo publicar un evento de bloqueo');
      programar(espera * 1000);
      return;
    }
    fallos = 0;
    programar(resultado === 'hay-mas' ? 0 : intervaloMs);
  }

  return {
    async iniciar() {
      const cantidad = await cantidadPendiente();
      if (publicador === undefined) {
        // Sin broker es una configuración válida, como sin Redis: un aviso si hay eventos esperando, y si no, una línea de info.
        // El pool propio ya no se usa: se cierra para no dejar una sesión abierta en la base.
        const nivel = cantidad === 0 ? 'info' : 'warn';
        log[nivel]({ pendientes: cantidad }, 'Sin M2_RABBITMQ_URL: los eventos de bloqueo quedan pendientes en la base');
        await cerrarPool();
        return;
      }
      // Sin la cantidad no se sabe si hay pendientes: el aviso dice eso, y el primer ciclo lo vuelve a intentar.
      if (cantidad === undefined) log.warn({ motivo: 'base-no-disponible' }, 'No se pudieron contar los eventos de bloqueo pendientes');
      else if (cantidad > 0) log.warn({ pendientes: cantidad }, 'Hay eventos de bloqueo sin publicar');
      programar(0);
    },

    detener() {
      detenido ??= (async () => {
        deteniendo = true;
        clearTimeout(temporizador);
        // Corta en el momento la publicación en curso: el ciclo ya no espera al broker, solo su COMMIT (RNF-13.176.2).
        await publicador?.cerrar();
        await cicloEnCurso;
        await cerrarPool();
      })();
      return detenido;
    },
  };
}
