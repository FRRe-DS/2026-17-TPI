import { randomUUID } from 'node:crypto';
import type { Browser, BrowserContext, Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { abrirChrome, abrirContexto, clienteConEjemplo, DIRECTORIO_CLIENTE, irA, juntarErrores } from '../ayudas/navegador.js';
import { levantarPanelConM2, type PanelConM2 } from '../ayudas/panel-con-m2.js';

// El aviso de cambios sin guardar (spec 119, T7; RNF-15.119.4, RF-2.1.83.5), en Chrome contra el panel servido por su servidor y
// M2 de verdad, en el modo de desarrollo. Va acá y no en `pruebas/panel/integracion/`, como dice el plan, porque las de
// integración dibujan sin DOM (`renderToStaticMarkup`) y no pueden hacer clic ni ir «atrás». La lógica pura la prueba
// `pruebas/panel/unitarias/guardia.test.ts`; el cambio de espacio, que solo existe en el modo real, `front-keycloak`.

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

async function abrir(clienteId: string, hash: string, ancho = 1280): Promise<{ pagina: Page; errores: string[] }> {
  contexto = await abrirContexto(chrome, { ancho, esquema: 'light', sesion: { rol: 'CLIENTE', sub: clienteId } });
  const pagina = await contexto.newPage();
  const errores = juntarErrores(pagina);
  await irA(pagina, panel.origen, hash);
  return { pagina, errores };
}

const dialogo = (pagina: Page) => pagina.getByRole('dialog', { name: 'Hay cambios sin guardar' });
const menu = (pagina: Page, seccion: string) => pagina.getByRole('navigation', { name: 'Pantallas' }).getByRole('link', { name: seccion, exact: true });
const hash = (pagina: Page) => pagina.evaluate(() => window.location.hash);
const titulo = (pagina: Page, nombre: string | RegExp) => pagina.getByRole('heading', { level: 1, name: nombre }).waitFor();
const campo = (pagina: Page, nombre: string) => pagina.getByRole('textbox', { name: nombre, exact: true });

// Mi perfil con el nombre cambiado y sin guardar.
async function perfilEditado(clienteId: string) {
  const abierta = await abrir(clienteId, '#/perfil');
  const nombre = campo(abierta.pagina, 'Nombre');
  await nombre.fill('Nombre sin guardar');
  return { ...abierta, nombre };
}

describe('aviso de cambios sin guardar (RNF-15.119.4)', () => {
  it('sin cambios, el menú cambia de pantalla sin preguntar', async () => {
    const { clienteId } = await clienteConEjemplo(panel);
    const { pagina, errores } = await abrir(clienteId, '#/perfil');

    await menu(pagina, 'Direcciones').click();

    await titulo(pagina, 'Direcciones frecuentes');
    expect(await dialogo(pagina).isVisible()).toBe(false);
    expect(errores).toEqual([]);
  });

  it('con el perfil editado, un clic en el menú pregunta; cancelar conserva lo escrito y confirmar sigue', async () => {
    const { clienteId } = await clienteConEjemplo(panel);
    const { pagina, errores, nombre } = await perfilEditado(clienteId);

    await menu(pagina, 'Direcciones').click();
    await dialogo(pagina).waitFor();
    expect(await hash(pagina)).toBe('#/perfil');
    // El foco empieza en «Cancelar»: lo que no se deshace no es la opción por defecto.
    expect(await pagina.evaluate(() => document.activeElement?.textContent)).toBe('Cancelar');

    await dialogo(pagina).getByRole('button', { name: 'Cancelar' }).click();
    await dialogo(pagina).waitFor({ state: 'hidden' });
    expect(await hash(pagina)).toBe('#/perfil');
    expect(await nombre.inputValue()).toBe('Nombre sin guardar');

    await menu(pagina, 'Direcciones').click();
    await dialogo(pagina).getByRole('button', { name: 'Salir sin guardar' }).click();
    await titulo(pagina, 'Direcciones frecuentes');
    expect(await hash(pagina)).toBe('#/direcciones');
    expect(errores).toEqual([]);
  });

  it('en el menú del teléfono, el clic que frena la guardia no cierra el menú: al cancelar, el foco vuelve a la sección elegida', async () => {
    // Spec 119, RNF-15.119.1 y RNF-15.119.4: si el menú se cerrara sin navegar, al cancelar el foco volvería a un enlace oculto.
    const { clienteId } = await clienteConEjemplo(panel);
    const { pagina, errores } = await abrir(clienteId, '#/perfil', 360);
    const nombre = campo(pagina, 'Nombre');
    await nombre.fill('Nombre sin guardar');
    const botonMenu = pagina.getByRole('button', { name: 'Menú' });

    await botonMenu.click();
    await menu(pagina, 'Direcciones').click();
    await dialogo(pagina).waitFor();
    await dialogo(pagina).getByRole('button', { name: 'Cancelar' }).click();
    await dialogo(pagina).waitFor({ state: 'hidden' });

    expect(await botonMenu.getAttribute('aria-expanded')).toBe('true');
    expect(await menu(pagina, 'Direcciones').isVisible()).toBe(true);
    expect(await pagina.evaluate(() => document.activeElement?.textContent?.trim())).toBe('Direcciones');
    expect(await nombre.inputValue()).toBe('Nombre sin guardar');

    // Confirmar navega y el menú se cierra con el cambio de ruta, con el foco en el título nuevo.
    await menu(pagina, 'Direcciones').click();
    await dialogo(pagina).getByRole('button', { name: 'Salir sin guardar' }).click();
    await titulo(pagina, 'Direcciones frecuentes');
    expect(await botonMenu.getAttribute('aria-expanded')).toBe('false');
    await pagina.waitForFunction(() => document.activeElement?.tagName === 'H1');
    expect(errores).toEqual([]);
  });

  it('Escape cierra el aviso como «Cancelar»', async () => {
    const { clienteId } = await clienteConEjemplo(panel);
    const { pagina, nombre } = await perfilEditado(clienteId);

    await menu(pagina, 'Preferencias').click();
    await dialogo(pagina).waitFor();
    await pagina.keyboard.press('Escape');

    await dialogo(pagina).waitFor({ state: 'hidden' });
    expect(await hash(pagina)).toBe('#/perfil');
    expect(await nombre.inputValue()).toBe('Nombre sin guardar');
  });

  it('con el perfil editado, «atrás» pregunta y se queda en el perfil; confirmar vuelve a la pantalla anterior', async () => {
    const { clienteId } = await clienteConEjemplo(panel);
    const { pagina, errores } = await abrir(clienteId, '#/inicio');
    await menu(pagina, 'Mi perfil').click();
    await titulo(pagina, 'Mi perfil');
    const nombre = campo(pagina, 'Nombre');
    await nombre.fill('Nombre sin guardar');

    await pagina.evaluate(() => history.back());
    await dialogo(pagina).waitFor();
    expect(await hash(pagina)).toBe('#/perfil');
    await dialogo(pagina).getByRole('button', { name: 'Cancelar' }).click();
    expect(await nombre.inputValue()).toBe('Nombre sin guardar');
    expect(await pagina.getByRole('heading', { level: 1, name: 'Mi perfil' }).isVisible()).toBe(true);

    // Confirmar vuelve a la entrada a la que iba «atrás», sin agregar una: el historial queda como si no hubiera preguntado.
    const entradas = await pagina.evaluate(() => history.length);
    await pagina.evaluate(() => history.back());
    await dialogo(pagina).getByRole('button', { name: 'Salir sin guardar' }).click();
    await titulo(pagina, /^Hola, /);
    expect(await hash(pagina)).toBe('#/inicio');
    expect(await pagina.evaluate(() => history.length)).toBe(entradas);
    expect(await dialogo(pagina).isVisible()).toBe(false);

    // Y «adelante» vuelve al perfil, sin cambios que preguntar.
    await pagina.evaluate(() => history.forward());
    await titulo(pagina, 'Mi perfil');
    expect(await dialogo(pagina).isVisible()).toBe(false);
    expect(errores).toEqual([]);
  });

  it('con el perfil editado, «adelante» también pregunta; confirmar sigue a la pantalla siguiente', async () => {
    const { clienteId } = await clienteConEjemplo(panel);
    const { pagina, errores } = await abrir(clienteId, '#/perfil');
    await menu(pagina, 'Direcciones').click();
    await titulo(pagina, 'Direcciones frecuentes');
    await pagina.evaluate(() => history.back());
    await titulo(pagina, 'Mi perfil');
    const nombre = campo(pagina, 'Nombre');
    await nombre.fill('Nombre sin guardar');

    await pagina.evaluate(() => history.forward());
    await dialogo(pagina).waitFor();
    expect(await hash(pagina)).toBe('#/perfil');
    expect(await nombre.inputValue()).toBe('Nombre sin guardar');

    await dialogo(pagina).getByRole('button', { name: 'Salir sin guardar' }).click();
    await titulo(pagina, 'Direcciones frecuentes');
    expect(await hash(pagina)).toBe('#/direcciones');
    expect(await dialogo(pagina).isVisible()).toBe(false);
    expect(errores).toEqual([]);
  });

  it('con el perfil editado, «Cerrar sesión» pregunta; cancelar sigue con la sesión y confirmar la cierra', async () => {
    const { clienteId } = await clienteConEjemplo(panel);
    const { pagina, errores, nombre } = await perfilEditado(clienteId);
    const cerrar = pagina.locator('header').getByRole('button', { name: 'Cerrar sesión' });

    await cerrar.click();
    await dialogo(pagina).waitFor();
    await dialogo(pagina).getByRole('button', { name: 'Cancelar' }).click();
    expect(await nombre.inputValue()).toBe('Nombre sin guardar');
    expect(await cerrar.isVisible()).toBe(true);

    await cerrar.click();
    await dialogo(pagina).getByRole('button', { name: 'Salir sin guardar' }).click();
    await titulo(pagina, 'Ingresar');
    expect(await cerrar.count()).toBe(0);
    expect(errores).toEqual([]);
  });

  it('después de guardar bien, salir no pregunta', async () => {
    const { clienteId } = await clienteConEjemplo(panel);
    const { pagina, errores } = await perfilEditado(clienteId);

    await pagina.getByRole('button', { name: 'Guardar cambios' }).click();
    await pagina.getByText('Perfil guardado.').waitFor();
    await menu(pagina, 'Direcciones').click();

    await titulo(pagina, 'Direcciones frecuentes');
    expect(await dialogo(pagina).isVisible()).toBe(false);
    expect(errores).toEqual([]);
  });

  it('un formulario que se cierra deja de contar: «Cerrar el formulario» de una dirección nueva y el menú no pregunta', async () => {
    const { clienteId } = await clienteConEjemplo(panel);
    const { pagina } = await abrir(clienteId, '#/direcciones');
    await pagina.getByRole('button', { name: 'Agregar una dirección' }).click();
    await campo(pagina, 'Dirección').fill('Calle sin guardar 123');

    await pagina.getByRole('button', { name: 'Cerrar el formulario' }).click();
    await menu(pagina, 'Preferencias').click();

    await titulo(pagina, 'Preferencias');
    expect(await dialogo(pagina).isVisible()).toBe(false);
  });
});

// Los otros formularios de la cuenta (RNF-15.119.4): cada uno avisa al salir con algo escrito, y cancelar lo conserva. El primer
// perfil solo existe en el modo real: lo prueba `front-keycloak`.
describe('los demás formularios también avisan', () => {
  type Caso = { que: string; hash: (datos: { clienteId: string; viaje: string; direccion: string }) => string; escribir: (pagina: Page) => Promise<() => Promise<boolean>> };
  const CASOS: Caso[] = [
    {
      que: 'Preferencias',
      hash: () => '#/preferencias',
      // El cliente de ejemplo ya tiene «Auto» (`PREFERENCIAS_DE_EJEMPLO`): se marca «Moto», que no tiene.
      escribir: async (pagina) => {
        const moto = pagina.getByRole('checkbox', { name: 'Moto' });
        await moto.check();
        return () => moto.isChecked();
      },
    },
    {
      que: 'una dirección nueva',
      hash: () => '#/direcciones',
      escribir: async (pagina) => {
        await pagina.getByRole('button', { name: 'Agregar una dirección' }).click();
        const texto = campo(pagina, 'Dirección');
        await texto.fill('Calle sin guardar 123');
        return async () => (await texto.inputValue()) === 'Calle sin guardar 123';
      },
    },
    {
      que: 'la edición de una dirección',
      hash: ({ direccion }) => `#/direcciones/${direccion}`,
      escribir: async (pagina) => {
        const alias = campo(pagina, 'Alias (opcional)');
        await alias.fill('Otro alias');
        return async () => (await alias.inputValue()) === 'Otro alias';
      },
    },
    {
      que: 'Calificar',
      hash: ({ viaje }) => `#/calificar/${viaje}`,
      escribir: async (pagina) => {
        const cuatro = pagina.getByRole('radio', { name: '4' });
        await cuatro.check();
        return () => cuatro.isChecked();
      },
    },
  ];

  it.each(CASOS)('$que', async ({ hash: destino, escribir }) => {
    const { clienteId, viajes } = await clienteConEjemplo(panel);
    const direccion = await panel
      .api(() => ({ rol: 'CLIENTE', sub: clienteId }))
      .crearDireccion(clienteId, { tipo: 'FAVORITA', alias: 'Casa', texto: 'Calle 1' }, randomUUID());
    const { pagina, errores } = await abrir(clienteId, destino({ clienteId, viaje: viajes.completado, direccion: direccion.direccionId }));
    const conservado = await escribir(pagina);
    const antes = await hash(pagina);

    await menu(pagina, 'Estado de cuenta').click();
    await dialogo(pagina).waitFor();
    await dialogo(pagina).getByRole('button', { name: 'Cancelar' }).click();

    expect(await hash(pagina)).toBe(antes);
    expect(await conservado()).toBe(true);
    expect(errores).toEqual([]);
  });
});
