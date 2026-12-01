import type { Browser, Page } from 'playwright-core';
import { afterAll, beforeAll, beforeEach, afterEach, expect, it } from 'vitest';
import { asentar } from '../../capturas/capturar.js';
import { abrirChrome } from '../ayudas/navegador.js';

// #183: `asentar` (las capturas de la spec 120) espera las animaciones finitas que corren, sin un tope que las corte en silencio.
// Una pausada no avanza sola y no se espera; una que corre más de la cuenta hace fallar la espera con su nombre y su elemento.
// Páginas armadas a mano en Chrome real: no hace falta el panel.

let chrome: Browser;
let pagina: Page;

beforeAll(async () => { chrome = await abrirChrome(); });
afterAll(async () => { await chrome?.close(); });
beforeEach(async () => { pagina = await chrome.newPage(); });
afterEach(async () => { await pagina.close(); });

const conAnimacion = (css: string) => pagina.setContent(`<style>@keyframes mover { to { transform: translateX(10px); } }
  ${css}</style><div id="caja" class="caja">caja</div>`);

it('espera una animación finita que corre hasta que termina', async () => {
  await conAnimacion('.caja { animation: mover 600ms linear 1 forwards; }');
  await asentar(pagina);
  expect(await pagina.evaluate(() => document.getAnimations().map((a) => a.playState))).toEqual(['finished']);
});

it('espera también la transición que arranca mientras termina otra', async () => {
  await pagina.setContent(`<style>.caja { transition: opacity 300ms linear; } .caja.b { transition: transform 300ms linear; }</style>
    <div id="caja" class="caja">caja</div>`);
  await pagina.evaluate(() => {
    const caja = document.getElementById('caja')!;
    caja.getBoundingClientRect();
    caja.style.opacity = '0.5';
    caja.addEventListener('transitionend', () => { caja.classList.add('b'); caja.getBoundingClientRect(); caja.style.transform = 'translateX(5px)'; }, { once: true });
  });
  await asentar(pagina);
  expect(await pagina.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length)).toBe(0);
  // El valor final exacto: a mitad de la transición sería otro.
  expect(await pagina.evaluate(() => getComputedStyle(document.getElementById('caja')!).transform)).toBe('matrix(1, 0, 0, 1, 5, 0)');
});

it('no espera una animación finita pausada, que no termina nunca sola', async () => {
  await conAnimacion('.caja { animation: mover 600ms linear 1 forwards; animation-play-state: paused; }');
  const inicio = Date.now();
  await asentar(pagina);
  expect(Date.now() - inicio).toBeLessThan(1500);
});

it('no espera un indicador que gira sin fin', async () => {
  await conAnimacion('.caja { animation: mover 600ms linear infinite; }');
  const inicio = Date.now();
  await asentar(pagina);
  expect(Date.now() - inicio).toBeLessThan(1500);
});

it('si una animación finita corre más del tope, falla con su nombre y su elemento', async () => {
  await conAnimacion('.caja { animation: mover 60s linear 1 forwards; }');
  await expect(asentar(pagina, 500)).rejects.toThrow(/mover.*DIV#caja\.caja|DIV#caja\.caja.*mover/);
});

// Revisión de #192: una animación que se pausa a mitad de la espera deja de correr y su `finished` no llega. La espera lo nota
// en la vuelta siguiente y no se queda hasta el tope.
it('si una animación se pausa a mitad de la espera, deja de esperarla enseguida', async () => {
  await conAnimacion('.caja { animation: mover 30s linear 1 forwards; }');
  await pagina.evaluate(() => { setTimeout(() => document.getAnimations()[0]?.pause(), 200); });
  const inicio = Date.now();
  await asentar(pagina);
  expect(Date.now() - inicio).toBeLessThan(1500);
});
