import type { Browser, BrowserContext, Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  abrirChrome,
  abrirContexto,
  clienteConEjemplo,
  desbordeHorizontal,
  DIRECTORIO_CLIENTE,
  irA,
  juntarErrores,
  type ClienteDeEjemplo,
} from '../ayudas/navegador.js';
import { levantarPanelConM2, type PanelConM2 } from '../ayudas/panel-con-m2.js';

// Mi perfil, Direcciones y Preferencias con la composición de la maqueta de #119 (spec 119, T8; RNF-15.119.5), en Chrome contra el
// panel y M2 de verdad, en el modo de desarrollo: la bajada debajo del título, el estado de la cuenta con palabras y las hojas con
// su título. El primer perfil solo existe en el modo real y lo recorren las pruebas de `front-keycloak`.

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
});

async function abrir(hash: string, ancho = 1280): Promise<{ pagina: Page; errores: string[] }> {
  contexto = await abrirContexto(chrome, { ancho, esquema: 'light', sesion: { rol: 'CLIENTE', sub: cliente.clienteId } });
  const pagina = await contexto.newPage();
  const errores = juntarErrores(pagina);
  await irA(pagina, panel.origen, hash);
  return { pagina, errores };
}

// La frase que va pegada al título, como «Gestioná tu cuenta y tus viajes.» en la maqueta.
const bajada = (pagina: Page) => pagina.locator('h1 + p').textContent();

describe('composición de la cuenta del cliente (RNF-15.119.5)', () => {
  it('Mi perfil: la bajada, el estado de la cuenta con palabras y la hoja «Datos del perfil»', async () => {
    const { pagina, errores } = await abrir('#/perfil');

    expect(await bajada(pagina)).toBe('Tus datos de contacto y los de tu cuenta en M2.');
    const datos = pagina.getByRole('region', { name: 'Datos de M2' });
    expect(await datos.getByText('Cuenta activa', { exact: true }).isVisible()).toBe(true);
    expect(await datos.getByText('ACTIVO', { exact: true }).count()).toBe(0);
    expect(await pagina.getByRole('heading', { level: 2, name: 'Datos del perfil' }).isVisible()).toBe(true);
    expect(errores).toEqual([]);
  });

  it('Direcciones: la bajada y la hoja «Direcciones guardadas» con su título y un ícono por dirección', async () => {
    const { pagina, errores } = await abrir('#/direcciones');

    expect(await bajada(pagina)).toBe('Los lugares que usás seguido, para no escribirlos cada vez.');
    expect(await pagina.getByRole('heading', { level: 2, name: 'Direcciones guardadas' }).isVisible()).toBe(true);
    const guardadas = pagina.getByRole('region', { name: 'Direcciones guardadas' });
    expect(await guardadas.getByRole('listitem').count()).toBe(3);
    expect(await guardadas.locator('li svg[aria-hidden="true"]').count()).toBe(3);
    expect(errores).toEqual([]);
  });

  it('Preferencias: la bajada y la hoja «Cómo querés viajar»', async () => {
    const { pagina, errores } = await abrir('#/preferencias');

    expect(await bajada(pagina)).toBe('Cómo querés viajar y por dónde recibir los avisos.');
    expect(await pagina.getByRole('heading', { level: 2, name: 'Cómo querés viajar' }).isVisible()).toBe(true);
    expect(errores).toEqual([]);
  });

  it.each([360, 1280])('a %i px ninguna de las tres se desborda hacia el costado', async (ancho) => {
    for (const hash of ['#/perfil', '#/direcciones', '#/preferencias']) {
      const { pagina } = await abrir(hash, ancho);
      expect(await desbordeHorizontal(pagina), hash).toBe(0);
      await contexto?.close();
      contexto = undefined;
    }
  });
});
