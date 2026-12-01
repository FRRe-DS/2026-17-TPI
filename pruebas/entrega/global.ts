import { createServer } from 'node:net';
import { IMAGEN_KEYCLOAK_COMPARTIDO, preparar } from '../entorno-real/preparar.js';
import { COMPARTIDO, ENTORNO } from './entorno.js';

// ¿Se puede escuchar en `puerto`? Si otro proceso lo usa (el panel de desarrollo, por ejemplo), no.
function puertoLibre(puerto: number): Promise<boolean> {
  return new Promise((resolver) => {
    const servidor = createServer();
    servidor.once('error', () => resolver(false));
    servidor.listen(puerto, '127.0.0.1', () => servidor.close(() => resolver(true)));
  });
}

// Levanta el entorno de la entrega desde cero (spec 120, RNF-07.120.3) y lo baja con `docker compose -p <proyecto> down -v` al final.
// Con el Keycloak compartido (RNF-07.120.5), antes comprueba lo que la corrida necesita y, si falta, falla con un motivo legible
// para registrarla como «no ejecutada» (RNF-07.120.6): el panel tiene que quedar en 8083, porque `m2-front` del realm compartido
// solo vuelve ahí, y la imagen se tiene que poder bajar.
export default async function prepararEntrega() {
  if (COMPARTIDO) {
    if (!(await puertoLibre(ENTORNO.puertos.panel))) {
      throw new Error(`No ejecutada: el puerto ${ENTORNO.puertos.panel} está ocupado. El realm compartido solo acepta volver a ${ENTORNO.origen}; liberalo (por ejemplo, el panel de desarrollo) y repetí.`);
    }
    try {
      await ENTORNO.docker(['pull', IMAGEN_KEYCLOAK_COMPARTIDO]);
    } catch (error) {
      throw new Error(`No ejecutada: no se pudo bajar ${IMAGEN_KEYCLOAK_COMPARTIDO}.\n${ENTORNO.describirFalla(error)}`, { cause: error });
    }
  }
  return preparar(ENTORNO);
}
