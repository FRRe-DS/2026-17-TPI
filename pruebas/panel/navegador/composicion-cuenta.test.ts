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

// Las pantallas de la cuenta del cliente con la composición de la maqueta de #119 (spec 119, T8 y T9; RNF-15.119.5), en Chrome contra
// el panel y M2 de verdad, en el modo de desarrollo: la bajada debajo del título, el estado de la cuenta con palabras, las hojas con
// su título y las filas con su ícono. El primer perfil solo existe en el modo real y lo recorren las pruebas de `front-keycloak`.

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

  it('Mis viajes: la bajada, la hoja «Viajes» con un ícono por viaje y «Calificar» en el completado', async () => {
    const { pagina, errores } = await abrir('#/historial');

    expect(await bajada(pagina)).toBe('Tus viajes, con su estado y si ya los calificaste.');
    expect(await pagina.getByRole('heading', { level: 2, name: 'Viajes' }).isVisible()).toBe(true);
    const viajes = pagina.getByRole('region', { name: 'Viajes' });
    expect(await viajes.getByRole('listitem').count()).toBe(2);
    expect(await viajes.locator('li svg[aria-hidden="true"]').count()).toBe(2);
    expect(await viajes.getByRole('link', { name: /^Calificar/ }).getAttribute('href')).toBe(`#/calificar/${cliente.viajes.completado}`);
    expect(errores).toEqual([]);
  });

  it('Calificar: la bajada; al enviar, la hoja «Calificación enviada» con su título; Mis viajes pasa a «Calificado», que lleva a Calificaciones con el puntaje en la lista y en el detalle', async () => {
    const otro = await clienteConEjemplo(panel);
    contexto = await abrirContexto(chrome, { ancho: 1280, esquema: 'light', sesion: { rol: 'CLIENTE', sub: otro.clienteId } });
    const pagina = await contexto.newPage();
    const errores = juntarErrores(pagina);
    await irA(pagina, panel.origen, `#/calificar/${otro.viajes.completado}`);

    expect(await bajada(pagina)).toBe('Elegí un puntaje del 1 al 5 y, si querés, dejá un comentario.');
    await pagina.getByRole('radio', { name: '4' }).check();
    await pagina.getByRole('button', { name: 'Enviar calificación', exact: true }).click();
    await pagina.getByRole('heading', { level: 2, name: 'Calificación enviada' }).waitFor();

    await pagina.getByRole('link', { name: 'Mis viajes' }).click();
    await pagina.getByRole('heading', { level: 1, name: 'Historial de viajes' }).waitFor();
    const calificado = pagina.getByRole('region', { name: 'Viajes' }).getByRole('link', { name: /^Calificado/ });
    await calificado.waitFor();
    expect(await pagina.getByRole('region', { name: 'Viajes' }).getByText(/4 de 5/).count()).toBe(0);
    await calificado.click();

    await pagina.getByRole('heading', { level: 1, name: 'Mis calificaciones' }).waitFor();
    expect(await bajada(pagina)).toBe('Lo que dijiste de cada viaje que calificaste.');
    const lista = pagina.getByRole('region', { name: 'Calificaciones' });
    // El título de la pantalla aparece antes que la lista: `isVisible` no espera, así que se mira la hoja cuando ya cargó.
    await lista.getByText('4 de 5', { exact: true }).waitFor();
    expect(await pagina.getByRole('heading', { level: 2, name: 'Calificaciones' }).isVisible()).toBe(true);
    await lista.getByRole('link', { name: /^Ver detalle/ }).click();
    const detalle = pagina.getByRole('region', { name: 'Detalle de la calificación' });
    await detalle.waitFor();
    expect(await pagina.getByRole('heading', { level: 2, name: 'Detalle de la calificación' }).isVisible()).toBe(true);
    expect(await detalle.getByText('4 de 5', { exact: true }).isVisible()).toBe(true);
    expect(errores).toEqual([]);
  });

  it('Estado de cuenta: la bajada y ni saldos ni pagos, que M2 no lleva', async () => {
    const { pagina, errores } = await abrir('#/estado-cuenta');

    expect(await bajada(pagina)).toBe('Si tu cuenta está activa y qué bloqueos tiene.');
    const texto = (await pagina.locator('main').textContent()) ?? '';
    expect(texto).not.toMatch(/saldo|pago|\$/i);
    expect(errores).toEqual([]);
  });

  it.each([360, 1280])('a %i px ninguna se desborda hacia el costado', async (ancho) => {
    const pantallas = ['#/perfil', '#/direcciones', '#/preferencias', '#/historial', `#/calificar/${cliente.viajes.completado}`, '#/calificaciones', '#/estado-cuenta'];
    for (const hash of pantallas) {
      const { pagina } = await abrir(hash, ancho);
      expect(await desbordeHorizontal(pagina), hash).toBe(0);
      await contexto?.close();
      contexto = undefined;
    }
  });
});
