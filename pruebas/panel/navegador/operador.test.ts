import { randomUUID } from 'node:crypto';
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

// Abre la pantalla del operador y consulta al cliente. Con `desde`, pasa antes por esa pantalla, para que «atrás» tenga adónde ir.
async function consultar(clienteId: string, ancho = 1280, desde?: string): Promise<{ pagina: Page; errores: string[] }> {
  contexto = await abrirContexto(chrome, { ancho, esquema: 'light', sesion: { rol: 'OPERADOR', sub: 'operador-1' } });
  const pagina = await contexto.newPage();
  const errores = juntarErrores(pagina);
  if (desde !== undefined) await irA(pagina, panel.origen, desde);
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

  it('tras un alta incierta, si falla la recarga de la cuenta el formulario conserva los campos trabados y la clave (#171)', async () => {
    const { clienteId } = await clienteBloqueado('Bloqueo previo');
    const { pagina } = await consultar(clienteId);
    const pedidos = verPedidosAM2(pagina);

    await responderAlAlta(pagina, async (ruta) => {
      await ruta.fetch();
      await ruta.abort();
    });
    const dialogo = await abrirBloqueo(pagina);
    await boton(dialogo, 'Bloquear').click();
    await dialogo.getByRole('alert').filter({ hasText: 'M2 no responde' }).waitFor();
    await pagina.keyboard.press('Escape');
    await dialogo.waitFor({ state: 'hidden' });

    // Falla la recarga de `estado-cuenta` al levantar otro bloqueo: `NuevoBloqueo` y el aviso de levantamiento no deben desmontarse.
    const CUENTA = (url: URL) => /^\/api\/v1\/clientes\/[^/]+\/estado-cuenta$/.test(url.pathname);
    await pagina.route(CUENTA, (ruta) =>
      ruta.request().method() === 'GET'
        ? ruta.fulfill({
          status: 503,
          contentType: 'application/problem+json',
          body: JSON.stringify({ type: 'about:blank', title: 'Servicio no disponible', status: 503, detail: 'Caída temporal.' }),
        })
        : ruta.fallback());
    const dialogoLevantar = await abrirLevantar(pagina);
    await motivoDelLevantamiento(dialogoLevantar).fill('Pagado');
    await boton(dialogoLevantar, 'Levantar').click();
    await pagina.getByRole('status').filter({ hasText: 'Bloqueo levantado.' }).waitFor();
    await pagina.getByText('Caída temporal.').waitFor();

    expect(await formulario(pagina).getByText(AVISO_INCIERTO).isVisible()).toBe(true);
    expect(await motivo(pagina).isEditable()).toBe(false);

    await pagina.unroute(ALTA);
    await pagina.unroute(CUENTA);
    await boton(formulario(pagina), 'Reintentar').click();
    await dialogo.waitFor();
    await boton(dialogo, 'Reintentar').click();
    await dialogo.waitFor({ state: 'hidden' });
    await pagina.getByRole('status').filter({ hasText: 'Bloqueo registrado.' }).waitFor();

    const altas = pedidos.filter((p) => p.metodo === 'POST');
    expect(altas).toHaveLength(2);
    expect(altas[1]!.clave).toBe(altas[0]!.clave);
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

  it('con un motivo escrito, buscar otro UUID pide confirmación; cancelar conserva cliente y escrito, y confirmar carga el otro cliente (RNF-15.155.6)', async () => {
    const { clienteId: primero } = await clienteConEjemplo(panel, { nombre: 'Primero', apellido: 'Uno' });
    const { clienteId: segundo } = await clienteConEjemplo(panel, { nombre: 'Segundo', apellido: 'Dos' });
    const { pagina } = await consultar(primero);
    await motivo(pagina).fill('Sin guardar');

    const buscador = pagina.getByRole('textbox', { name: 'UUID del cliente', exact: true });
    await buscador.fill(segundo);
    await boton(pagina, 'Buscar').click();
    await guardia(pagina).waitFor();
    await boton(guardia(pagina), 'Cancelar').click();
    await guardia(pagina).waitFor({ state: 'hidden' });

    const identidad = pagina.getByRole('region', { name: 'Cliente consultado' });
    expect(await identidad.getByText('Primero Uno', { exact: true }).isVisible()).toBe(true);
    expect(await motivo(pagina).inputValue()).toBe('Sin guardar');
    expect(await buscador.inputValue()).toBe(segundo);

    await boton(pagina, 'Buscar').click();
    await guardia(pagina).waitFor();
    await boton(guardia(pagina), 'Salir sin guardar').click();
    await guardia(pagina).waitFor({ state: 'hidden' });
    await identidad.getByText('Segundo Dos', { exact: true }).waitFor();
    expect(await motivo(pagina).inputValue()).toBe('');
  });

  it('en fase incierto, buscar otro UUID pide confirmación y cancelar conserva los campos trabados y la clave (RNF-15.155.6)', async () => {
    const { clienteId: primero } = await clienteConEjemplo(panel, { nombre: 'Primero', apellido: 'Incierto' });
    const { clienteId: segundo } = await clienteConEjemplo(panel, { nombre: 'Segundo', apellido: 'Otro' });
    const { pagina } = await consultar(primero);
    const pedidos = verPedidosAM2(pagina);

    await responderAlAlta(pagina, async (ruta) => {
      await ruta.fetch();
      await ruta.abort();
    });
    const dialogo = await abrirBloqueo(pagina);
    await boton(dialogo, 'Bloquear').click();
    await dialogo.getByRole('alert').filter({ hasText: 'M2 no responde' }).waitFor();
    await pagina.keyboard.press('Escape');
    await dialogo.waitFor({ state: 'hidden' });

    await pagina.getByRole('textbox', { name: 'UUID del cliente', exact: true }).fill(segundo);
    await boton(pagina, 'Buscar').click();
    await guardia(pagina).waitFor();
    await boton(guardia(pagina), 'Cancelar').click();
    await guardia(pagina).waitFor({ state: 'hidden' });

    expect(await pagina.getByRole('region', { name: 'Cliente consultado' }).getByText('Primero Incierto', { exact: true }).isVisible()).toBe(true);
    expect(await formulario(pagina).getByText(AVISO_INCIERTO).isVisible()).toBe(true);
    expect(await motivo(pagina).isEditable()).toBe(false);

    await pagina.unroute(ALTA);
    await boton(formulario(pagina), 'Reintentar').click();
    await dialogo.waitFor();
    await boton(dialogo, 'Reintentar').click();
    await dialogo.waitFor({ state: 'hidden' });
    await pagina.getByRole('status').filter({ hasText: 'Bloqueo registrado.' }).waitFor();

    const altas = pedidos.filter((p) => p.metodo === 'POST');
    expect(altas).toHaveLength(2);
    expect(altas[1]!.clave).toBe(altas[0]!.clave);
  });

  it('con un motivo escrito, buscar el mismo UUID no pide confirmación y conserva lo escrito (RNF-15.155.6)', async () => {
    const { clienteId } = await clienteConEjemplo(panel);
    const { pagina } = await consultar(clienteId);
    await motivo(pagina).fill('Sin guardar');

    await boton(pagina, 'Buscar').click();

    expect(await guardia(pagina).isVisible()).toBe(false);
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

describe('identidad del cliente y URL (spec 155, T8)', () => {
  it('a 360 px, nombre y apellido de 100 + 100 caracteres se recortan con «…» en una línea, sin desborde, y quedan enteros en el DOM (RF-2.6.155.1)', async () => {
    const { clienteId } = await clienteConEjemplo(panel, { nombre: NOMBRE, apellido: APELLIDO });
    const { pagina, errores } = await consultar(clienteId, 360);

    const nombre = pagina.getByRole('region', { name: 'Cliente consultado' }).getByText(`${NOMBRE} ${APELLIDO}`, { exact: true });
    const medida = await nombre.evaluate((elemento) => {
      const estilo = getComputedStyle(elemento);
      return {
        recortado: elemento.scrollWidth > elemento.clientWidth,
        puntos: estilo.textOverflow,
        // Chrome resuelve el `line-height` sin unidad a píxeles.
        lineas: Math.round(elemento.getBoundingClientRect().height / Number.parseFloat(estilo.lineHeight)),
        derecha: elemento.getBoundingClientRect().right,
        ventana: document.documentElement.clientWidth,
      };
    });

    expect(medida.recortado).toBe(true);
    expect(medida.puntos).toBe('ellipsis');
    expect(medida.lineas).toBe(1);
    expect(medida.derecha).toBeLessThanOrEqual(medida.ventana);
    expect(await desbordeHorizontal(pagina)).toBe(0);
    expect(errores).toEqual([]);
  });

  async function consultarConPerfil(clienteId: string, alPedirPerfil: (ruta: Route) => Promise<void> | void) {
    contexto = await abrirContexto(chrome, { ancho: 1280, esquema: 'light', sesion: { rol: 'OPERADOR', sub: 'operador-1' } });
    const pagina = await contexto.newPage();
    const errores = juntarErrores(pagina);
    const PERFIL = (url: URL) => /^\/api\/v1\/clientes\/[^/]+$/.test(url.pathname);
    await pagina.route(PERFIL, (ruta) => (ruta.request().method() === 'GET' ? alPedirPerfil(ruta) : ruta.fallback()));
    await irA(pagina, panel.origen, '#/operador');
    await pagina.getByRole('textbox', { name: 'UUID del cliente', exact: true }).fill(clienteId);
    await boton(pagina, 'Buscar').click();
    return { pagina, errores, quitarRutaPerfil: () => pagina.unroute(PERFIL) };
  }

  it('si obtenerCliente falla, la identidad muestra el UUID con «Reintentar», el diálogo nombra al cliente por su UUID y el bloqueo se registra igual (RF-2.6.155.2)', async () => {
    const { clienteId } = await clienteConEjemplo(panel, { nombre: 'Rocío', apellido: 'Reintentada' });
    const { pagina, errores, quitarRutaPerfil } = await consultarConPerfil(clienteId, (ruta) =>
      ruta.fulfill({
        status: 503,
        contentType: 'application/problem+json',
        body: JSON.stringify({ type: 'about:blank', title: 'Servicio no disponible', status: 503, detail: 'La base no responde.' }),
      }),
    );
    await esperarPantalla(pagina);

    const identidad = pagina.getByRole('region', { name: 'Cliente consultado' });
    expect(await identidad.getByText(clienteId, { exact: true }).isVisible()).toBe(true);
    expect(await identidad.getByText('No se pudo obtener el nombre del cliente.').isVisible()).toBe(true);
    expect(await identidad.getByText('Rocío').count()).toBe(0);

    const dialogo = await abrirBloqueo(pagina);
    expect(await dialogo.textContent()).toContain(clienteId);
    await boton(dialogo, 'Bloquear').click();
    await dialogo.waitFor({ state: 'hidden' });
    await pagina.getByRole('status').filter({ hasText: 'Bloqueo registrado.' }).waitFor();

    // «Reintentar» vuelve a pedir el perfil, que ahora responde.
    await quitarRutaPerfil();
    await boton(identidad, 'Reintentar').click();
    await identidad.getByText('Rocío Reintentada', { exact: true }).waitFor();
    // Chrome anota en la consola el `503` fabricado («Failed to load resource»): es el único error aceptado.
    expect(errores.filter((error) => !/status of 503/.test(error))).toEqual([]);
  });

  it('mientras obtenerCliente carga, el diálogo no muestra el UUID ni permite confirmar hasta que responda (#171)', async () => {
    const { clienteId } = await clienteConEjemplo(panel, { nombre: 'Lenta', apellido: 'Demorada' });
    let liberarPerfil!: () => void;
    const esperaPerfil = new Promise<void>((resolver) => {
      liberarPerfil = resolver;
    });
    const { pagina, errores } = await consultarConPerfil(clienteId, async (ruta) => {
      await esperaPerfil;
      await ruta.continue();
    });
    await boton(pagina, 'Bloquear cliente').waitFor();

    const dialogo = await abrirBloqueo(pagina);
    const textoMientrasCarga = await dialogo.textContent();
    expect(textoMientrasCarga).toContain('Cargando nombre…');
    expect(textoMientrasCarga).not.toContain(clienteId);
    expect(await boton(dialogo, 'Bloquear').isDisabled()).toBe(true);

    liberarPerfil();
    await dialogo.getByText('Lenta Demorada', { exact: true }).waitFor();
    expect(await boton(dialogo, 'Bloquear').isDisabled()).toBe(false);
    await boton(dialogo, 'Bloquear').click();
    await dialogo.waitFor({ state: 'hidden' });
    await pagina.getByRole('status').filter({ hasText: 'Bloqueo registrado.' }).waitFor();
    expect(errores).toEqual([]);
  });

  it('ninguna URL por la que pasa el panel lleva el UUID consultado: ni al consultar, ni al bloquear, ni al levantar (RNF-19.155.1)', async () => {
    const { clienteId } = await clienteConEjemplo(panel);
    contexto = await abrirContexto(chrome, { ancho: 1280, esquema: 'light', sesion: { rol: 'OPERADOR', sub: 'operador-1' } });
    const pagina = await contexto.newPage();
    const urls: string[] = [];
    pagina.on('framenavigated', (marco) => {
      if (marco === pagina.mainFrame()) urls.push(marco.url());
    });
    await irA(pagina, panel.origen, '#/operador');
    await pagina.getByRole('textbox', { name: 'UUID del cliente', exact: true }).fill(clienteId);
    await boton(pagina, 'Buscar').click();
    await esperarPantalla(pagina);

    const dialogo = await abrirBloqueo(pagina);
    await boton(dialogo, 'Bloquear').click();
    await pagina.getByRole('status').filter({ hasText: 'Bloqueo registrado.' }).waitFor();
    const levantar = await abrirLevantar(pagina);
    await motivoDelLevantamiento(levantar).fill('Se pagó');
    await boton(levantar, 'Levantar').click();
    await pagina.getByRole('status').filter({ hasText: 'Bloqueo levantado.' }).waitFor();
    urls.push(await pagina.evaluate(() => window.location.href));

    expect(urls.length).toBeGreaterThan(0);
    expect(urls.filter((url) => url.toLowerCase().includes(clienteId.toLowerCase()))).toEqual([]);
    expect(await pagina.evaluate(() => JSON.stringify(history.state) ?? '')).not.toContain(clienteId);
  });
});

const operadorDeApi = () => panel.api(() => ({ rol: 'OPERADOR', sub: 'operador-1' }));
const dialogoDeLevantar = (pagina: Page) => pagina.getByRole('dialog', { name: 'Levantar el bloqueo' });
const motivoDelLevantamiento = (lugar: Page | Locator) => lugar.getByRole('textbox', { name: 'Motivo del levantamiento', exact: true });
const historial = (pagina: Page) => pagina.getByRole('heading', { level: 2, name: 'Historial de bloqueos' });
const botonLevantar = (pagina: Page) => pagina.getByRole('button', { name: /^Levantar el bloqueo/ });
const PATCH_DE_LEVANTAR = (url: URL) => /^\/api\/v1\/clientes\/[^/]+\/bloqueos\/[^/]+$/.test(url.pathname);

// Un cliente con un bloqueo vigente de ese motivo.
async function clienteBloqueado(motivoDelBloqueo = 'Pagos pendientes') {
  const { clienteId } = await clienteConEjemplo(panel);
  const bloqueo = await operadorDeApi().crearBloqueo(clienteId, { motivo: motivoDelBloqueo }, randomUUID());
  return { clienteId, bloqueoId: bloqueo.bloqueoId };
}

// Toca «Levantar» en el único bloqueo vigente: el diálogo queda abierto.
async function abrirLevantar(pagina: Page): Promise<Locator> {
  await botonLevantar(pagina).click();
  const dialogo = dialogoDeLevantar(pagina);
  await dialogo.waitFor();
  return dialogo;
}

describe('levantar con diálogo y motivo (spec 155, T7)', () => {
  it('el diálogo muestra el motivo del bloqueo; el foco va al campo; Escape descarta lo escrito y el foco vuelve a «Levantar» (RF-2.6.155.4, RF-2.6.155.5)', async () => {
    const { clienteId } = await clienteBloqueado();
    const { pagina, errores } = await consultar(clienteId);
    const pedidos = verPedidosAM2(pagina);

    const dialogo = await abrirLevantar(pagina);
    expect(await dialogo.textContent()).toContain('Pagos pendientes');
    expect(await tieneFoco(motivoDelLevantamiento(dialogo))).toBe(true);
    await motivoDelLevantamiento(dialogo).fill('Se pagó');
    await pagina.keyboard.press('Escape');
    await dialogo.waitFor({ state: 'hidden' });

    expect(await tieneFoco(botonLevantar(pagina))).toBe(true);
    expect(pedidos.filter((p) => p.metodo === 'PATCH')).toEqual([]);
    await abrirLevantar(pagina);
    expect(await motivoDelLevantamiento(dialogo).inputValue()).toBe('');
    expect(errores).toEqual([]);
  });

  it('el formulario ya no está dentro de la fila, y un motivo vacío se marca junto al campo sin pedir nada', async () => {
    const { clienteId } = await clienteBloqueado();
    const { pagina } = await consultar(clienteId);
    const pedidos = verPedidosAM2(pagina);

    const dialogo = await abrirLevantar(pagina);
    expect(await pagina.getByRole('listitem').getByRole('textbox').count()).toBe(0);
    await boton(dialogo, 'Levantar').click();

    expect(await dialogo.getByText('Escribí el motivo.').isVisible()).toBe(true);
    expect(await motivoDelLevantamiento(dialogo).getAttribute('aria-invalid')).toBe('true');
    expect(await dialogo.isVisible()).toBe(true);
    expect(pedidos.filter((p) => p.metodo === 'PATCH')).toEqual([]);
  });

  it('motivos de 500 caracteres, el del bloqueo y el del levantamiento, sin desborde a 360 px', async () => {
    const { clienteId } = await clienteBloqueado(MOTIVO);
    const { pagina } = await consultar(clienteId, 360);

    const dialogo = await abrirLevantar(pagina);
    await motivoDelLevantamiento(dialogo).fill(MOTIVO);

    expect(await dialogo.textContent()).toContain(MOTIVO);
    expect(await desbordeHorizontal(pagina)).toBe(0);
    const caja = await dialogo.evaluate((elemento) => ({
      sobra: elemento.scrollWidth - elemento.clientWidth,
      derecha: elemento.getBoundingClientRect().right,
      ventana: document.documentElement.clientWidth,
    }));
    expect(caja.sobra).toBe(0);
    expect(caja.derecha).toBeLessThanOrEqual(caja.ventana);
  });

  it('«Levantando…» mientras espera; el éxito cierra, avisa, recarga y deja el foco en «Historial de bloqueos» (RF-2.6.83.2)', async () => {
    const { clienteId } = await clienteBloqueado();
    const { pagina } = await consultar(clienteId);
    await pagina.route(PATCH_DE_LEVANTAR, async (ruta) => {
      await new Promise((listo) => setTimeout(listo, 800));
      await ruta.fallback();
    });

    const dialogo = await abrirLevantar(pagina);
    await motivoDelLevantamiento(dialogo).fill('Se pagó');
    await boton(dialogo, 'Levantar').click();
    expect(await boton(dialogo, 'Levantando…').isDisabled()).toBe(true);
    await dialogo.waitFor({ state: 'hidden' });

    await pagina.getByRole('status').filter({ hasText: 'Bloqueo levantado.' }).waitFor();
    await esperarPantalla(pagina);
    expect(await tieneFoco(historial(pagina))).toBe(true);
    expect(await botonLevantar(pagina).count()).toBe(0);
  });

  it('un 400 deja corregir el motivo y volver a confirmar (RF-2.6.155.7)', async () => {
    const { clienteId } = await clienteBloqueado();
    const { pagina } = await consultar(clienteId);
    let rechazados = 0;
    await pagina.route(PATCH_DE_LEVANTAR, async (ruta) => {
      if (rechazados++ > 0) return ruta.fallback();
      await ruta.fulfill({
        status: 400,
        contentType: 'application/problem+json',
        body: JSON.stringify({ type: '/errores/validacion', title: 'Solicitud inválida', status: 400, detail: 'motivo: no se acepta.' }),
      });
    });

    const dialogo = await abrirLevantar(pagina);
    await motivoDelLevantamiento(dialogo).fill('Primero');
    await boton(dialogo, 'Levantar').click();
    await dialogo.getByRole('alert').filter({ hasText: 'Solicitud inválida' }).waitFor();
    expect(await botonesDe(dialogo)).toEqual(['Cancelar', 'Levantar']);
    expect(await motivoDelLevantamiento(dialogo).isEditable()).toBe(true);
    await motivoDelLevantamiento(dialogo).fill('Corregido');
    await boton(dialogo, 'Levantar').click();
    await dialogo.waitFor({ state: 'hidden' });

    const { items } = await operadorDeApi().listarBloqueos(clienteId);
    expect(items[0]).toMatchObject({ vigente: false, motivoLevantamiento: 'Corregido' });
  });

  it('un 409 (otro operador ya lo levantó) recarga, deja solo «Cancelar» y al cerrar el foco va a «Historial de bloqueos» (RF-2.6.155.7)', async () => {
    const { clienteId, bloqueoId } = await clienteBloqueado();
    const { pagina } = await consultar(clienteId);

    const dialogo = await abrirLevantar(pagina);
    await operadorDeApi().levantarBloqueo(clienteId, bloqueoId, { motivo: 'Lo levantó otro' });
    await motivoDelLevantamiento(dialogo).fill('Tarde');
    await boton(dialogo, 'Levantar').click();
    await dialogo.getByRole('alert').filter({ hasText: 'Ese bloqueo ya estaba levantado.' }).waitFor();

    expect(await botonesDe(dialogo)).toEqual(['Cancelar']);
    expect(await textoDelFoco(pagina)).toBe('Cancelar');
    await boton(dialogo, 'Cancelar').click();
    await dialogo.waitFor({ state: 'hidden' });
    await esperarPantalla(pagina);
    expect(await tieneFoco(historial(pagina))).toBe(true);
    expect(await botonLevantar(pagina).count()).toBe(0);
    expect(await pagina.getByText('Lo levantó otro').isVisible()).toBe(true);
  });

  it('con el diálogo abierto y un motivo escrito, «atrás» pide confirmación y cancelar deja todo como estaba (RNF-15.155.1)', async () => {
    const { clienteId } = await clienteBloqueado();
    const { pagina } = await consultar(clienteId, 1280, '#/detalle-tecnico');

    const dialogo = await abrirLevantar(pagina);
    await motivoDelLevantamiento(dialogo).fill('Sin guardar');
    await pagina.evaluate(() => history.back());
    await guardia(pagina).waitFor();
    await boton(guardia(pagina), 'Cancelar').click();
    await guardia(pagina).waitFor({ state: 'hidden' });

    expect(await pagina.evaluate(() => window.location.hash)).toBe('#/operador');
    expect(await dialogo.isVisible()).toBe(true);
    expect(await motivoDelLevantamiento(dialogo).inputValue()).toBe('Sin guardar');
  });
});
