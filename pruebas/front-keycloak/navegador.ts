import type { Page } from 'playwright-core';
import { expect } from 'vitest';
import { ORIGEN } from './entorno.js';
import { USUARIOS_DE_EJEMPLO, USUARIO_DOBLE } from '../ayudas/realm.js';
import { ANCHOS, controlesChicos, desbordeHorizontal, violacionesAxe } from '../panel/ayudas/navegador.js';
// Inicia sesión por Keycloak con un usuario de ejemplo y comprueba que la sesión queda solo en la cookie `m2_sesion`. `origen` es
// el del panel del entorno (spec 120, T1); sin él, el de `front-keycloak`.
export async function ingresar(pagina: Page, nombre: string, origen = ORIGEN) {
  const usuario = [USUARIO_DOBLE, ...USUARIOS_DE_EJEMPLO].find(u => u.usuario === nombre)!;
  pagina.setDefaultTimeout(15_000);
  await pagina.goto(origen);
  await pagina.getByRole('button', { name: 'Iniciar sesión con Keycloak' }).waitFor();
  const [respuesta] = await Promise.all([pagina.waitForResponse(r => r.url() === `${origen}/auth/iniciar`),
    pagina.getByRole('button', { name: 'Iniciar sesión con Keycloak' }).click()]);
  expect(respuesta.status()).toBe(303); expect(respuesta.request().method()).toBe('POST');
  await pagina.locator('#username').fill(usuario.usuario);
  await pagina.locator('#password').fill(usuario.contrasena);
  await pagina.locator('#kc-login').click();
  await pagina.waitForURL(url => url.origin === origen && !url.pathname.startsWith('/auth/'));
  expect(new URL(pagina.url()).searchParams.has('code')).toBe(false);
  await pagina.getByRole('button', { name: 'Cerrar sesión', exact: true }).waitFor();
  const sesion = await pagina.evaluate(async () => (await fetch('/auth/sesion')).json());
  expect(sesion.sub).toBe(usuario.id); expect(JSON.stringify(sesion)).not.toMatch(/token|refresh/i);
  expect(await pagina.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);
  const cookie = (await pagina.context().cookies(origen)).find(c => c.name === 'm2_sesion');
  expect(cookie?.httpOnly).toBe(true); expect(cookie?.value).toHaveLength(43);
  return sesion as { sub: string; roles: string[]; scopes: string[] };
}
// Completa el primer perfil si hace falta y comprueba que el cliente queda en Inicio, que lo saluda con su nombre (spec 119,
// RF-2.1.119.2). Mientras Inicio carga, su título dice «Inicio».
// Con `medir`, además mide el primer perfil escrito en los cuatro anchos y los dos temas (spec 119, RNF-07.119.1, RF-2.1.119.1).
export async function completar(pagina: Page, { medir = false } = {}) {
  await pagina.locator('h1').filter({ hasText: /^(Completar perfil|Inicio|Hola, .+)$/ }).waitFor();
  const pideCompletar = await pagina.getByRole('heading', { name: 'Completar perfil', exact: true }).isVisible();
  // Con `medir`, el usuario tiene que llegar sin perfil: si ya lo tuviera, la medición del primer perfil se saltearía sin avisar.
  if (medir) expect(pideCompletar, 'con `medir`, el usuario tiene que llegar sin perfil').toBe(true);
  if (pideCompletar) {
    await pagina.getByLabel(/Nombre/, { exact: false }).first().fill('Cliente');
    await pagina.getByLabel(/Apellido/).fill('Prueba');
    await pagina.getByLabel(/Teléfono/).fill('+5493624111111');
    if (medir) await medirEnAnchosYTemas(pagina);
    // Con el primer perfil escrito y sin enviar, «Cerrar sesión» pregunta antes (spec 119, RNF-15.119.4); cancelar lo conserva.
    await pagina.getByRole('button', { name: 'Cerrar sesión', exact: true }).click();
    const aviso = pagina.getByRole('dialog', { name: 'Hay cambios sin guardar' });
    await aviso.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await aviso.waitFor({ state: 'hidden' });
    expect(await pagina.getByLabel(/Apellido/).inputValue()).toBe('Prueba');
    // La puerta dibuja el primer perfil en cualquier ruta: después de confirmar una salida por el menú, el formulario sigue con lo
    // escrito y la guardia tiene que seguir armada, así «Cerrar sesión» vuelve a preguntar (spec 119, T7).
    // Ida y vuelta por el menú: la vuelta a Inicio también pregunta.
    for (const [seccion, hash] of [['Direcciones', '#/direcciones'], ['Inicio', '#/inicio']] as const) {
      const botonMenu = pagina.getByRole('button', { name: 'Menú', exact: true });
      if (await botonMenu.isVisible()) await botonMenu.click();
      await pagina.getByRole('navigation', { name: 'Pantallas' }).getByRole('link', { name: seccion, exact: true }).click();
      await aviso.getByRole('button', { name: 'Salir sin guardar', exact: true }).click();
      await pagina.waitForFunction((esperado) => window.location.hash === esperado, hash);
      expect(await pagina.getByLabel(/Apellido/).inputValue()).toBe('Prueba');
    }
    await pagina.getByRole('button', { name: 'Cerrar sesión', exact: true }).click();
    await aviso.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await aviso.waitFor({ state: 'hidden' });
    expect(await pagina.getByLabel(/Apellido/).inputValue()).toBe('Prueba');
    await pagina.getByRole('button', { name: 'Completar perfil', exact: true }).click();
  }
  await pagina.getByRole('heading', { level: 1, name: /^Hola, / }).waitFor();
  expect(new URL(pagina.url()).hash).toBe('#/inicio');
}

// La pantalla que se ve, en cada ancho de RNF-07.119.1 y en claro y oscuro: sin desplazamiento horizontal, sin controles de menos de
// 44×44 y sin violaciones serias o críticas de axe. El tema se pone en `data-tema`, que es lo único que mira el CSS, para no dejar
// una elección guardada (el selector y su almacenamiento los prueba `pruebas/panel/navegador/menu-tema.test.ts`). Al terminar
// vuelven el ancho y el tema de antes.
export async function medirEnAnchosYTemas(pagina: Page) {
  const tamano = pagina.viewportSize() ?? { width: 1280, height: 720 };
  const temaAntes = await pagina.evaluate(() => document.documentElement.dataset.tema);
  for (const tema of ['claro', 'oscuro']) {
    await pagina.evaluate((elegido) => { document.documentElement.dataset.tema = elegido; }, tema);
    for (const ancho of ANCHOS) {
      await pagina.setViewportSize({ width: ancho, height: 800 });
      // Dos cuadros para que el navegador vuelva a dibujar, y que terminen las transiciones: al cambiar de tema, un botón que anima
      // `color` pero no el fondo pasa unos milisegundos con un contraste intermedio que axe mediría.
      await pagina.evaluate(async () => {
        await new Promise((listo) => requestAnimationFrame(() => requestAnimationFrame(listo)));
        await Promise.all(document.getAnimations().map((animacion) => animacion.finished));
      });
      expect(await desbordeHorizontal(pagina), `${tema}, ${ancho} px: desplazamiento horizontal`).toBe(0);
      expect(await controlesChicos(pagina), `${tema}, ${ancho} px: controles de menos de 44×44`).toEqual([]);
      const graves = (await violacionesAxe(pagina)).filter((v) => v.impacto === 'serious' || v.impacto === 'critical');
      expect(graves, `${tema}, ${ancho} px: axe-core`).toEqual([]);
    }
  }
  await pagina.evaluate((elegido) => { if (elegido !== undefined) document.documentElement.dataset.tema = elegido; }, temaAntes);
  await pagina.setViewportSize(tamano);
}
