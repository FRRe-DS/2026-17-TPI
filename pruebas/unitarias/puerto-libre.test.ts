import net, { type AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { conPuertoLibre } from '../ayudas/arranque.js';

// #185: `puertoLibre()` devuelve un puerto que estaba libre al preguntar, pero otro proceso puede tomarlo antes del `listen`.
// `conPuertoLibre` reintenta con otro puerto solo ante `EADDRINUSE`, unas pocas veces.

const ocupado = (puerto: number) => Object.assign(new Error(`listen EADDRINUSE: address already in use 127.0.0.1:${puerto}`), { code: 'EADDRINUSE' });

const servidores: net.Server[] = [];
afterEach(async () => {
  for (const servidor of servidores.splice(0)) await new Promise((listo) => servidor.close(listo));
});

describe('conPuertoLibre', () => {
  it('usa el puerto y devuelve lo que devuelve `usar`', async () => {
    const resultado = await conPuertoLibre(async (puerto) => {
      const servidor = net.createServer();
      servidores.push(servidor);
      await new Promise<void>((listo, fallar) => {
        servidor.once('error', fallar);
        servidor.listen(puerto, '127.0.0.1', listo);
      });
      return (servidor.address() as AddressInfo).port;
    });
    expect(resultado).toBeGreaterThan(0);
  });

  it('si el puerto se ocupó entre medio (EADDRINUSE), prueba con otro', async () => {
    const usados: number[] = [];
    const resultado = await conPuertoLibre(async (puerto) => {
      usados.push(puerto);
      if (usados.length === 1) throw ocupado(puerto);
      return 'listo';
    });
    expect(resultado).toBe('listo');
    expect(usados).toHaveLength(2);
  });

  it('con un puerto realmente tomado por otro servidor, termina escuchando en uno libre', async () => {
    const otro = net.createServer();
    servidores.push(otro);
    await new Promise<void>((listo) => otro.listen(0, '127.0.0.1', listo));
    const tomado = (otro.address() as AddressInfo).port;

    let primero = true;
    const puerto = await conPuertoLibre(async (elegido) => {
      // El primer intento cae en el puerto tomado, como si otro proceso lo hubiera agarrado después de `puertoLibre()`.
      const destino = primero ? tomado : elegido;
      primero = false;
      const servidor = net.createServer();
      await new Promise<void>((listo, fallar) => {
        servidor.once('error', fallar);
        servidor.listen(destino, '127.0.0.1', listo);
      });
      servidores.push(servidor);
      return destino;
    });
    expect(puerto).not.toBe(tomado);
  });

  it('otro error no se reintenta', async () => {
    let llamadas = 0;
    await expect(conPuertoLibre(async () => {
      llamadas += 1;
      throw new Error('otra cosa');
    })).rejects.toThrow('otra cosa');
    expect(llamadas).toBe(1);
  });

  it('se rinde después de `intentos` EADDRINUSE seguidos, con el último error', async () => {
    let llamadas = 0;
    await expect(conPuertoLibre(async (puerto) => {
      llamadas += 1;
      throw ocupado(puerto);
    }, 3)).rejects.toMatchObject({ code: 'EADDRINUSE' });
    expect(llamadas).toBe(3);
  });
});
