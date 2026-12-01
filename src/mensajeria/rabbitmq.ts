import { type ChannelModel, type ConfirmChannel, connect, type SocketOptions } from 'amqplib';
import type { ConfigMensajeria } from '../config.js';
import type { Sobre } from './eventos.js';

// El publicador de la spec 176 en RabbitMQ (plan, Estructura). Una conexión perezosa con un canal de confirmación, solo el
// exchange `m2.events` y un mensaje por evento. No reintenta ni registra nada: eso es del despachador.

// El exchange de M2: topic y durable, con la routing key igual al tipo del evento (RNF-10.176.4). M2 no declara colas: cada
// consumidor crea y enlaza la suya (RNF-10.176.7).
export const EXCHANGE = 'm2.events';

// Por qué falló una publicación. Un código fijo y nunca el mensaje de amqplib, que puede traer la URL (RNF-19.176.1):
// - `sin-conexion`: no se pudo conectar, o la conexión o el canal se cortaron;
// - `sin-confirmacion`: el broker rechazó el mensaje (nack);
// - `tiempo-agotado`: no hubo conexión ni confirmación en `tiempoMs` (RNF-13.176.2);
// - `canal-cerrado`: el publicador se cerró, antes o durante la publicación.
export type CodigoFallo = 'sin-conexion' | 'sin-confirmacion' | 'tiempo-agotado' | 'canal-cerrado';

export class FalloPublicacion extends Error {
  readonly codigo: CodigoFallo;

  constructor(codigo: CodigoFallo) {
    super(`No se pudo publicar el evento: ${codigo}`);
    this.name = new.target.name;
    this.codigo = codigo;
  }
}

export type Publicador = {
  // Publica `sobre` y resuelve recién con la confirmación del broker. Rechaza con `FalloPublicacion`.
  publicar(sobre: Sobre): Promise<void>;
  // Corta la conexión en el momento, sin esperar nada, y rechaza la publicación en curso con `canal-cerrado`.
  cerrar(): Promise<void>;
};

type Conexion = { modelo: ChannelModel; canal: ConfirmChannel };

// El publicador de `url`, con `tiempoMs` como tope de cada publicación: conectar si hace falta, publicar y recibir la
// confirmación (RNF-13.176.2). Si algo se corta, la próxima publicación vuelve a conectar.
export function crearPublicador({ url, tiempoMs }: { url: string } & Pick<ConfigMensajeria, 'tiempoMs'>): Publicador {
  // La conexión en uso (o en camino) y el control que la destruye. Cada conexión tiene el suyo: así un aviso tardío de una
  // conexión vieja no descarta la nueva.
  let actual: { conexion: Promise<Conexion>; control: AbortController } | undefined;
  let cerrado = false;
  // Los rechazos de las publicaciones en curso, para cortarlas al cerrar.
  const enCurso = new Set<(fallo: FalloPublicacion) => void>();

  // Destruye el socket de `control` y, si es la conexión en uso, la olvida. Abortar el socket no espera al broker: con uno
  // mudo, `close()` esperaría su respuesta para siempre.
  const descartar = (control: AbortController) => {
    control.abort();
    if (actual?.control === control) actual = undefined;
  };

  async function abrir(control: AbortController): Promise<Conexion> {
    try {
      // `signal` llega al socket (amqplib copia las opciones a `net.connect`): abortarlo lo destruye, también a medio conectar.
      // `timeout` corta además el socket si el broker no termina el saludo.
      const opciones = { timeout: tiempoMs, signal: control.signal } as SocketOptions;
      const modelo = await connect(url, opciones);
      // Sin oyente, un 'error' tira el proceso. El error no se mira: puede traer la URL.
      modelo.on('error', () => {});
      modelo.on('close', () => descartar(control));
      if (control.signal.aborted) throw new FalloPublicacion('canal-cerrado');
      const canal = await modelo.createConfirmChannel();
      canal.on('error', () => {});
      canal.on('close', () => descartar(control));
      await canal.assertExchange(EXCHANGE, 'topic', { durable: true });
      return { modelo, canal };
    } catch {
      descartar(control);
      throw new FalloPublicacion('sin-conexion');
    }
  }

  function conexion(): Promise<Conexion> {
    if (actual === undefined) {
      const control = new AbortController();
      const promesa = abrir(control);
      // La espera puede terminar antes por tiempo: el rechazo tardío no queda sin atender.
      promesa.catch(() => {});
      actual = { conexion: promesa, control };
    }
    return actual.conexion;
  }

  async function enviar({ canal }: Conexion, sobre: Sobre): Promise<void> {
    await new Promise<void>((resolver, rechazar) => {
      // Si el canal se cierra antes de confirmar, amqplib llama al callback con un error.
      canal.publish(
        EXCHANGE,
        sobre.tipoEvento,
        Buffer.from(JSON.stringify(sobre)),
        { persistent: true, contentType: 'application/json', messageId: sobre.eventoId, appId: 'M2' },
        (error) => (error ? rechazar(new FalloPublicacion('sin-confirmacion')) : resolver()),
      );
    });
  }

  return {
    async publicar(sobre) {
      if (cerrado) throw new FalloPublicacion('canal-cerrado');
      let rechazarCorte!: (fallo: FalloPublicacion) => void;
      const corte = new Promise<never>((_resolver, rechazar) => {
        rechazarCorte = rechazar;
      });
      enCurso.add(rechazarCorte);
      // La conexión de esta publicación y su control: `conexion()` deja `actual` en el momento.
      const pedida = conexion();
      const control = actual?.control;
      const plazo = setTimeout(() => {
        // Sin respuesta en `tiempoMs`: esa conexión no sirve, y la próxima publicación abre otra. Solo esa: si entretanto se
        // abrió una nueva, sigue en uso.
        if (control !== undefined) descartar(control);
        rechazarCorte(new FalloPublicacion('tiempo-agotado'));
      }, tiempoMs);
      try {
        await Promise.race([
          (async () => {
            const abierta = await pedida;
            await enviar(abierta, sobre);
          })().catch((error: unknown) => {
            // Un corte de la conexión mientras se esperaba la confirmación es una falta de conexión, no un rechazo del broker.
            if (cerrado) throw new FalloPublicacion('canal-cerrado');
            if (error instanceof FalloPublicacion && error.codigo === 'sin-confirmacion' && actual === undefined) {
              throw new FalloPublicacion('sin-conexion');
            }
            if (error instanceof FalloPublicacion) throw error;
            // Un error de amqplib sin pasar por el callback, como `publish` sobre un canal que ya se cerró: la conexión no sirve, y
            // su mensaje no sale de acá (RNF-19.176.1).
            if (control !== undefined) descartar(control);
            throw new FalloPublicacion('sin-conexion');
          }),
          corte,
        ]);
      } finally {
        clearTimeout(plazo);
        enCurso.delete(rechazarCorte);
      }
    },

    async cerrar() {
      cerrado = true;
      if (actual !== undefined) descartar(actual.control);
      for (const rechazar of enCurso) rechazar(new FalloPublicacion('canal-cerrado'));
      enCurso.clear();
    },
  };
}
