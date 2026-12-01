import { chromium, type Browser, type BrowserContext, type Locator, type Page, type Response } from 'playwright-core';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { idsDeEjemplo } from '../../panel/m6-simulado/ids.js';
import { USUARIOS_DE_EJEMPLO } from '../ayudas/realm.js';
import { ingresar } from '../front-keycloak/navegador.js';
import { ENTORNO } from './entorno.js';
import { sinSecretos, vigilar, type Vigia } from './vigia.js';

// El recorrido de entrega (spec 120, RNF-07.120.1 a 3): en una sola prueba y en orden, porque cada paso depende del anterior. Todo
// pasa por el panel con la sesión real de Keycloak, sin `pagina.route` ni herramientas de evaluación. Cada paso espera la respuesta
// HTTP que dispara su botón y compara el código, así un fallo dice qué operación falló.

const ORIGEN = ENTORNO.origen;
const CLIENTE1 = USUARIOS_DE_EJEMPLO.find((u) => u.usuario === 'cliente1')!;
const boton = (lugar: Page | Locator, nombre: string) => lugar.getByRole('button', { name: nombre, exact: true });
const titulo = (pagina: Page, nombre: string | RegExp) => pagina.getByRole('heading', { level: 1, name: nombre });

// El pedido `metodo` a un camino de M2 que cumple `camino`, disparado por `accion`.
async function pedido(pagina: Page, metodo: string, camino: RegExp, accion: () => Promise<unknown>): Promise<Response> {
  const [respuesta] = await Promise.all([
    pagina.waitForResponse((r) => r.request().method() === metodo && camino.test(new URL(r.url()).pathname)),
    accion(),
  ]);
  return respuesta;
}

// Va a `hash` y espera su título. Si quedó algo sin enviar, el panel pregunta antes de salir (spec 119, RNF-15.119.4): se sale.
async function ir(pagina: Page, hash: string, nombre: string | RegExp): Promise<void> {
  await pagina.evaluate((destino) => { window.location.hash = destino; }, hash);
  const aviso = pagina.getByRole('dialog', { name: 'Hay cambios sin guardar' });
  await titulo(pagina, nombre).or(aviso).first().waitFor();
  if (await aviso.isVisible()) await boton(aviso, 'Salir sin guardar').click();
  await titulo(pagina, nombre).waitFor();
}

// El primer perfil (crearCliente), «Cliente Prueba» como el `completar` de front-keycloak. Si el usuario ya lo tenía, el entorno no
// se limpió (RNF-07.120.3).
async function primerPerfil(pagina: Page, usuario: string, telefono: string): Promise<void> {
  await pagina.locator('h1').filter({ hasText: /^(Completar perfil|Inicio|Hola, .+)$/ }).waitFor();
  if (!(await titulo(pagina, 'Completar perfil').isVisible())) throw new Error(`${usuario} ya tenía perfil: el entorno no se limpió`);
  await sinSecretos(pagina, ORIGEN, `${usuario}, completar perfil`);
  await pagina.getByLabel(/Nombre/).first().fill('Cliente');
  await pagina.getByLabel(/Apellido/).fill('Prueba');
  await pagina.getByLabel(/Teléfono/).fill(telefono);
  const alta = await pedido(pagina, 'POST', /^\/api\/v1\/clientes$/, () => boton(pagina, 'Completar perfil').click());
  expect(alta.status(), `crearCliente de ${usuario}`).toBe(201);
  await titulo(pagina, /^Hola, Cliente/).waitFor();
}

// Va a Estado de cuenta, recarga (lo que ve el cliente después de que el operador actuó) y espera `estado` en la ficha.
async function verCuenta(pagina: Page, estado: 'ACTIVO' | 'BLOQUEADO'): Promise<Locator> {
  await ir(pagina, '#/estado-cuenta', 'Estado de cuenta');
  await pagina.reload();
  const cuenta = pagina.getByRole('region', { name: 'Estado de cuenta' });
  await cuenta.getByText(estado, { exact: true }).waitFor();
  return cuenta;
}

let chrome: Browser;
const contextos: BrowserContext[] = [];
const vigias: Record<string, Vigia> = {};

async function abrir(nombre: string): Promise<Page> {
  const contexto = await chrome.newContext({ viewport: { width: 1280, height: 800 }, locale: 'es-AR' });
  contextos.push(contexto);
  const pagina = await contexto.newPage();
  vigias[nombre] = await vigilar(pagina);
  return pagina;
}

beforeAll(async () => { chrome = await chromium.launch({ channel: 'chrome', headless: true }); });
afterAll(async () => {
  for (const contexto of contextos) await contexto.close().catch(() => undefined);
  await chrome?.close();
});

it('cliente1 recorre la app de punta a punta y operador1 bloquea y levanta a cliente2, desde un entorno limpio', async () => {
  const viajes = idsDeEjemplo(CLIENTE1.id);
  const cliente1 = await abrir('cliente1');
  const sesion = await ingresar(cliente1, 'cliente1', ORIGEN);
  const revisar = (donde: string) => sinSecretos(cliente1, ORIGEN, `cliente1, ${donde}`);
  const propio = (resto = '') => new RegExp(`^/api/v1/clientes/${sesion.sub}${resto}$`);

  await primerPerfil(cliente1, 'cliente1', '+5493624111111');
  await revisar('inicio');

  // Mi perfil (actualizarCliente): el teléfono nuevo sigue después de recargar.
  await ir(cliente1, '#/perfil', 'Mi perfil');
  await cliente1.getByLabel(/Teléfono/).fill('+5493624222222');
  const cambio = await pedido(cliente1, 'PATCH', propio(), () => boton(cliente1, 'Guardar cambios').click());
  expect(cambio.status(), 'actualizarCliente').toBe(200);
  // Recargar conserva la pantalla: antes del hallazgo de T2, la recarga en modo real terminaba en Inicio.
  await cliente1.reload();
  await titulo(cliente1, 'Mi perfil').waitFor();
  await expect.poll(() => cliente1.getByLabel(/Teléfono/).inputValue()).toBe('+5493624222222');
  await revisar('mi perfil');

  // Direcciones: crear, editar y eliminar (crearDireccion, actualizarDireccion, eliminarDireccion).
  await ir(cliente1, '#/direcciones', 'Direcciones frecuentes');
  await boton(cliente1, 'Agregar una dirección').click();
  const nueva = cliente1.getByRole('form', { name: 'Nueva dirección' });
  await nueva.getByLabel(/Alias/).fill('Casa');
  await nueva.getByRole('textbox', { name: 'Dirección', exact: true }).fill('Av. Sarmiento 100, Resistencia');
  const creada = await pedido(cliente1, 'POST', propio('/direcciones'), () => boton(nueva, 'Guardar dirección').click());
  expect(creada.status(), 'crearDireccion').toBe(201);
  const guardadas = cliente1.getByRole('region', { name: 'Direcciones guardadas' });
  // El alias aparece también en los nombres de sus botones: se busca por el enlace de editar, que es uno por dirección.
  const editar = (alias: string) => guardadas.getByRole('link', { name: `Editar ${alias}`, exact: true });
  await editar('Casa').waitFor();
  await revisar('direcciones');

  await editar('Casa').click();
  await titulo(cliente1, 'Editar dirección').waitFor();
  const datos = cliente1.getByRole('form', { name: 'Datos de la dirección' });
  await datos.getByLabel(/Alias/).fill('Casa nueva');
  const editada = await pedido(cliente1, 'PATCH', propio('/direcciones/[^/]+'), () => boton(datos, 'Guardar cambios').click());
  expect(editada.status(), 'actualizarDireccion').toBe(200);
  await cliente1.getByRole('status').filter({ hasText: 'Dirección guardada.' }).waitFor();
  await ir(cliente1, '#/direcciones', 'Direcciones frecuentes');
  await editar('Casa nueva').waitFor();

  await boton(guardadas, 'Eliminar Casa nueva').click();
  const confirmar = cliente1.getByRole('dialog', { name: 'Eliminar dirección' });
  const eliminada = await pedido(cliente1, 'DELETE', propio('/direcciones/[^/]+'), () => boton(confirmar, 'Eliminar').click());
  expect(eliminada.status(), 'eliminarDireccion').toBe(204);
  await expect.poll(() => editar('Casa nueva').count()).toBe(0);

  // Preferencias (guardarPreferencias): los valores elegidos siguen después de recargar.
  await ir(cliente1, '#/preferencias', 'Preferencias');
  await cliente1.getByRole('checkbox', { name: 'Auto', exact: true }).check();
  await cliente1.getByRole('checkbox', { name: 'Correo electrónico', exact: true }).check();
  const preferencias = await pedido(cliente1, 'PUT', propio('/preferencias'), () => boton(cliente1, 'Guardar preferencias').click());
  expect(preferencias.status(), 'guardarPreferencias').toBe(200);
  await cliente1.reload();
  await titulo(cliente1, 'Preferencias').waitFor();
  await expect.poll(() => cliente1.getByRole('checkbox', { name: 'Auto', exact: true }).isChecked()).toBe(true);
  expect(await cliente1.getByRole('checkbox', { name: 'Correo electrónico', exact: true }).isChecked()).toBe(true);
  await revisar('preferencias');

  // Historial: los dos viajes precargados por el M6 simulado. Vacío quiere decir que la precarga no llegó (caso límite).
  await ir(cliente1, '#/historial', 'Historial de viajes');
  try { await cliente1.getByText(viajes.completado, { exact: true }).waitFor(); }
  catch { throw new Error('M6 simulado sin viajes precargados'); }
  await cliente1.getByText(viajes.enCurso, { exact: true }).waitFor();
  await revisar('historial');

  // Calificar el completado (calificarConductor).
  await cliente1.locator(`a[href="#/calificar/${viajes.completado}"]`).click();
  await titulo(cliente1, 'Calificar al conductor').waitFor();
  await cliente1.getByRole('radio', { name: '5', exact: true }).check();
  await cliente1.getByLabel(/Comentario/).fill('Buen viaje de la entrega');
  const calificada = await pedido(cliente1, 'POST', propio('/calificaciones'), () => boton(cliente1, 'Enviar calificación').click());
  expect(calificada.status(), 'calificarConductor').toBe(201);
  await cliente1.getByRole('heading', { level: 2, name: 'Calificación enviada' }).waitFor();
  await revisar('calificar');

  // El historial lo marca calificado y ya no ofrece calificarlo.
  await ir(cliente1, '#/historial', 'Historial de viajes');
  await cliente1.getByRole('link', { name: /^Calificado/ }).first().waitFor();
  expect(await cliente1.locator(`a[href="#/calificar/${viajes.completado}"]`).count()).toBe(0);

  // Un segundo intento sobre el mismo viaje: M2 responde 409 y el panel lo dice (caso límite, RNF-08).
  await ir(cliente1, `#/calificar/${viajes.completado}`, 'Calificar al conductor');
  await cliente1.getByRole('radio', { name: '5', exact: true }).check();
  const repetida = await pedido(cliente1, 'POST', propio('/calificaciones'), () => boton(cliente1, 'Enviar calificación').click());
  expect(repetida.status(), 'calificarConductor repetido').toBe(409);
  await cliente1.getByText('Ya calificaste este viaje.').waitFor();

  // Mis calificaciones (listarCalificaciones): exactamente una, con puntaje 5.
  await ir(cliente1, '#/calificaciones', 'Mis calificaciones');
  const calificaciones = cliente1.getByRole('region', { name: 'Calificaciones' });
  await calificaciones.getByText('5 de 5', { exact: true }).waitFor();
  expect(await calificaciones.getByRole('listitem').count()).toBe(1);
  await revisar('mis calificaciones');

  // Estado de cuenta (obtenerEstadoCuenta): activo y sin bloqueos.
  await ir(cliente1, '#/estado-cuenta', 'Estado de cuenta');
  const cuenta = cliente1.getByRole('region', { name: 'Estado de cuenta' });
  await cuenta.getByText('ACTIVO', { exact: true }).waitFor();
  await cuenta.getByText('No hay bloqueos vigentes.', { exact: true }).waitFor();
  await revisar('estado de cuenta');

  // Cerrar sesión: vuelve el inicio de sesión y la sesión del panel ya no existe.
  // Keycloak puede pedir confirmar la salida en su propia página (como en `front-keycloak/sesion.test.ts`); después vuelve al panel
  // con `?salida=completa`.
  await boton(cliente1, 'Cerrar sesión').click();
  await cliente1.waitForURL((url) => url.origin !== ORIGEN || url.searchParams.has('salida'));
  if (new URL(cliente1.url()).origin !== ORIGEN) {
    const confirmarSalida = cliente1.getByRole('button', { name: /Log out|Cerrar sesión|Logout/i });
    if (await confirmarSalida.count()) await confirmarSalida.click();
    await cliente1.waitForURL((url) => url.origin === ORIGEN);
  }
  expect(new URL(cliente1.url()).searchParams.get('salida'), 'cierre de sesión en Keycloak').toBe('completa');
  await boton(cliente1, 'Iniciar sesión con Keycloak').waitFor();
  expect(await cliente1.evaluate(async () => (await fetch('/auth/sesion')).status)).toBe(401);
  await revisar('después de cerrar sesión');

  // Entre roles (RNF-07.120.2), con tres contextos y en este orden: cliente2 completa su perfil, operador1 lo bloquea, cliente2 lo ve,
  // operador1 lo levanta y cliente2 vuelve a verse activo.
  const cliente2 = await abrir('cliente2');
  const deCliente2 = await ingresar(cliente2, 'cliente2', ORIGEN);
  await primerPerfil(cliente2, 'cliente2', '+5493624333333');

  const operador1 = await abrir('operador1');
  await ingresar(operador1, 'operador1', ORIGEN);
  await ir(operador1, '#/operador', 'Operador: bloqueos');
  await operador1.getByRole('textbox', { name: 'UUID del cliente', exact: true }).fill(deCliente2.sub);
  await boton(operador1, 'Buscar').click();
  await operador1.getByRole('region', { name: 'Cliente consultado' }).getByText('Cliente Prueba', { exact: true }).waitFor();
  await operador1.getByRole('textbox', { name: 'Motivo', exact: true }).fill('Bloqueo de la entrega');
  await boton(operador1, 'Bloquear cliente').click();
  const confirmarBloqueo = operador1.getByRole('dialog', { name: 'Confirmar el bloqueo' });
  const bloqueos = new RegExp(`^/api/v1/clientes/${deCliente2.sub}/bloqueos$`);
  const bloqueo = await pedido(operador1, 'POST', bloqueos, () => boton(confirmarBloqueo, 'Bloquear').click());
  expect(bloqueo.status(), 'crearBloqueo').toBe(201);
  await operador1.getByRole('status').filter({ hasText: 'Bloqueo registrado.' }).waitFor();
  await sinSecretos(operador1, ORIGEN, 'operador1, bloquear');

  const bloqueada = await verCuenta(cliente2, 'BLOQUEADO');
  await bloqueada.getByText('Bloqueo de la entrega', { exact: true }).waitFor();
  await sinSecretos(cliente2, ORIGEN, 'cliente2, estado de cuenta bloqueado');

  await operador1.getByRole('button', { name: /^Levantar el bloqueo/ }).click();
  const confirmarLevantar = operador1.getByRole('dialog', { name: 'Levantar el bloqueo' });
  await confirmarLevantar.getByRole('textbox', { name: 'Motivo del levantamiento', exact: true }).fill('Fin de la prueba');
  const levantamiento = new RegExp(`^/api/v1/clientes/${deCliente2.sub}/bloqueos/[^/]+$`);
  const levantado = await pedido(operador1, 'PATCH', levantamiento, () => boton(confirmarLevantar, 'Levantar').click());
  expect(levantado.status(), 'levantarBloqueo').toBe(200);
  await operador1.getByRole('status').filter({ hasText: 'Bloqueo levantado.' }).waitFor();
  await operador1.getByRole('region', { name: 'Bloqueos' }).getByText('LEVANTADO', { exact: true }).first().waitFor();
  await sinSecretos(operador1, ORIGEN, 'operador1, levantar');

  const activa = await verCuenta(cliente2, 'ACTIVO');
  await activa.getByText('No hay bloqueos vigentes.', { exact: true }).waitFor();

  expect(vigias).toEqual({
    cliente1: { errores: [], evaluacion: [] },
    cliente2: { errores: [], evaluacion: [] },
    operador1: { errores: [], evaluacion: [] },
  });
});
