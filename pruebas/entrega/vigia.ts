import type { Page } from 'playwright-core';
import { expect } from 'vitest';

// Lo que no puede pasar en el recorrido de entrega (spec 120, RNF-07.120.1): errores de JavaScript, violaciones de la CSP y pedidos
// a herramientas de evaluación. Son herramientas el control del M6 simulado (`/control/` y `/panel/m6/`) y la demostración
// (`/panel/demo/`); `/panel/config` y `/api/v1/` son de la app y no cuentan.
export type Vigia = { errores: string[]; evaluacion: string[] };

const ES_EVALUACION = (camino: string) => camino.includes('/control/') || camino.startsWith('/panel/m6/') || camino.startsWith('/panel/demo/');

// Se llama antes de la primera navegación de `pagina`: la escucha de CSP va en un script de inicio.
export async function vigilar(pagina: Page): Promise<Vigia> {
  const vigia: Vigia = { errores: [], evaluacion: [] };
  pagina.on('pageerror', (error) => vigia.errores.push(`JavaScript: ${error.message}`));
  await pagina.exposeFunction('avisarCspDeEntrega', (directiva: string) => { vigia.errores.push(`CSP: ${directiva}`); });
  await pagina.addInitScript(() => window.addEventListener('securitypolicyviolation', (evento) => {
    void (window as unknown as { avisarCspDeEntrega: (directiva: string) => Promise<void> }).avisarCspDeEntrega(evento.violatedDirective);
  }));
  pagina.on('request', (pedido) => {
    const camino = new URL(pedido.url()).pathname;
    if (ES_EVALUACION(camino)) vigia.evaluacion.push(`${pedido.method()} ${camino}`);
  });
  return vigia;
}

const JWT = /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/;

// La pantalla no muestra secretos (RNF-19.120.1): ni un JWT ni el valor de la cookie `m2_sesion` en el texto, los atributos o los
// campos, y la URL no lleva el código de autorización. `donde` nombra la pantalla en el mensaje de error.
export async function sinSecretos(pagina: Page, origen: string, donde: string): Promise<void> {
  expect(pagina.url(), `${donde}: la URL lleva el código de autorización`).not.toMatch(/[?&#]code=/);
  const cookie = (await pagina.context().cookies(origen)).find((c) => c.name === 'm2_sesion')?.value;
  const visible = await pagina.evaluate(() => {
    const partes = [document.body.innerText];
    for (const elemento of document.querySelectorAll('*')) for (const atributo of elemento.attributes) partes.push(atributo.value);
    for (const campo of document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea')) partes.push(campo.value);
    return partes.join('\n');
  });
  expect(JWT.test(visible), `${donde}: la pantalla muestra un JWT`).toBe(false);
  if (cookie !== undefined) expect(visible.includes(cookie), `${donde}: la pantalla muestra la cookie de sesión`).toBe(false);
}
