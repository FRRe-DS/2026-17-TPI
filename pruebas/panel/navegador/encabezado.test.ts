import { randomUUID } from 'node:crypto';
import type { Browser, BrowserContext, Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { CLIENTE_DE_EJEMPLO, cuerpoDeAlta } from '../../../panel/cliente/src/logica/campos-cliente.js';
import { abrirChrome, abrirContexto, DIRECTORIO_CLIENTE, esperarPantalla, irA, juntarErrores } from '../ayudas/navegador.js';
import { levantarPanelConM2, type PanelConM2 } from '../ayudas/panel-con-m2.js';

// El encabezado con las iniciales y el nombre del perfil (spec 119, T4; RNF-15.119.7), en Chrome contra el panel servido por su
// servidor y M2 de verdad, en el modo de desarrollo. Las pruebas de integración del panel prueban la lógica contra M2 sin
// dibujar; lo que se ve se prueba acá.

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

// Un cliente con perfil (Ana Gómez, el de ejemplo).
async function clienteConPerfil(): Promise<string> {
  const clienteId = randomUUID();
  await panel.api(() => ({ rol: 'CLIENTE', sub: clienteId })).crearCliente(cuerpoDeAlta(CLIENTE_DE_EJEMPLO), randomUUID());
  return clienteId;
}

async function abrir(clienteId: string, hash: string): Promise<{ pagina: Page; errores: string[] }> {
  contexto = await abrirContexto(chrome, { ancho: 1280, esquema: 'light', sesion: { rol: 'CLIENTE', sub: clienteId } });
  const pagina = await contexto.newPage();
  const errores = juntarErrores(pagina);
  await irA(pagina, panel.origen, hash);
  return { pagina, errores };
}

const encabezado = (pagina: Page) => pagina.locator('header');

describe('el nombre del perfil en el encabezado (RNF-15.119.7)', () => {
  it('al abrir Mi perfil muestra las iniciales y el nombre, y en el modo de desarrollo también el rol y el identificador', async () => {
    const clienteId = await clienteConPerfil();
    const { pagina, errores } = await abrir(clienteId, '#/perfil');

    await encabezado(pagina).getByText('Ana Gómez', { exact: true }).waitFor();
    expect(await encabezado(pagina).getByText('AG', { exact: true }).isVisible()).toBe(true);
    expect(await encabezado(pagina).getByText('CLIENTE', { exact: true }).isVisible()).toBe(true);
    expect(await encabezado(pagina).getByText(clienteId, { exact: true }).isVisible()).toBe(true);
    expect(await encabezado(pagina).getByRole('button', { name: 'Cerrar sesión' }).isVisible()).toBe(true);
    expect(errores).toEqual([]);
  });

  it('antes de cargar el perfil muestra el identificador de la sesión, sin nombre', async () => {
    const clienteId = await clienteConPerfil();
    const { pagina } = await abrir(clienteId, '#/estado-cuenta');

    expect(await encabezado(pagina).getByText(clienteId, { exact: true }).isVisible()).toBe(true);
    expect(await encabezado(pagina).getByText('Ana Gómez').count()).toBe(0);
  });

  it('el nombre queda al cambiar de pantalla y se actualiza al guardar el perfil', async () => {
    const clienteId = await clienteConPerfil();
    const { pagina } = await abrir(clienteId, '#/perfil');
    await encabezado(pagina).getByText('Ana Gómez', { exact: true }).waitFor();

    // Por su nombre accesible: la etiqueta visible lleva además el número del casillero («01»), que el lector no lee.
    await pagina.getByRole('textbox', { name: 'Nombre', exact: true }).fill('Beatriz');
    await pagina.getByRole('button', { name: 'Guardar cambios', exact: true }).click();

    await encabezado(pagina).getByText('Beatriz Gómez', { exact: true }).waitFor();
    expect(await encabezado(pagina).getByText('BG', { exact: true }).isVisible()).toBe(true);

    await pagina.getByRole('link', { name: 'Estado de cuenta' }).click();
    await pagina.getByRole('heading', { level: 1, name: 'Estado de cuenta' }).waitFor();
    expect(await encabezado(pagina).getByText('Beatriz Gómez', { exact: true }).isVisible()).toBe(true);
  });

  it('al cerrar sesión se limpia: otra identidad no ve el nombre anterior', async () => {
    const clienteId = await clienteConPerfil();
    const { pagina } = await abrir(clienteId, '#/perfil');
    await encabezado(pagina).getByText('Ana Gómez', { exact: true }).waitFor();

    await encabezado(pagina).getByRole('button', { name: 'Cerrar sesión' }).click();
    await pagina.getByRole('heading', { level: 1, name: 'Ingresar' }).waitFor();
    await pagina.getByRole('button', { name: 'Entrar como OPERADOR' }).click();
    await pagina.waitForURL(/#\/operador$/);
    await esperarPantalla(pagina);

    expect(await encabezado(pagina).getByText('operador-1', { exact: true }).isVisible()).toBe(true);
    expect(await encabezado(pagina).getByText('Ana Gómez').count()).toBe(0);
    expect(await encabezado(pagina).getByText('AG', { exact: true }).count()).toBe(0);
  });
});
