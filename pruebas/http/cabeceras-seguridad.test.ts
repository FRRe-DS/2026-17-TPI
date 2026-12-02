import type { InjectOptions } from 'fastify';
import { describe, expect, it } from 'vitest';
import type { Manejador } from '../../src/contrato/operaciones.js';
import { crearApp } from '../ayudas/app.js';
import { escuchar, leerRespuesta, porSocket } from '../ayudas/socket.js';
import { AUTORIZADO } from '../ayudas/tokens.js';

const bien: Manejador = async () => ({ ok: true });
const falla: Manejador = async () => {
  throw new Error('falla interna');
};
const MANEJADORES = { probarPublica: bien, probarAlta: bien, probarFalla: falla };
const COMO_JSON_AUTORIZADO = { 'content-type': 'application/json', ...AUTORIZADO };

// Lo que toda respuesta de la API lleva (RNF-12, controles básicos de vulnerabilidades web): el navegador no adivina el tipo
// del contenido, no guarda copias de datos de clientes, no ejecuta ni incrusta nada de una respuesta de la API y no manda el
// origen en `Referer`.
const ESPERADAS = {
  'x-content-type-options': 'nosniff',
  'cache-control': 'no-store',
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
  'referrer-policy': 'no-referrer',
};

type Pedido = { caso: string; estado: number; solicitud: InjectOptions & { url: string } };

const PEDIDOS: Pedido[] = [
  { caso: '200: una operación pública responde', estado: 200, solicitud: { method: 'GET', url: '/pruebas/publica' } },
  {
    caso: '200: una operación protegida responde con token',
    estado: 200,
    solicitud: { method: 'POST', url: '/pruebas/clientes', headers: COMO_JSON_AUTORIZADO, payload: { nombre: 'Ana', fechaNacimiento: '1990-05-17' } },
  },
  { caso: '401: sin token', estado: 401, solicitud: { method: 'POST', url: '/pruebas/clientes', payload: {} } },
  {
    caso: '400: el JSON está roto',
    estado: 400,
    solicitud: { method: 'POST', url: '/pruebas/clientes', headers: COMO_JSON_AUTORIZADO, payload: '{"nombre": ' },
  },
  // Fastify responde esta antes de entrar a una ruta: no pasa por los hooks (errores-fastify.ts).
  { caso: '400: la URL está mal codificada', estado: 400, solicitud: { method: 'GET', url: '/pruebas/%E0%A4%A' } },
  { caso: '404: la ruta no existe', estado: 404, solicitud: { method: 'GET', url: '/no/existe' } },
  { caso: '405: la ruta no tiene el método', estado: 405, solicitud: { method: 'DELETE', url: '/pruebas/publica' } },
  { caso: '500: un manejador falla', estado: 500, solicitud: { method: 'GET', url: '/pruebas/falla' } },
];

describe('construirApp: cabeceras de seguridad en cada respuesta (RNF-12)', () => {
  it.each(PEDIDOS)('$caso', async ({ estado, solicitud }) => {
    const respuesta = await crearApp(MANEJADORES).inject(solicitud);

    // El estado se comprueba para que el caso pruebe lo que dice; si cambia el contrato de prueba, se ve acá.
    expect(respuesta.statusCode).toBe(estado);
    expect(respuesta.headers).toMatchObject(ESPERADAS);
  });

  it('el 400 de una solicitud que Node no puede leer, que se escribe a mano en el socket, también las lleva', async () => {
    const puerto = await escuchar(crearApp(MANEJADORES));

    const respuesta = leerRespuesta(await porSocket(puerto, 'ESTO NO ES HTTP\r\n\r\n'));

    expect(respuesta.estado).toMatch(/^HTTP\/1\.1 400 /);
    expect(respuesta.encabezados).toMatchObject(ESPERADAS);
  });

  it('no pisa el `Content-Type` ni deja una cabecera que anuncie el servidor', async () => {
    const respuesta = await crearApp(MANEJADORES).inject({ method: 'GET', url: '/no/existe' });

    expect(respuesta.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(respuesta.headers['x-powered-by']).toBeUndefined();
    expect(respuesta.headers.server).toBeUndefined();
  });
});
