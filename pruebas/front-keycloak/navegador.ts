import type { Page } from 'playwright-core';
import { expect } from 'vitest';
import { ORIGEN } from './entorno.js';
import { USUARIOS_DE_EJEMPLO, USUARIO_DOBLE } from '../ayudas/realm.js';
export async function ingresar(pagina: Page, nombre: string) {
  const usuario = [USUARIO_DOBLE, ...USUARIOS_DE_EJEMPLO].find(u => u.usuario === nombre)!;
  pagina.setDefaultTimeout(15_000);
  await pagina.goto(ORIGEN);
  await pagina.getByRole('button', { name: 'Iniciar sesión con Keycloak' }).waitFor();
  const [respuesta] = await Promise.all([pagina.waitForResponse(r => r.url() === `${ORIGEN}/auth/iniciar`),
    pagina.getByRole('button', { name: 'Iniciar sesión con Keycloak' }).click()]);
  expect(respuesta.status()).toBe(303); expect(respuesta.request().method()).toBe('POST');
  await pagina.locator('#username').fill(usuario.usuario);
  await pagina.locator('#password').fill(usuario.contrasena);
  await pagina.locator('#kc-login').click();
  await pagina.waitForURL(url => url.origin === ORIGEN && !url.pathname.startsWith('/auth/'));
  expect(new URL(pagina.url()).searchParams.has('code')).toBe(false);
  await pagina.getByRole('button', { name: 'Cerrar sesión', exact: true }).waitFor();
  const sesion = await pagina.evaluate(async () => (await fetch('/auth/sesion')).json());
  expect(sesion.sub).toBe(usuario.id); expect(JSON.stringify(sesion)).not.toMatch(/token|refresh/i);
  expect(await pagina.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);
  const cookie = (await pagina.context().cookies(ORIGEN)).find(c => c.name === 'm2_sesion');
  expect(cookie?.httpOnly).toBe(true); expect(cookie?.value).toHaveLength(43);
  return sesion as { sub: string; roles: string[]; scopes: string[] };
}
// Completa el primer perfil si hace falta y comprueba que el cliente queda en Inicio, que lo saluda con su nombre (spec 119,
// RF-2.1.119.2). Mientras Inicio carga, su título dice «Inicio».
export async function completar(pagina: Page) {
  await pagina.locator('h1').filter({ hasText: /^(Completar perfil|Inicio|Hola, .+)$/ }).waitFor();
  if (await pagina.getByRole('heading', { name: 'Completar perfil', exact: true }).isVisible()) {
    await pagina.getByLabel(/Nombre/, { exact: false }).first().fill('Cliente');
    await pagina.getByLabel(/Apellido/).fill('Prueba');
    await pagina.getByLabel(/Teléfono/).fill('+5493624111111');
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
