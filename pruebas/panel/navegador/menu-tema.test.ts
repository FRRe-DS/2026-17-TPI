import { randomUUID } from 'node:crypto';
import type { Browser, BrowserContext, Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { abrirChrome, abrirContexto, DIRECTORIO_CLIENTE, esperarPantalla, irA, juntarErrores, type Esquema } from '../ayudas/navegador.js';
import { levantarPanelConM2, type PanelConM2 } from '../ayudas/panel-con-m2.js';

// El menú del teléfono y el selector de tema (spec 119, T3; RNF-15.119.1, RNF-15.119.2), en Chrome contra el panel servido por su
// servidor, con M2 de verdad. Un cliente sin perfil alcanza: lo que se mira es el marco, no la pantalla.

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

async function abrir(ancho: number, esquema: Esquema = 'light', hash = '#/perfil'): Promise<{ pagina: Page; errores: string[] }> {
  contexto = await abrirContexto(chrome, { ancho, esquema, sesion: { rol: 'CLIENTE', sub: randomUUID() } });
  const pagina = await contexto.newPage();
  const errores = juntarErrores(pagina);
  await irA(pagina, panel.origen, hash);
  return { pagina, errores };
}

// El cliente de estas pruebas no tiene perfil: Mi perfil lo pide, M2 responde 404 y la pantalla muestra ese error. Ese 404 aparece
// en la consola del navegador y es lo esperado; cualquier otro error, no.
const inesperados = (errores: string[]) => errores.filter((error) => !error.includes('status of 404'));

const enfocado = (pagina: Page) =>
  pagina.evaluate(() => (document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent ?? '').trim());
const temaDeLaPagina = (pagina: Page) => pagina.evaluate(() => document.documentElement.dataset.tema);

// La barra lateral: en qué espacio está, su fondo y el valor del token que debería pintarlo, los dos ya resueltos por el navegador.
const barra = (pagina: Page) =>
  pagina.locator('aside').evaluate((aside) => {
    const sonda = document.createElement('div');
    sonda.style.background = 'var(--evaluacion)';
    document.body.append(sonda);
    const grafito = getComputedStyle(sonda).backgroundColor;
    sonda.remove();
    return { espacio: aside.dataset.espacio, fondo: getComputedStyle(aside).backgroundColor, grafito };
  });
// Un cambio de hash no reinicia `networkidle`, así que `esperarPantalla` puede dar por cargada la pantalla anterior: se espera el
// título nuevo (la misma trampa que anota la guía de la 119, T3).
const esperarTitulo = (pagina: Page, titulo: string) => pagina.getByRole('heading', { level: 1, name: titulo, exact: true }).waitFor();

describe('el menú del teléfono, a 360 px (RNF-15.119.1)', () => {
  it('«Menú» dice si está abierto, despliega las secciones y el selector de tema, y Escape lo cierra y devuelve el foco', async () => {
    const { pagina, errores } = await abrir(360);
    const menu = pagina.getByRole('button', { name: 'Menú' });

    expect(await menu.getAttribute('aria-expanded')).toBe('false');
    expect(await pagina.getByRole('link', { name: 'Mis viajes' }).isVisible()).toBe(false);

    await menu.focus();
    await pagina.keyboard.press('Enter');

    expect(await menu.getAttribute('aria-expanded')).toBe('true');
    for (const seccion of ['Inicio', 'Mi perfil', 'Direcciones', 'Preferencias', 'Mis viajes', 'Calificaciones', 'Estado de cuenta']) {
      expect(await pagina.getByRole('link', { name: seccion, exact: true }).isVisible(), seccion).toBe(true);
    }
    expect(await pagina.getByRole('group', { name: 'Tema' }).isVisible()).toBe(true);

    // Escape desde adentro del menú: se cierra y el foco vuelve a «Menú».
    await pagina.getByRole('link', { name: 'Direcciones', exact: true }).focus();
    await pagina.keyboard.press('Escape');

    expect(await menu.getAttribute('aria-expanded')).toBe('false');
    expect(await enfocado(pagina)).toBe('Menú');
    expect(inesperados(errores)).toEqual([]);
  });

  it('Escape apenas abierto, con el foco todavía en «Menú», también lo cierra', async () => {
    const { pagina } = await abrir(360);
    const menu = pagina.getByRole('button', { name: 'Menú' });

    await menu.focus();
    await pagina.keyboard.press('Enter');
    expect(await menu.getAttribute('aria-expanded')).toBe('true');
    await pagina.keyboard.press('Escape');

    expect(await menu.getAttribute('aria-expanded')).toBe('false');
    expect(await enfocado(pagina)).toBe('Menú');
  });

  it('elegir una sección cierra el menú y lleva a esa pantalla, con el foco en su título', async () => {
    const { pagina } = await abrir(360);
    const menu = pagina.getByRole('button', { name: 'Menú' });

    await menu.click();
    await pagina.getByRole('link', { name: 'Mis viajes' }).click();
    await pagina.waitForURL(/#\/historial$/);

    expect(await menu.getAttribute('aria-expanded')).toBe('false');
    await pagina.waitForFunction(() => document.activeElement?.tagName === 'H1');
    expect(await enfocado(pagina)).toBe('Historial de viajes');
  });

  it('elegir una sección con el teclado también deja el foco en el título de la pantalla nueva', async () => {
    const { pagina } = await abrir(360);

    await pagina.getByRole('button', { name: 'Menú' }).focus();
    await pagina.keyboard.press('Enter');
    await pagina.getByRole('link', { name: 'Direcciones', exact: true }).focus();
    await pagina.keyboard.press('Enter');
    await pagina.waitForURL(/#\/direcciones$/);
    await pagina.getByRole('heading', { level: 1, name: 'Direcciones frecuentes' }).waitFor();

    const activo = await pagina.evaluate(() => document.activeElement?.outerHTML.slice(0, 200));
    expect(await enfocado(pagina), activo).toBe('Direcciones frecuentes');
  });

  it('elegir la sección en la que ya está cierra el menú y devuelve el foco a «Menú»', async () => {
    const { pagina } = await abrir(360);
    const menu = pagina.getByRole('button', { name: 'Menú' });

    await menu.click();
    await pagina.getByRole('link', { name: 'Mi perfil', exact: true }).click();

    expect(await menu.getAttribute('aria-expanded')).toBe('false');
    expect(await enfocado(pagina)).toBe('Menú');
  });

  it('al pasar a 960 px o más se cierra y queda la barra lateral', async () => {
    const { pagina } = await abrir(360);
    const menu = pagina.getByRole('button', { name: 'Menú' });

    await menu.click();
    expect(await menu.getAttribute('aria-expanded')).toBe('true');
    await pagina.setViewportSize({ width: 1280, height: 800 });

    await pagina.waitForFunction(() => document.querySelector('[aria-controls][aria-expanded]')?.getAttribute('aria-expanded') === 'false');
    expect(await menu.isVisible()).toBe(false);
    expect(await pagina.getByRole('link', { name: 'Mis viajes' }).isVisible()).toBe(true);
  });
});

describe('el selector de tema (RNF-15.119.2)', () => {
  it('sin elección sigue al sistema y no guarda nada', async () => {
    const { pagina } = await abrir(1280, 'dark');

    expect(await temaDeLaPagina(pagina)).toBe('oscuro');
    expect(await pagina.getByRole('button', { name: 'Oscuro' }).getAttribute('aria-pressed')).toBe('true');
    expect(await pagina.getByRole('button', { name: 'Claro' }).getAttribute('aria-pressed')).toBe('false');
    expect(await pagina.evaluate(() => localStorage.getItem('panel.tema'))).toBeNull();
  });

  it('la elección se aplica al momento y se mantiene al recargar, aunque el sistema diga otra cosa', async () => {
    const { pagina, errores } = await abrir(1280, 'light');
    expect(await temaDeLaPagina(pagina)).toBe('claro');

    await pagina.getByRole('button', { name: 'Oscuro' }).click();

    expect(await temaDeLaPagina(pagina)).toBe('oscuro');
    expect(await pagina.getByRole('button', { name: 'Oscuro' }).getAttribute('aria-pressed')).toBe('true');
    expect(await pagina.evaluate(() => localStorage.getItem('panel.tema'))).toBe('oscuro');

    await pagina.reload();
    await pagina.getByRole('heading', { level: 1 }).waitFor();

    expect(await temaDeLaPagina(pagina)).toBe('oscuro');
    expect(await pagina.getByRole('button', { name: 'Oscuro' }).getAttribute('aria-pressed')).toBe('true');
    // El fondo de la página sale del bloque oscuro.
    expect(await pagina.evaluate(() => getComputedStyle(document.body).colorScheme)).toBe('dark');
    expect(inesperados(errores)).toEqual([]);
  });

  it('sin elección, si el sistema cambia de esquema durante la visita, el tema lo sigue sin recargar', async () => {
    const { pagina, errores } = await abrir(1280, 'light');
    expect(await temaDeLaPagina(pagina)).toBe('claro');

    await pagina.emulateMedia({ colorScheme: 'dark' });
    await pagina.waitForFunction(() => document.documentElement.dataset.tema === 'oscuro');
    expect(await pagina.getByRole('button', { name: 'Oscuro' }).getAttribute('aria-pressed')).toBe('true');

    await pagina.emulateMedia({ colorScheme: 'light' });
    await pagina.waitForFunction(() => document.documentElement.dataset.tema === 'claro');
    expect(inesperados(errores)).toEqual([]);
  });

  it('con «Oscuro» elegido, si el sistema pasa a claro durante la visita, se mantiene la elección (spec, Casos límite)', async () => {
    const { pagina } = await abrir(1280, 'dark');
    await pagina.getByRole('button', { name: 'Oscuro' }).click();

    await pagina.emulateMedia({ colorScheme: 'light' });
    // Dos cuadros para que el cambio de esquema, si se aplicara, ya se hubiera aplicado.
    await pagina.evaluate(() => new Promise((listo) => requestAnimationFrame(() => requestAnimationFrame(listo))));

    expect(await temaDeLaPagina(pagina)).toBe('oscuro');
    expect(await pagina.getByRole('button', { name: 'Oscuro' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('con el almacenamiento bloqueado, sigue al sistema, la elección se aplica en la visita, la siguiente vuelve al sistema y nada falla', async () => {
    contexto = await abrirContexto(chrome, { ancho: 1280, esquema: 'dark', sesion: { rol: 'CLIENTE', sub: randomUUID() } });
    // Como una ventana con los datos del sitio bloqueados: leer `localStorage` tira `SecurityError`.
    await contexto.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw new DOMException('Bloqueado', 'SecurityError'); } });
    });
    const pagina = await contexto.newPage();
    const errores = juntarErrores(pagina);
    await irA(pagina, panel.origen, '#/perfil');

    expect(await temaDeLaPagina(pagina)).toBe('oscuro');
    await pagina.getByRole('button', { name: 'Claro' }).click();
    expect(await temaDeLaPagina(pagina)).toBe('claro');
    expect(await pagina.getByRole('button', { name: 'Claro' }).getAttribute('aria-pressed')).toBe('true');

    // La elección no se pudo guardar: la siguiente visita vuelve a seguir al sistema, que sigue en oscuro.
    await pagina.reload();
    await esperarPantalla(pagina);
    expect(await temaDeLaPagina(pagina)).toBe('oscuro');
    expect(inesperados(errores)).toEqual([]);
  });

  it('en el teléfono el selector está dentro del menú', async () => {
    const { pagina } = await abrir(360, 'light');

    await pagina.getByRole('button', { name: 'Menú' }).click();
    await pagina.getByRole('button', { name: 'Oscuro' }).click();

    expect(await temaDeLaPagina(pagina)).toBe('oscuro');
  });
});

describe('el espacio de evaluación (spec 155, T2; RNF-15.155.2, RNF-15.155.3)', () => {
  it('«Evaluación» lleva a Detalle técnico con la barra grafito, y «Volver a la app», a Inicio con la bordó', async () => {
    const { pagina, errores } = await abrir(1280);

    expect((await barra(pagina)).espacio).toBe('app');
    await pagina.getByRole('link', { name: 'Evaluación', exact: true }).click();
    await esperarTitulo(pagina, 'Detalle técnico');
    await esperarPantalla(pagina);

    const enEvaluacion = await barra(pagina);
    expect(enEvaluacion.espacio).toBe('evaluacion');
    expect(enEvaluacion.fondo).toBe(enEvaluacion.grafito);
    expect(await pagina.getByText('Evaluación', { exact: true }).isVisible()).toBe(true);

    await pagina.getByRole('link', { name: 'Volver a la app', exact: true }).click();
    await esperarTitulo(pagina, 'Inicio');
    await esperarPantalla(pagina);

    const enLaApp = await barra(pagina);
    expect(enLaApp.espacio).toBe('app');
    expect(enLaApp.fondo).not.toBe(enLaApp.grafito);
    expect(inesperados(errores)).toEqual([]);
  });

  it('a 360 px, «Menú» despliega las herramientas, «Volver a la app» y el selector de tema, y Escape lo cierra y devuelve el foco', async () => {
    const { pagina, errores } = await abrir(360, 'light', '#/m6-simulado');
    const menu = pagina.getByRole('button', { name: 'Menú' });

    expect(await menu.getAttribute('aria-expanded')).toBe('false');
    await menu.focus();
    await pagina.keyboard.press('Enter');

    expect(await menu.getAttribute('aria-expanded')).toBe('true');
    for (const enlace of ['Detalle técnico', 'M6 simulado', 'Demostración', 'Volver a la app']) {
      expect(await pagina.getByRole('link', { name: enlace, exact: true }).isVisible(), enlace).toBe(true);
    }
    expect(await pagina.getByRole('link', { name: 'Mi perfil', exact: true }).count()).toBe(0);
    expect(await pagina.getByRole('group', { name: 'Tema' }).isVisible()).toBe(true);

    await pagina.getByRole('link', { name: 'Demostración', exact: true }).focus();
    await pagina.keyboard.press('Escape');

    expect(await menu.getAttribute('aria-expanded')).toBe('false');
    expect(await enfocado(pagina)).toBe('Menú');
    expect(inesperados(errores)).toEqual([]);
  });

  it('a 360 px, elegir una herramienta cierra el menú y deja el foco en el título de la pantalla nueva', async () => {
    const { pagina } = await abrir(360, 'light', '#/detalle-tecnico');

    await pagina.getByRole('button', { name: 'Menú' }).click();
    await pagina.getByRole('link', { name: 'Demostración', exact: true }).click();
    await esperarTitulo(pagina, 'Demostración');

    expect(await pagina.getByRole('button', { name: 'Menú' }).getAttribute('aria-expanded')).toBe('false');
    expect(await enfocado(pagina)).toBe('Demostración');
  });

  it('el selector de tema funciona dentro del espacio de evaluación, y la barra sigue en grafito en el oscuro', async () => {
    const { pagina } = await abrir(1280, 'light', '#/demostracion');

    await pagina.getByRole('button', { name: 'Oscuro' }).click();

    expect(await temaDeLaPagina(pagina)).toBe('oscuro');
    const oscura = await barra(pagina);
    expect(oscura.espacio).toBe('evaluacion');
    expect(oscura.fondo).toBe(oscura.grafito);
  });
});
