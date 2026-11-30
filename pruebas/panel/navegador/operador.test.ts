import type { Browser, BrowserContext, Locator, Page, Route } from 'playwright-core';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  abrirChrome,
  abrirContexto,
  clienteConEjemplo,
  desbordeHorizontal,
  DIRECTORIO_CLIENTE,
  esperarPantalla,
  irA,
  juntarErrores,
  verPedidosAM2,
} from '../ayudas/navegador.js';
import { levantarPanelConM2, type PanelConM2 } from '../ayudas/panel-con-m2.js';

// La pantalla del operador con sus diálogos (spec 155, T6 y T7), en Chrome contra el panel servido por su servidor y M2 de verdad,
// en el modo de desarrollo. Las de integración dibujan sin DOM y no pueden hacer clic ni mover el foco: lo interactivo va acá. Las
// fases del alta las prueba `unitarias/bloqueo-nuevo.test.ts`, y la clave contra M2, `integracion/pantalla-operador.test.ts`.

let panel: PanelConM2;
let chrome: Browser;
beforeAll(async () => {
  [panel, chrome] = await Promise.all([levantarPanelConM2({ directorioCliente: DIRECTORIO_CLIENTE }), abrirChrome()]);
}, 60_000);
afterAll(async () => {
  await chrome?.close();
  await panel?.cerrar();
});

let contexto: BrowserContext | undefined;
afterEach(async () => {
  await contexto?.close();
  contexto = undefined;
});

// Los valores máximos del contrato, sin espacios para que no se puedan partir entre palabras: el peor caso.
const NOMBRE = 'Bartolomeo'.repeat(10);
const APELLIDO = 'Montenegro'.repeat(10);
const MOTIVO = 'Morosidad'.repeat(55) + 'Final';
const AVISO_INCIERTO = 'El bloqueo pudo haberse registrado: reintentá con los mismos datos.';

const boton = (lugar: Page | Locator, nombre: string) => lugar.getByRole('button', { name: nombre, exact: true });
const motivo = (pagina: Page) => pagina.getByRole('textbox', { name: 'Motivo', exact: true });
const fin = (pagina: Page) => pagina.getByLabel(/Fin del bloqueo/);
const dialogoDeBloqueo = (pagina: Page) => pagina.getByRole('dialog', { name: 'Confirmar el bloqueo' });
const formulario = (pagina: Page) => pagina.getByRole('form', { name: 'Bloquear al cliente' });
const guardia = (pagina: Page) => pagina.getByRole('dialog', { name: 'Hay cambios sin guardar' });
const tieneFoco = (control: Locator) => control.evaluate((elemento) => elemento === document.activeElement);
const textoDelFoco = (pagina: Page) => pagina.evaluate(() => document.activeElement?.textContent?.trim());
const botonesDe = (lugar: Locator) => lugar.getByRole('button').allTextContents();
// Un `datetime-local` (hora de quien corre la prueba), como lo escribe el operador.
const horaLocal = (fecha: Date) => new Date(fecha.getTime() - fecha.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

// Abre la pantalla del operador y consulta al cliente.
async function consultar(clienteId: string, ancho = 1280): Promise<{ pagina: Page; errores: string[] }> {
  contexto = await abrirContexto(chrome, { ancho, esquema: 'light', sesion: { rol: 'OPERADOR', sub: 'operador-1' } });
  const pagina = await contexto.newPage();
  const errores = juntarErrores(pagina);
  await irA(pagina, panel.origen, '#/operador');
  await pagina.getByRole('textbox', { name: 'UUID del cliente', exact: true }).fill(clienteId);
  await boton(pagina, 'Buscar').click();
  await esperarPantalla(pagina);
  return { pagina, errores };
}

// Escribe el motivo y toca «Bloquear cliente»: el diálogo queda abierto.
async function abrirBloqueo(pagina: Page, texto = 'Revisión de pagos'): Promise<Locator> {
  await motivo(pagina).fill(texto);
  await boton(pagina, 'Bloquear cliente').click();
  const dialogo = dialogoDeBloqueo(pagina);
  await dialogo.waitFor();
  return dialogo;
}

// El alta que manda el navegador, para responderla o cortarla a mano.
const ALTA = (url: URL) => /^\/api\/v1\/clientes\/[^/]+\/bloqueos$/.test(url.pathname);
async function responderAlAlta(pagina: Page, responder: (ruta: Route) => Promise<void>): Promise<void> {
  await pagina.route(ALTA, (ruta) => (ruta.request().method() === 'POST' ? responder(ruta) : ruta.fallback()));
}
const rechazoDeM2 = (ruta: Route) =>
  ruta.fulfill({
    status: 400,
    contentType: 'application/problem+json',
    body: JSON.stringify({ type: '/errores/validacion', title: 'Solicitud inválida', status: 400, detail: 'motivo: no se acepta.' }),
  });

describe('bloquear con diálogo (spec 155, T6)', () => {
  it('el diálogo muestra el nombre completo de 100 + 100 caracteres y un motivo de 500, sin desborde a 360 px (RF-2.6.155.10)', async () => {
    const { clienteId } = await clienteConEjemplo(panel, { nombre: NOMBRE, apellido: APELLIDO });
    const { pagina, errores } = await consultar(clienteId, 360);

    const dialogo = await abrirBloqueo(pagina, MOTIVO);

    const texto = await dialogo.textContent();
    expect(texto).toContain(`${NOMBRE} ${APELLIDO}`);
    expect(texto).toContain(MOTIVO);
    expect(texto).toContain('Hasta que se levante');
    expect(await desbordeHorizontal(pagina)).toBe(0);
    const caja = await dialogo.evaluate((elemento) => ({
      sobra: elemento.scrollWidth - elemento.clientWidth,
      derecha: elemento.getBoundingClientRect().right,
      ventana: document.documentElement.clientWidth,
    }));
    expect(caja.sobra).toBe(0);
    expect(caja.derecha).toBeLessThanOrEqual(caja.ventana);
    expect(errores).toEqual([]);
  });

  it('el foco entra en «Cancelar»; Escape cierra sin pedidos, conserva lo escrito y devuelve el foco a «Bloquear cliente» (RF-2.6.155.5)', async () => {
    const { clienteId } = await clienteConEjemplo(panel);
    const { pagina, errores } = await consultar(clienteId);
    const pedidos = verPedidosAM2(pagina);
    await fin(pagina).fill(horaLocal(new Date(Date.now() + 24 * 3600_000)));

    const dialogo = await abrirBloqueo(pagina);
    expect(await textoDelFoco(pagina)).toBe('Cancelar');
    await pagina.keyboard.press('Escape');
    await dialogo.waitFor({ state: 'hidden' });

    expect(await tieneFoco(boton(pagina, 'Bloquear cliente'))).toBe(true);
    expect(await motivo(pagina).inputValue()).toBe('Revisión de pagos');
    expect(await fin(pagina).inputValue()).not.toBe('');
    expect(pedidos.filter((p) => p.metodo === 'POST')).toEqual([]);
    expect(errores).toEqual([]);
  });

  it('«Cancelar» tampoco pide nada y deja editar', async () => {
    const { clienteId } = await clienteConEjemplo(panel);
    const { pagina } = await consultar(clienteId);
    const pedidos = verPedidosAM2(pagina);

    const dialogo = await abrirBloqueo(pagina);
    await boton(dialogo, 'Cancelar').click();
    await dialogo.waitFor({ state: 'hidden' });

    expect(await motivo(pagina).isEditable()).toBe(true);
    expect(await motivo(pagina).inputValue()).toBe('Revisión de pagos');
    expect(pedidos.filter((p) => p.metodo === 'POST')).toEqual([]);
  });

  it('confirmar dice «Bloqueando…» mientras espera y después avisa «Bloqueo registrado.»', async () => {
    const { clienteId } = await clienteConEjemplo(panel);
    const { pagina } = await consultar(clienteId);
    await responderAlAlta(pagina, async (ruta) => {
      await new Promise((listo) => setTimeout(listo, 800));
      await ruta.fallback();
    });

    const dialogo = await abrirBloqueo(pagina);
    await boton(dialogo, 'Bloquear').click();
    expect(await boton(dialogo, 'Bloqueando…').isDisabled()).toBe(true);
    expect(await boton(dialogo, 'Cancelar').isDisabled()).toBe(true);
    await dialogo.waitFor({ state: 'hidden' });

    await pagina.getByRole('status').filter({ hasText: 'Bloqueo registrado.' }).waitFor();
    expect(await motivo(pagina).inputValue()).toBe('');
    expect(await tieneFoco(boton(pagina, 'Bloquear cliente'))).toBe(true);
  });

  it('un 4xx: el error en el diálogo con solo «Cancelar», que tiene el foco y vuelve al formulario editable (RF-2.6.155.8)', async () => {
    const { clienteId } = await clienteConEjemplo(panel);
    const { pagina } = await consultar(clienteId);
    await responderAlAlta(pagina, rechazoDeM2);

    const dialogo = await abrirBloqueo(pagina);
    await boton(dialogo, 'Bloquear').click();
    await dialogo.getByRole('alert').filter({ hasText: 'Solicitud inválida' }).waitFor();

    expect(await botonesDe(dialogo)).toEqual(['Cancelar']);
    expect(await textoDelFoco(pagina)).toBe('Cancelar');
    await boton(dialogo, 'Cancelar').click();
    await dialogo.waitFor({ state: 'hidden' });
    expect(await motivo(pagina).isEditable()).toBe(true);
    expect(await motivo(pagina).inputValue()).toBe('Revisión de pagos');
    expect(await tieneFoco(boton(pagina, 'Bloquear cliente'))).toBe(true);
  });

  it('una respuesta perdida traba los campos; al cerrar, el aviso y «Reintentar» con el foco; reintentar deja un solo bloqueo (RF-2.6.155.9, RF-2.6.155.11)', async () => {
    const { clienteId } = await clienteConEjemplo(panel);
    const { pagina } = await consultar(clienteId);
    const pedidos = verPedidosAM2(pagina);
    // M2 recibe el alta y la guarda, pero la respuesta no llega al panel.
    await responderAlAlta(pagina, async (ruta) => {
      await ruta.fetch();
      await ruta.abort();
    });

    const dialogo = await abrirBloqueo(pagina);
    await boton(dialogo, 'Bloquear').click();
    await dialogo.getByRole('alert').filter({ hasText: 'M2 no responde' }).waitFor();
    expect(await botonesDe(dialogo)).toEqual(['Cancelar', 'Reintentar']);
    await boton(dialogo, 'Cancelar').click();
    await dialogo.waitFor({ state: 'hidden' });

    expect(await motivo(pagina).isDisabled()).toBe(true);
    expect(await fin(pagina).isDisabled()).toBe(true);
    expect(await boton(pagina, 'Bloquear cliente').isDisabled()).toBe(true);
    expect(await formulario(pagina).getByText(AVISO_INCIERTO).isVisible()).toBe(true);
    expect(await tieneFoco(boton(pagina, 'Reintentar'))).toBe(true);

    // «Reintentar» vuelve a abrir el diálogo; ahí, el reintento llega a M2 y devuelve el bloqueo ya guardado.
    await pagina.unroute(ALTA);
    await boton(pagina, 'Reintentar').click();
    await dialogo.waitFor();
    await boton(dialogo, 'Reintentar').click();
    await dialogo.waitFor({ state: 'hidden' });
    await pagina.getByRole('status').filter({ hasText: 'Bloqueo registrado.' }).waitFor();

    const altas = pedidos.filter((p) => p.metodo === 'POST');
    expect(altas).toHaveLength(2);
    expect(altas[1]!.clave).toBe(altas[0]!.clave);
    expect(await motivo(pagina).isEditable()).toBe(true);
    const bloqueos = await panel.api(() => ({ rol: 'OPERADOR', sub: 'operador-1' })).listarBloqueos(clienteId);
    expect(bloqueos.items.filter((b) => b.motivo === 'Revisión de pagos')).toHaveLength(1);
  });

  it('reabrir desde el «Reintentar» del formulario y recibir un 4xx: al cancelar, los campos se destraban y el foco va a «Bloquear cliente» (RF-2.6.155.13)', async () => {
    const { clienteId } = await clienteConEjemplo(panel);
    const { pagina } = await consultar(clienteId);
    await responderAlAlta(pagina, async (ruta) => {
      await ruta.fetch();
      await ruta.abort();
    });
    const dialogo = await abrirBloqueo(pagina);
    await boton(dialogo, 'Bloquear').click();
    await dialogo.getByRole('alert').filter({ hasText: 'M2 no responde' }).waitFor();
    await pagina.keyboard.press('Escape');
    await dialogo.waitFor({ state: 'hidden' });

    // Con `route.fetch()`, M2 ya guardó el primer intento y respondería 201: el 4xx se fabrica.
    await pagina.unroute(ALTA);
    await responderAlAlta(pagina, rechazoDeM2);
    await boton(pagina, 'Reintentar').click();
    await dialogo.waitFor();
    await boton(dialogo, 'Reintentar').click();
    await dialogo.getByRole('alert').filter({ hasText: 'Solicitud inválida' }).waitFor();
    expect(await botonesDe(dialogo)).toEqual(['Cancelar']);
    await boton(dialogo, 'Cancelar').click();
    await dialogo.waitFor({ state: 'hidden' });

    expect(await tieneFoco(boton(pagina, 'Bloquear cliente'))).toBe(true);
    expect(await motivo(pagina).isEditable()).toBe(true);
    expect(await formulario(pagina).getByText(AVISO_INCIERTO).count()).toBe(0);
  });

  it('una fecha que vence con el diálogo abierto: al confirmar no pide nada, cierra y el foco va al campo con el error', async () => {
    const { clienteId } = await clienteConEjemplo(panel);
    const { pagina } = await consultar(clienteId);
    const pedidos = verPedidosAM2(pagina);
    await fin(pagina).fill(horaLocal(new Date(Date.now() + 3600_000)));
    const dialogo = await abrirBloqueo(pagina);

    await pagina.clock.setFixedTime(new Date(Date.now() + 3 * 3600_000));
    await boton(dialogo, 'Bloquear').click();
    await dialogo.waitFor({ state: 'hidden' });

    expect(await tieneFoco(fin(pagina))).toBe(true);
    expect(await pagina.getByText('El fin tiene que ser posterior a ahora.').isVisible()).toBe(true);
    expect(pedidos.filter((p) => p.metodo === 'POST')).toEqual([]);
  });

  it('con un motivo escrito, un enlace del menú pide confirmación y cancelar deja lo escrito (RNF-15.155.1)', async () => {
    const { clienteId } = await clienteConEjemplo(panel);
    const { pagina } = await consultar(clienteId);
    await motivo(pagina).fill('Sin guardar');

    await pagina.getByRole('link', { name: 'Evaluación', exact: true }).click();
    await guardia(pagina).waitFor();
    await boton(guardia(pagina), 'Cancelar').click();
    await guardia(pagina).waitFor({ state: 'hidden' });

    expect(await pagina.evaluate(() => window.location.hash)).toBe('#/operador');
    expect(await motivo(pagina).inputValue()).toBe('Sin guardar');
  });

  it('la ficha muestra al cliente consultado y el encabezado sigue con el operador (RNF-19.155.1)', async () => {
    const { clienteId } = await clienteConEjemplo(panel, { nombre: 'Clarisa', apellido: 'Consultada' });
    const { pagina } = await consultar(clienteId);

    expect(await pagina.getByRole('region', { name: 'Cliente consultado' }).getByText('Clarisa Consultada').isVisible()).toBe(true);
    const encabezado = (await pagina.locator('header').textContent()) ?? '';
    expect(encabezado).not.toContain('Clarisa');
    expect(encabezado).toContain('operador-1');
    expect(await pagina.evaluate(() => window.location.href)).not.toContain(clienteId);
  });
});
