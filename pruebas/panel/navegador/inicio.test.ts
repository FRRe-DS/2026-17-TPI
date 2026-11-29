import { randomUUID } from 'node:crypto';
import type { Browser, BrowserContext, Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ETIQUETA_VIAJES } from '../../../panel/cliente/src/fuentes/viajes-simulados.js';
import {
  abrirChrome,
  abrirContexto,
  clienteConEjemplo,
  demorarPedidos,
  desbordeHorizontal,
  DIRECTORIO_CLIENTE,
  irA,
  juntarErrores,
  verPedidosAM2,
  type ClienteDeEjemplo,
  type PedidoVisto,
} from '../ayudas/navegador.js';
import { levantarPanelConM2, REINTENTAR_DESPUES_S, type PanelConM2 } from '../ayudas/panel-con-m2.js';

// La pantalla Inicio (spec 119, T5) en Chrome contra el panel y M2 de verdad, en el modo de desarrollo: lo que la prueba de
// integración no puede ver porque dibuja sin ejecutar React. El saludo en el título, el nombre que pasa al encabezado, los pedidos
// que salen (y los que no, sin perfil), la cuenta del `Retry-After` que llega a cero y «Reintentar» de cada sección.

let panel: PanelConM2;
let chrome: Browser;
let cliente: ClienteDeEjemplo;
beforeAll(async () => {
  [panel, chrome] = await Promise.all([levantarPanelConM2({ directorioCliente: DIRECTORIO_CLIENTE }), abrirChrome()]);
  cliente = await clienteConEjemplo(panel);
}, 60_000);
afterAll(async () => {
  await chrome?.close();
  await panel?.cerrar();
});

let contexto: BrowserContext | undefined;
afterEach(async () => {
  await contexto?.close();
  contexto = undefined;
  await panel.ponerModo('normal');
});

type Abierta = { pagina: Page; errores: string[]; pedidos: PedidoVisto[] };
async function abrir(sub: string, { ancho = 1280, antes }: { ancho?: number; antes?: (pagina: Page) => Promise<void> } = {}): Promise<Abierta> {
  contexto = await abrirContexto(chrome, { ancho, esquema: 'light', sesion: { rol: 'CLIENTE', sub } });
  const pagina = await contexto.newPage();
  const errores = juntarErrores(pagina);
  const pedidos = verPedidosAM2(pagina);
  await antes?.(pagina);
  await irA(pagina, panel.origen, '#/inicio');
  return { pagina, errores, pedidos };
}

// Los errores que una prueba provoca a propósito (el 404 de un perfil que no existe, el 503 de M6 caído, un pedido cortado) se
// escriben en la consola del navegador; cualquier otro, no.
const salvo = (errores: string[], ...esperados: string[]) => errores.filter((error) => !esperados.some((esperado) => error.includes(esperado)));

const titulo = (pagina: Page) => pagina.locator('main h1');
const franja = (pagina: Page) => pagina.getByRole('region', { name: 'Estado de cuenta' });
const viajes = (pagina: Page) => pagina.getByRole('region', { name: 'Últimos viajes' });
const cuenta = (pagina: Page) => pagina.getByRole('region', { name: 'Tu cuenta' });

describe('Inicio de un cliente con perfil (RF-2.1.83.4)', () => {
  it('el saludo es el título; la franja, los viajes, «Tu cuenta» y la etiqueta de los simulados; el encabezado toma el nombre', async () => {
    const { pagina, errores, pedidos } = await abrir(cliente.clienteId);

    expect(await titulo(pagina).textContent()).toBe('Hola, Ana');
    expect(await pagina.locator('h1 + p').textContent()).toBe('Gestioná tu cuenta y tus viajes.');
    expect(await franja(pagina).getByText('Cuenta activa', { exact: true }).isVisible()).toBe(true);
    expect(await franja(pagina).getByText('Sin bloqueos vigentes', { exact: true }).isVisible()).toBe(true);
    expect(await franja(pagina).getByRole('link', { name: 'Ver estado de cuenta' }).getAttribute('href')).toBe('#/estado-cuenta');
    expect(await viajes(pagina).getByRole('listitem').count()).toBe(2);
    expect(await viajes(pagina).getByRole('link', { name: /^Calificar/ }).getAttribute('href')).toBe(`#/calificar/${cliente.viajes.completado}`);
    const accesos = cuenta(pagina).getByRole('link');
    expect(await accesos.evaluateAll((enlaces) => enlaces.map((enlace) => enlace.getAttribute('href')))).toEqual(['#/perfil', '#/direcciones', '#/preferencias']);
    expect(await cuenta(pagina).getByText('Ana Gómez', { exact: true }).isVisible()).toBe(true);
    expect(await pagina.getByText(`Viajes de prueba · ${ETIQUETA_VIAJES}`).isVisible()).toBe(true);
    await pagina.locator('header').getByText('Ana Gómez', { exact: true }).waitFor();
    // Tres pedidos: el perfil primero y, con él, el estado de cuenta y la primera página de viajes con tamaño 5.
    expect(pedidos.map(({ metodo, camino }) => `${metodo} ${camino}`).sort()).toEqual(
      [`/api/v1/clientes/${cliente.clienteId}`, `/api/v1/clientes/${cliente.clienteId}/estado-cuenta`, `/api/v1/clientes/${cliente.clienteId}/viajes`].map((c) => `GET ${c}`),
    );
    expect(errores).toEqual([]);
  });

  it('el título «Inicio» está desde el primer momento y, con el perfil, saluda sin perder el foco que le da el marco', async () => {
    const { pagina } = await abrir(cliente.clienteId);
    await irA(pagina, panel.origen, '#/perfil');
    const soltar = await demorarPedidos(pagina, 800);

    await pagina.evaluate(() => (window.location.hash = '#/inicio'));

    await pagina.waitForFunction(() => document.querySelector('main h1')?.textContent === 'Inicio');
    expect(await pagina.locator('[aria-busy="true"]').count()).toBeGreaterThan(0);
    await pagina.waitForFunction(() => document.querySelector('main h1')?.textContent === 'Hola, Ana');
    expect(await pagina.evaluate(() => document.activeElement === document.querySelector('main h1'))).toBe(true);
    await soltar();
  });

  it.each([360, 1280])('a %i px no se desborda, también con un nombre de 100 caracteres, que el título recorta y se lee entero', async (ancho) => {
    const largo = 'Maximiliana'.repeat(10).slice(0, 100);
    const conNombreLargo = await clienteConEjemplo(panel, { nombre: largo });

    const { pagina, errores } = await abrir(conNombreLargo.clienteId, { ancho });

    expect(await titulo(pagina).textContent()).toBe(`Hola, ${largo}`);
    expect(await titulo(pagina).locator('span').evaluate((saludo) => saludo.scrollWidth > saludo.clientWidth)).toBe(true);
    // El encabezado también lo recorta si no entra, con el nombre completo en el DOM y en `title` (spec, Casos límite; RNF-15.119.7).
    const enEncabezado = pagina.locator('header').locator(`[title^="${largo}"]`);
    await enEncabezado.waitFor();
    expect(await enEncabezado.textContent()).toMatch(new RegExp(`^${largo} `));
    const medida = await enEncabezado.evaluate((nombre) => ({
      recortado: nombre.scrollWidth > nombre.clientWidth,
      dentro: nombre.getBoundingClientRect().right <= document.documentElement.clientWidth,
    }));
    // A 360 px no entra y se recorta; a 1280 entra entero (unos 790 px). En los dos casos queda dentro de la ventana.
    expect(medida).toEqual({ recortado: ancho === 360, dentro: true });
    expect(await desbordeHorizontal(pagina)).toBe(0);
    expect(errores).toEqual([]);
  });
});

describe('una identidad simulada sin perfil (RF-2.1.119.3)', () => {
  it('solo el aviso y el 404 de M2: no pide el estado de cuenta ni los viajes', async () => {
    const sub = randomUUID();

    const { pagina, errores, pedidos } = await abrir(sub);

    expect(await titulo(pagina).textContent()).toBe('Inicio');
    expect(await pagina.getByText('Esta identidad todavía no tiene perfil en M2.', { exact: false }).isVisible()).toBe(true);
    expect(await pagina.getByText('No encontrado', { exact: true }).isVisible()).toBe(true);
    for (const seccion of ['Estado de cuenta', 'Últimos viajes', 'Tu cuenta']) expect(await pagina.getByRole('region', { name: seccion }).count(), seccion).toBe(0);
    expect(pedidos.map(({ metodo, camino }) => `${metodo} ${camino}`)).toEqual([`GET /api/v1/clientes/${sub}`]);
    expect(salvo(errores, 'status of 404')).toEqual([]);
  });
});

describe('cada sección carga por su cuenta (RF-2.1.83.4, RF-2.4.83.2)', () => {
  it('con M6 caído solo los viajes avisan; al vencer el Retry-After, «Reintentar» los trae', async () => {
    await panel.ponerModo('caido');

    const { pagina, errores } = await abrir(cliente.clienteId);

    expect(await viajes(pagina).getByText('La lista de viajes depende del módulo de viajes (M6)', { exact: false }).isVisible()).toBe(true);
    expect(await viajes(pagina).getByRole('timer').textContent()).toMatch(/^Podés reintentar en \d+ s\.$/);
    expect(await franja(pagina).getByText('Cuenta activa', { exact: true }).isVisible()).toBe(true);
    expect(await cuenta(pagina).getByRole('link').count()).toBe(3);

    await viajes(pagina).getByText('Ya podés reintentar.').waitFor({ timeout: (REINTENTAR_DESPUES_S + 5) * 1000 });
    await panel.ponerModo('normal');
    await viajes(pagina).getByRole('button', { name: 'Reintentar' }).click();

    await viajes(pagina).getByRole('listitem').nth(1).waitFor();
    expect(await viajes(pagina).getByRole('listitem').count()).toBe(2);
    expect(salvo(errores, 'status of 503')).toEqual([]);
  });

  it('si el estado de cuenta no llega, solo la franja muestra el error con «Reintentar», que después lo trae', async () => {
    const estadoDeCuenta = (url: URL) => url.pathname.endsWith('/estado-cuenta');

    const { pagina, errores } = await abrir(cliente.clienteId, { antes: (p) => p.route(estadoDeCuenta, (ruta) => ruta.abort()) });

    expect(await franja(pagina).getByRole('alert').isVisible()).toBe(true);
    expect(await franja(pagina).getByRole('link', { name: 'Ver estado de cuenta' }).isVisible()).toBe(true);
    expect(await franja(pagina).getByText('Cuenta activa', { exact: true }).count()).toBe(0);
    expect(await viajes(pagina).getByRole('listitem').count()).toBe(2);
    expect(await cuenta(pagina).getByRole('link').count()).toBe(3);

    await pagina.unroute(estadoDeCuenta);
    await franja(pagina).getByRole('button', { name: 'Reintentar' }).click();

    await franja(pagina).getByText('Cuenta activa', { exact: true }).waitFor();
    expect(salvo(errores, 'net::ERR_FAILED')).toEqual([]);
  });
});
