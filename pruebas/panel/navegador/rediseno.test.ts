import type { Browser, BrowserContext, Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { CLAVE_DE_SESION } from '../../../panel/cliente/src/fuentes/sesion-simulada.js';
import { CLAVE_TEMA, type Tema } from '../../../panel/cliente/src/logica/tema.js';
import type { Rol } from '../../../panel/cliente/src/rutas.js';
import {
  abrirChrome,
  abrirContexto,
  ANCHOS,
  controlesChicos,
  desbordeHorizontal,
  DIRECTORIO_CLIENTE,
  esperarPantalla,
  irA,
  juntarErrores,
  prepararCliente,
  violacionesAxe,
  type DatosDeRecorrido,
} from '../ayudas/navegador.js';
import { levantarPanelConM2, type PanelConM2 } from '../ayudas/panel-con-m2.js';

// El rediseño de la spec 119 (T10; RNF-07.119.1, RNF-15.83.1, RNF-15.119.3, RNF-15.119.6, RNF-15.119.8, RNF-19.119.1), en Chrome
// contra el panel servido por su servidor, M2 de verdad y el M6 simulado, en el modo de desarrollo. A diferencia de `base.test.ts`,
// que sigue el esquema del sistema, acá el tema es el elegido con el selector (`panel.tema`), que es el que manda. Cada pantalla se
// abre una vez por tema y se mide en los cuatro anchos cambiando el tamaño de la ventana.

let panel: PanelConM2;
let chrome: Browser;
let datos: DatosDeRecorrido;
beforeAll(async () => {
  [panel, chrome] = await Promise.all([levantarPanelConM2({ directorioCliente: DIRECTORIO_CLIENTE }), abrirChrome()]);
  datos = await prepararCliente(panel);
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

type Pantalla = { nombre: string; rol: Rol; hash: (d: DatosDeRecorrido) => string };
const de = (rol: Rol) => (nombre: string, hash: (d: DatosDeRecorrido) => string = () => `#/${nombre}`): Pantalla => ({ nombre, rol, hash });
const cliente = de('CLIENTE');

// Las pantallas del cliente (RNF-15.83.1), las tres con id incluidas.
const DEL_CLIENTE: Pantalla[] = [
  cliente('inicio'),
  cliente('perfil'),
  cliente('direcciones'),
  cliente('direcciones/{direccionId}', (d) => `#/direcciones/${d.direccionId}`),
  cliente('preferencias'),
  cliente('historial'),
  cliente('calificar/{viajeId}', (d) => `#/calificar/${d.viajes.enCurso}`),
  cliente('calificaciones'),
  cliente('calificaciones/{calificacionId}', (d) => `#/calificaciones/${d.calificacionId}`),
  cliente('estado-cuenta'),
];

// Las de operador y evaluación: su composición la rehace #155; mientras tanto se exige el contraste (RNF-15.119.8).
const DE_OPERADOR_Y_EVALUACION: Pantalla[] = [
  de('OPERADOR')('operador'),
  de('SERVICIO')('otro-modulo'),
  cliente('detalle-tecnico'),
  cliente('m6-simulado'),
  cliente('demostracion'),
];

const TEMAS: Tema[] = ['claro', 'oscuro'];
const SUB: Record<Exclude<Rol, 'CLIENTE'>, string> = { OPERADOR: 'operador-1', SERVICIO: 'm5-despacho', CONDUCTOR: 'conductor-1' };
const sesionDe = (rol: Rol) => ({ rol, sub: rol === 'CLIENTE' ? datos.clienteId : SUB[rol] });

async function abrir(pantalla: Pantalla, tema: Tema, { bloquearFuente = false } = {}): Promise<{ pagina: Page; errores: string[] }> {
  contexto = await abrirContexto(chrome, { ancho: ANCHOS[0], esquema: 'light', sesion: sesionDe(pantalla.rol), local: { [CLAVE_TEMA]: tema } });
  if (bloquearFuente) await contexto.route('**/*.woff2', (ruta) => ruta.abort());
  const pagina = await contexto.newPage();
  const errores = juntarErrores(pagina);
  await irA(pagina, panel.origen, pantalla.hash(datos));
  return { pagina, errores };
}

// Cambia el ancho y espera a que el navegador vuelva a dibujar.
async function aAncho(pagina: Page, ancho: number): Promise<void> {
  await pagina.setViewportSize({ width: ancho, height: 800 });
  await pagina.evaluate(() => new Promise((listo) => requestAnimationFrame(() => requestAnimationFrame(listo))));
}

// Las violaciones serias o críticas de axe (RNF-07.119.1); las menores no hacen fallar.
const graves = async (pagina: Page) => (await violacionesAxe(pagina)).filter((v) => v.impacto === 'serious' || v.impacto === 'critical');

describe.each(TEMAS)('pantallas del cliente con el tema %s (RNF-07.119.1, RNF-15.83.1)', (tema) => {
  it.each(DEL_CLIENTE)('$nombre: sin desborde, sin violaciones serias o críticas y controles de 44 px en cada ancho', async (pantalla) => {
    const { pagina, errores } = await abrir(pantalla, tema);
    expect(await pagina.evaluate(() => document.documentElement.dataset.tema)).toBe(tema);
    expect(await pagina.locator('h1').textContent()).not.toBe('Pantalla no encontrada');

    for (const ancho of ANCHOS) {
      await aAncho(pagina, ancho);
      expect(await desbordeHorizontal(pagina), `${ancho} px: desplazamiento horizontal`).toBe(0);
      expect(await controlesChicos(pagina), `${ancho} px: controles de menos de 44×44`).toEqual([]);
      expect(await graves(pagina), `${ancho} px: axe-core`).toEqual([]);
    }
    expect(errores).toEqual([]);
  });
});

describe.each(TEMAS)('operador y evaluación con el tema %s (RNF-15.119.8)', (tema) => {
  it.each(DE_OPERADOR_Y_EVALUACION)('$nombre: axe no marca contraste en ningún ancho', async (pantalla) => {
    const { pagina, errores } = await abrir(pantalla, tema);
    expect(await pagina.evaluate(() => document.documentElement.dataset.tema)).toBe(tema);

    for (const ancho of ANCHOS) {
      await aAncho(pagina, ancho);
      expect(await violacionesAxe(pagina, ['color-contrast']), `${ancho} px: contraste`).toEqual([]);
    }
    expect(errores).toEqual([]);
  });
});

describe('la tipografía propia (RNF-15.119.3, RNF-15.119.6)', () => {
  it('carga «Inter M2» desde el panel', async () => {
    const { pagina, errores } = await abrir(DEL_CLIENTE[0]!, 'claro');

    const fuente = await pagina.evaluate(async () => {
      await document.fonts.ready;
      const caras = [...document.fonts].filter((cara) => cara.family.replaceAll('"', '') === 'Inter M2');
      return { check: document.fonts.check('1rem "Inter M2"'), estados: caras.map((cara) => cara.status) };
    });

    expect(fuente).toEqual({ check: true, estados: ['loaded'] });
    expect(errores).toEqual([]);
  });

  // Sin la fuente se usa la del sistema, que es más ancha o más angosta según la máquina: la presentación no se rompe.
  it.each(DEL_CLIENTE)('con el .woff2 bloqueado, $nombre usa la del sistema y no se desborda en ningún ancho', async (pantalla) => {
    const { pagina } = await abrir(pantalla, 'claro', { bloquearFuente: true });
    expect(await pagina.evaluate(async () => {
      await document.fonts.ready;
      return [...document.fonts].filter((cara) => cara.family.replaceAll('"', '') === 'Inter M2').map((cara) => cara.status);
    })).toEqual(['error']);

    for (const ancho of ANCHOS) {
      await aAncho(pagina, ancho);
      expect(await desbordeHorizontal(pagina), `${ancho} px: desplazamiento horizontal`).toBe(0);
    }
  });
});

describe('lo que el rediseño guarda en el navegador (RNF-19.119.1)', () => {
  it('después de elegir el tema y recorrer la cuenta, lo único nuevo es `panel.tema`; ni cookies ni tokens', async () => {
    contexto = await abrirContexto(chrome, { ancho: 1280, esquema: 'light', sesion: sesionDe('CLIENTE') });
    const pagina = await contexto.newPage();
    const errores = juntarErrores(pagina);
    await irA(pagina, panel.origen, '#/inicio');

    await pagina.getByRole('group', { name: 'Tema' }).getByRole('button', { name: 'Oscuro' }).click();
    for (const pantalla of DEL_CLIENTE) {
      await pagina.evaluate((hash) => (window.location.hash = hash), pantalla.hash(datos));
      await pagina.waitForFunction((hash) => window.location.hash === hash, pantalla.hash(datos));
      await esperarPantalla(pagina);
    }

    const guardado = await pagina.evaluate(() => ({
      local: Object.fromEntries(Object.entries(localStorage)),
      sesion: Object.keys(sessionStorage),
    }));
    expect(guardado).toEqual({ local: { [CLAVE_TEMA]: 'oscuro' }, sesion: [CLAVE_DE_SESION] });
    expect(await contexto.cookies()).toEqual([]);
    expect(errores).toEqual([]);
  });
});
