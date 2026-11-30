import { chromium, type Browser, type Locator, type Page } from 'playwright-core';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { USUARIOS_DE_EJEMPLO } from '../ayudas/realm.js';
import { ORIGEN } from './entorno.js';
import { completar, ingresar } from './navegador.js';

// El operador y la evaluación en el modo real (spec 155, T9; RNF-12.155.1, RF-2.6.155.1, RF-2.6.155.3, RF-2.6.83.2, RNF-15.155.5),
// con Keycloak, M2 y el panel de `docker-compose.front.yml`. `cliente3` no lo usa ninguna otra prueba de este proyecto: completa su
// perfil («Cliente Prueba», el de `completar`) para que el operador tenga a quién consultar.

const CLIENTE = USUARIOS_DE_EJEMPLO.find((u) => u.usuario === 'cliente3')!;
const HERRAMIENTAS = ['Evaluación', 'Otro módulo', 'Detalle técnico', 'M6 simulado', 'Demostración'];
const SIN_PERMISO = ['#/otro-modulo', '#/m6-simulado', '#/demostracion'];

const boton = (lugar: Page | Locator, nombre: string) => lugar.getByRole('button', { name: nombre, exact: true });
const dialogoDeBloqueo = (pagina: Page) => pagina.getByRole('dialog', { name: 'Confirmar el bloqueo' });
const tituloDelAlta = (pagina: Page) => pagina.getByRole('heading', { level: 2, name: 'Bloquear al cliente', exact: true });
const enlacesDeLaBarra = (pagina: Page) => pagina.getByRole('navigation', { name: 'Pantallas' }).getByRole('link').allTextContents();

async function consultar(pagina: Page): Promise<void> {
  await pagina.goto(`${ORIGEN}/#/operador`);
  await pagina.getByRole('heading', { name: 'Operador: bloqueos', exact: true }).waitFor();
  await pagina.getByRole('textbox', { name: 'UUID del cliente', exact: true }).fill(CLIENTE.id);
  await boton(pagina, 'Buscar').click();
  await pagina.getByRole('region', { name: 'Cliente consultado' }).getByText('Cliente Prueba', { exact: true }).waitFor();
}

async function abrirBloqueo(pagina: Page, motivo: string): Promise<Locator> {
  await pagina.getByRole('textbox', { name: 'Motivo', exact: true }).fill(motivo);
  await boton(pagina, 'Bloquear cliente').click();
  const dialogo = dialogoDeBloqueo(pagina);
  await dialogo.waitFor();
  return dialogo;
}

// Las altas que manda el navegador: el primer intento y los reintentos.
const ALTA = (url: URL) => /\/api\/v1\/clientes\/[^/]+\/bloqueos$/.test(url.pathname);
const problema = (status: number, title: string) => ({
  status,
  contentType: 'application/problem+json',
  body: JSON.stringify({ type: 'about:blank', title, status, detail: title }),
});

let chrome: Browser;
beforeAll(async () => {
  chrome = await chromium.launch({ channel: 'chrome', headless: true });
  const delCliente = await chrome.newContext();
  try {
    const pagina = await delCliente.newPage();
    await ingresar(pagina, CLIENTE.usuario);
    await completar(pagina);
  } finally { await delCliente.close(); }
});
afterAll(async () => { await chrome?.close(); });

it('operador1: identidad, bloqueo confirmado en el diálogo, sin evaluación, y el foco en el título si la sesión vence con el diálogo abierto', async () => {
  {
    const contexto = await chrome.newContext({ viewport: { width: 1280, height: 800 } });
    try {
      const pagina = await contexto.newPage();
      await ingresar(pagina, 'operador1');

      // La identidad, con nombre y apellido (RF-2.6.155.1), y un bloqueo confirmado en el diálogo que aparece en el historial
      // (RF-2.6.155.3, RF-2.6.83.2).
      await consultar(pagina);
      const dialogo = await abrirBloqueo(pagina, 'Bloqueo confirmado en modo real');
      expect(await dialogo.textContent()).toContain('Cliente Prueba');
      const [alta] = await Promise.all([
        pagina.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/bloqueos')),
        boton(dialogo, 'Bloquear').click(),
      ]);
      expect(alta.status()).toBe(201);
      await pagina.getByRole('status').filter({ hasText: 'Bloqueo registrado.' }).waitFor();
      // El motivo también sale en el estado de cuenta, como bloqueo vigente: se busca en el historial.
      await pagina.getByRole('region', { name: 'Bloqueos' }).getByText('Bloqueo confirmado en modo real', { exact: true }).waitFor();

      // Sin evaluación en la barra (RNF-12.155.1): ni el acceso ni las herramientas.
      const enlaces = await enlacesDeLaBarra(pagina);
      expect(enlaces.length).toBeGreaterThan(0);
      expect(enlaces.filter((texto) => HERRAMIENTAS.some((h) => texto.includes(h)))).toEqual([]);

      for (const hash of SIN_PERMISO) {
        await pagina.goto(`${ORIGEN}/${hash}`);
        await pagina.getByRole('heading', { level: 1, name: 'Acceso no permitido', exact: true }).waitFor();
      }
      await pagina.goto(`${ORIGEN}/#/detalle-tecnico`);
      await pagina.getByRole('heading', { level: 1, name: 'Detalle técnico', exact: true }).waitFor();
      expect((await enlacesDeLaBarra(pagina)).filter((texto) => texto.includes('Detalle técnico'))).toEqual([]);

      // La sesión vence con el diálogo abierto (RNF-15.155.5): el panel deshabilita los botones de acción, así que al cerrar el
      // foco va al título «Bloquear al cliente» y no queda en el cuerpo de la página.
      await consultar(pagina);
      await pagina.route(ALTA, (ruta) => (ruta.request().method() === 'POST' ? ruta.fulfill(problema(401, 'No autenticado')) : ruta.fallback()));
      const vencido = await abrirBloqueo(pagina, 'Bloqueo con la sesión vencida');
      await boton(vencido, 'Bloquear').click();
      await vencido.getByRole('alert').waitFor();
      await pagina.keyboard.press('Escape');
      await vencido.waitFor({ state: 'hidden' });

      expect(await boton(pagina, 'Bloquear cliente').isDisabled()).toBe(true);
      expect(await tituloDelAlta(pagina).evaluate((titulo) => titulo === document.activeElement)).toBe(true);
    } finally { await contexto.close(); }
  }
});

// Un alta incierta (`503`) y un reintento que encuentra la sesión vencida (`401`): el controlador sigue en `incierto` y el diálogo
// dibuja «Reintentar», pero la sesión vencida lo deshabilita. El foco pasa a «Cancelar» y no se pierde en el diálogo (RNF-15.155.4).
it('si la sesión vence en el reintento de un alta incierta, el foco pasa a «Cancelar» y, al cerrar, al título', async () => {
  const contexto = await chrome.newContext({ viewport: { width: 1280, height: 800 } });
  try {
    const pagina = await contexto.newPage();
    await ingresar(pagina, 'operador1');
    await consultar(pagina);
    let intentos = 0;
    await pagina.route(ALTA, (ruta) => {
      if (ruta.request().method() !== 'POST') return ruta.fallback();
      intentos += 1;
      return ruta.fulfill(intentos === 1 ? problema(503, 'Servicio no disponible') : problema(401, 'No autenticado'));
    });

    const dialogo = await abrirBloqueo(pagina, 'Reintento con la sesión vencida');
    await boton(dialogo, 'Bloquear').click();
    await dialogo.getByRole('alert').filter({ hasText: 'Servicio no disponible' }).waitFor();
    await boton(dialogo, 'Reintentar').click();
    await dialogo.getByRole('alert').filter({ hasText: 'No autenticado' }).waitFor();

    expect(intentos).toBe(2);
    expect(await boton(dialogo, 'Reintentar').isDisabled()).toBe(true);
    await expect.poll(() => pagina.evaluate(() => document.activeElement?.textContent?.trim())).toBe('Cancelar');
    await pagina.keyboard.press('Enter');
    await dialogo.waitFor({ state: 'hidden' });
    expect(await tituloDelAlta(pagina).evaluate((titulo) => titulo === document.activeElement)).toBe(true);
  } finally { await contexto.close(); }
});
