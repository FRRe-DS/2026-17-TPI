import net, { type AddressInfo } from 'node:net';
import type { Entorno } from '../../src/config.js';
import { CONFIG_TOKENS } from './tokens.js';

// Un puerto que estaba libre recién: se abre uno cualquiera y se cierra, porque M2_PUERTO no admite 0.
export async function puertoLibre(): Promise<number> {
  const servidor = net.createServer();
  await new Promise<void>((listo) => servidor.listen(0, '0.0.0.0', listo));
  const { port } = servidor.address() as AddressInfo;
  await new Promise<void>((listo) => servidor.close(() => listo()));
  return port;
}

// Elige un puerto con `puertoLibre()` y se lo pasa a `usar`, que lo pone a escuchar. Entre que `puertoLibre()` lo suelta y `usar`
// lo abre, otro proceso puede tomarlo (las pruebas corren en paralelo): ante `EADDRINUSE` prueba con otro puerto, hasta `intentos`
// veces (#185). Cualquier otro error sale enseguida. Es para servidores que necesitan saber su puerto antes de escuchar; si no lo
// necesitan, conviene escuchar en el puerto 0 (`escuchar` en `socket.ts`).
export async function conPuertoLibre<T>(usar: (puerto: number) => Promise<T>, intentos = 5): Promise<T> {
  for (let intento = 1; ; intento += 1) {
    const puerto = await puertoLibre();
    try {
      return await usar(puerto);
    } catch (error) {
      if (intento >= intentos || (error as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw error;
    }
  }
}

// Si algo acepta conexiones en el puerto, en 127.0.0.1.
export function escucha(puerto: number): Promise<boolean> {
  return new Promise((resolver) => {
    const socket = net.connect({ port: puerto, host: '127.0.0.1' });
    socket.once('connect', () => {
      socket.destroy();
      resolver(true);
    });
    socket.once('error', () => resolver(false));
  });
}

// Las variables de un arranque que anda, con la base y el puerto que se pasen y los cambios del caso (undefined: falta).
export const entorno = (urlBd: string, puerto: number, cambios: Entorno = {}): Entorno => ({
  M2_URL_BD: urlBd,
  M2_PUERTO: String(puerto),
  M2_CLAVE_TOKENS: CONFIG_TOKENS.claveTokens,
  M2_EMISOR_TOKENS: CONFIG_TOKENS.emisorTokens,
  M2_AUDIENCIA_TOKENS: CONFIG_TOKENS.audienciaTokens,
  M2_URL_M6: 'http://127.0.0.1:1',
  ...cambios,
});
