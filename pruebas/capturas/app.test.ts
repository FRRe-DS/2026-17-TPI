import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { idsDeEjemplo } from '../../panel/m6-simulado/ids.js';
import { LARGO_MAXIMO_MOTIVO } from '../../panel/cliente/src/logica/bloqueos.js';
import { cuerpoDeCalificacion, LARGO_MAXIMO_COMENTARIO } from '../../panel/cliente/src/logica/calificacion.js';
import { CLIENTE_DE_EJEMPLO, cuerpoDeAlta } from '../../panel/cliente/src/logica/campos-cliente.js';
import { LARGO_MAXIMO_ALIAS, LARGO_MAXIMO_TEXTO } from '../../panel/cliente/src/logica/direcciones.js';
import { CANALES, LARGO_MAXIMO_OBSERVACIONES, NECESIDADES_DE_ACCESIBILIDAD, TIPOS_DE_VEHICULO } from '../../panel/cliente/src/logica/preferencias.js';
import { USUARIOS_DE_EJEMPLO } from '../ayudas/realm.js';
import { ingresar } from '../front-keycloak/navegador.js';
import { esperarPantalla, recorrerConTeclado } from '../panel/ayudas/navegador.js';
import { capturar, reportarRevision, type Entrada } from './capturar.js';
import { ENTORNO } from './entorno.js';

// Las 11 pantallas de la app y del operador en modo real (spec 120, T4; RNF-15.120.1 y RNF-15.120.2), con Keycloak, M2 en `jwks` y el
// M6 simulado precargado. Los datos se preparan con la sesión real y por la API del panel (un `fetch` desde la página, con su cookie
// y su Origin), sin herramientas de evaluación. cliente1 lleva los valores de longitud máxima, como las pruebas de la 119, para que
// la revisión vea los textos más largos que M2 acepta.

const ORIGEN = ENTORNO.origen;
const CLIENTE1 = USUARIOS_DE_EJEMPLO.find((u) => u.usuario === 'cliente1')!;
const CLIENTE2 = USUARIOS_DE_EJEMPLO.find((u) => u.usuario === 'cliente2')!;

// Los valores máximos de las pruebas de la 119 (`operador.test.ts`, `inicio.test.ts`) y de los largos de `logica/`.
const NOMBRE = 'Bartolomeo'.repeat(10);
const APELLIDO = 'Montenegro'.repeat(10);
const largo = (frase: string, maximo: number) => frase.repeat(Math.ceil(maximo / frase.length)).slice(0, maximo);

// Un pedido a M2 por el proxy del panel, desde la página: lleva la cookie `m2_sesion` y el Origin del panel. Las altas llevan una
// `Idempotency-Key` nueva. Falla si M2 no responde 2xx, con la operación y el cuerpo del error.
async function api(pagina: Page, operacion: string, metodo: string, camino: string, cuerpo?: unknown): Promise<unknown> {
  const { status, texto } = await pagina.evaluate(async ({ metodo, camino, cuerpo }) => {
    const encabezados: Record<string, string> = {};
    if (cuerpo !== undefined) encabezados['content-type'] = 'application/json';
    if (metodo === 'POST') encabezados['Idempotency-Key'] = crypto.randomUUID();
    const respuesta = await fetch(camino, { method: metodo, headers: encabezados, body: cuerpo === undefined ? null : JSON.stringify(cuerpo) });
    return { status: respuesta.status, texto: await respuesta.text() };
  }, { metodo, camino, cuerpo });
  expect(status, `${operacion}: ${texto}`).toBeLessThan(300);
  return texto === '' ? undefined : JSON.parse(texto);
}

// Va a `hash`, espera su título y que no quede nada cargando.
async function ir(pagina: Page, hash: string, titulo: string | RegExp): Promise<void> {
  await pagina.goto(`${ORIGEN}/${hash}`);
  await pagina.getByRole('heading', { level: 1, name: titulo }).waitFor();
  await esperarPantalla(pagina);
}

let chrome: Browser;
const contextos: BrowserContext[] = [];
async function abrir(): Promise<Page> {
  const contexto = await chrome.newContext({ viewport: { width: 1280, height: 800 }, locale: 'es-AR' });
  contextos.push(contexto);
  return contexto.newPage();
}

beforeAll(async () => { chrome = await chromium.launch({ channel: 'chrome', headless: true }); });
afterAll(async () => {
  for (const contexto of contextos) await contexto.close().catch(() => undefined);
  await chrome?.close();
});

it('captura y mide las 11 pantallas de la app y del operador en modo real: 88 capturas', async () => {
  const entradas: Entrada[] = [];

  // Ingresar, sin sesión.
  const anonimo = await abrir();
  await anonimo.goto(ORIGEN);
  await anonimo.getByRole('button', { name: 'Iniciar sesión con Keycloak', exact: true }).waitFor();
  await esperarPantalla(anonimo);
  entradas.push(...(await capturar(anonimo, 'ingresar', ORIGEN)));

  // Completar perfil: cliente2 todavía no tiene. Después se le crea por la API, para capturar Calificar con su viaje completado.
  const cliente2 = await abrir();
  const deCliente2 = await ingresar(cliente2, 'cliente2', ORIGEN);
  await cliente2.getByRole('heading', { level: 1, name: 'Completar perfil' }).waitFor();
  await esperarPantalla(cliente2);
  entradas.push(...(await capturar(cliente2, 'completar-perfil', ORIGEN)));
  // El primer perfil es la única pantalla que ninguna prueba recorre con el teclado (spec 120, T6): Tab llega a cada control y el
  // foco se ve, como en `base.test.ts` para las demás.
  expect(await recorrerConTeclado(cliente2), 'completar perfil: teclado').toEqual({ sinAlcanzar: [], sinFocoVisible: [] });
  await api(cliente2, 'crearCliente de cliente2', 'POST', '/api/v1/clientes', cuerpoDeAlta(CLIENTE_DE_EJEMPLO));

  // cliente1 con los valores de longitud máxima: perfil, dos direcciones, preferencias y la calificación de su viaje completado.
  const cliente1 = await abrir();
  const deCliente1 = await ingresar(cliente1, 'cliente1', ORIGEN);
  const propio = `/api/v1/clientes/${deCliente1.sub}`;
  await api(cliente1, 'crearCliente', 'POST', '/api/v1/clientes', cuerpoDeAlta({ ...CLIENTE_DE_EJEMPLO, nombre: NOMBRE, apellido: APELLIDO }));
  await api(cliente1, 'crearDireccion larga', 'POST', `${propio}/direcciones`, {
    tipo: 'FAVORITA',
    alias: largo('Casa de la abuela ', LARGO_MAXIMO_ALIAS),
    texto: largo('Avenida Sarmiento 1500, Resistencia, Chaco ', LARGO_MAXIMO_TEXTO),
    coordenadas: { latitud: -27.45, longitud: -58.98 },
  });
  await api(cliente1, 'crearDireccion', 'POST', `${propio}/direcciones`, { tipo: 'RECIENTE', texto: 'Plaza 25 de Mayo, Resistencia' });
  await api(cliente1, 'guardarPreferencias', 'PUT', `${propio}/preferencias`, {
    tiposVehiculo: TIPOS_DE_VEHICULO.map((o) => o.valor),
    canales: CANALES.map((o) => o.valor),
    accesibilidad: NECESIDADES_DE_ACCESIBILIDAD.map((o) => o.valor),
    observacionesAccesibilidad: largo('Necesito ayuda para subir la silla al baúl. ', LARGO_MAXIMO_OBSERVACIONES),
  });
  const viajes1 = idsDeEjemplo(CLIENTE1.id);
  await api(cliente1, 'calificarConductor', 'POST', `${propio}/calificaciones`,
    cuerpoDeCalificacion(viajes1.completado, { puntaje: '5', comentario: largo('Muy amable y puntual, el auto impecable. ', LARGO_MAXIMO_COMENTARIO) }));

  // operador1 bloquea a cliente1, para que Estado de cuenta y el historial de bloqueos no salgan vacíos, y lo consulta.
  const operador1 = await abrir();
  await ingresar(operador1, 'operador1', ORIGEN);
  await api(operador1, 'crearBloqueo', 'POST', `${propio}/bloqueos`, { motivo: largo('Pagos pendientes de los últimos viajes. ', LARGO_MAXIMO_MOTIVO) });
  await ir(operador1, '#/operador', 'Operador: bloqueos');
  await operador1.getByRole('textbox', { name: 'UUID del cliente', exact: true }).fill(deCliente1.sub);
  await operador1.getByRole('button', { name: 'Buscar', exact: true }).click();
  await operador1.getByRole('region', { name: 'Cliente consultado' }).getByText(`${NOMBRE} ${APELLIDO}`, { exact: true }).waitFor();
  await esperarPantalla(operador1);
  entradas.push(...(await capturar(operador1, 'operador', ORIGEN)));

  // Las pantallas de cliente1, con todos sus datos. El perfil se creó por la API: la puerta del primer perfil lo ve al recargar.
  await cliente1.reload();
  const deLaApp: [string, string, string | RegExp][] = [
    ['inicio', '#/inicio', /^Hola, /],
    ['perfil', '#/perfil', 'Mi perfil'],
    ['direcciones', '#/direcciones', 'Direcciones frecuentes'],
    ['preferencias', '#/preferencias', 'Preferencias'],
    ['historial', '#/historial', 'Historial de viajes'],
    ['calificaciones', '#/calificaciones', 'Mis calificaciones'],
    ['estado-cuenta', '#/estado-cuenta', 'Estado de cuenta'],
  ];
  for (const [pantalla, hash, titulo] of deLaApp) {
    await ir(cliente1, hash, titulo);
    entradas.push(...(await capturar(cliente1, pantalla, ORIGEN)));
  }

  // Calificar, con el viaje completado de cliente2 (el de cliente1 ya está calificado).
  await cliente2.reload();
  await ir(cliente2, `#/calificar/${idsDeEjemplo(CLIENTE2.id).completado}`, 'Calificar al conductor');
  expect(deCliente2.sub).toBe(CLIENTE2.id);
  entradas.push(...(await capturar(cliente2, 'calificar', ORIGEN)));

  expect(new Set(entradas.map((e) => e.pantalla)).size).toBe(11);
  expect(entradas).toHaveLength(88);
  await reportarRevision();
});
