import { copyFile, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page } from 'playwright-core';
import { ANCHOS, controlesChicos, desbordeHorizontal, violacionesAxe, type Violacion } from '../panel/ayudas/navegador.js';
import { sinSecretos } from '../entrega/vigia.js';

// Las capturas y la medición de cada pantalla (spec 120, RNF-15.120.1 y RNF-15.120.2). Una pantalla se saca en los cuatro anchos y
// los dos temas, siempre de página completa, sin animaciones ni cursor, para que dos corridas den imágenes comparables. Cada captura
// suma una entrada a `revision.json` con lo que se midió. Un hallazgo de medición no hace fallar la corrida: la regla de qué es
// material es de RNF-15.120.3, y esta corrida produce la evidencia para decidirlo (T6). Lo que sí la hace fallar es un secreto en
// pantalla (RNF-19.120.1).

export const DIRECTORIO_CAPTURAS = fileURLToPath(new URL('../../panel/dist/capturas', import.meta.url));
export const ARCHIVO_REVISION = join(DIRECTORIO_CAPTURAS, 'revision.json');
export const TEMAS = ['claro', 'oscuro'] as const;
export type Tema = (typeof TEMAS)[number];

export type Entrada = {
  pantalla: string;
  ancho: number;
  tema: Tema;
  archivo: string;
  desborde: number;
  controlesChicos: string[];
  // Las violaciones serias o críticas de axe (sin las de contraste), y aparte las de contraste, con cualquier impacto.
  axeGraves: Violacion[];
  axeContraste: Violacion[];
};

export const nombreDeArchivo = (pantalla: string, ancho: number, tema: Tema) => `${pantalla}-${ancho}-${tema}.png`;

const esHallazgo = (e: Entrada) => e.desborde > 0 || e.controlesChicos.length > 0 || e.axeGraves.length > 0 || e.axeContraste.length > 0;

// Lo más que se espera a que terminen las animaciones de la pantalla. La finita más larga del panel dura
// unos 400 ms (`trazar` en `aviso.module.css`; los giros de 650 y 700 ms son infinitos y no se esperan): pasar de 5 s es un error.
export const TOPE_ASENTAR_MS = 5000;

// Dos cuadros para que el navegador vuelva a dibujar, y que terminen las transiciones (como `medirEnAnchosYTemas`): al cambiar de
// tema, un botón que anima `color` pasa unos milisegundos con un contraste intermedio que axe mediría. Se esperan solo las finitas
// que corren: un indicador de carga late o gira sin fin (`estado-pantalla`, `boton-accion`), y una pausada no avanza sola,
// así que su `finished` no llega nunca (#183); la captura las fija igual con `animations: 'disabled'`. Se vuelve a mirar después de
// cada tanda, porque una transición que termina puede disparar otra. Si alguna sigue corriendo pasado el tope, falla con su nombre
// y su elemento, en vez de cortar la espera sin avisar.
export async function asentar(pagina: Page, topeMs = TOPE_ASENTAR_MS): Promise<void> {
  const trabadas = await pagina.evaluate(async (tope) => {
    await new Promise((listo) => requestAnimationFrame(() => requestAnimationFrame(listo)));
    const limite = performance.now() + tope;
    for (;;) {
      const corriendo = document.getAnimations().filter((animacion) => animacion.playState === 'running'
        && Number.isFinite(animacion.effect?.getComputedTiming().endTime ?? Infinity));
      if (corriendo.length === 0) return [];
      const restante = limite - performance.now();
      if (restante <= 0) {
        return corriendo.map((animacion) => {
          const elemento = (animacion.effect as KeyframeEffect | null)?.target;
          const nombre = animacion instanceof CSSAnimation ? animacion.animationName
            : animacion instanceof CSSTransition ? `transición de ${animacion.transitionProperty}` : animacion.id || 'sin nombre';
          const pseudo = (animacion.effect as KeyframeEffect | null)?.pseudoElement ?? '';
          const donde = elemento ? `${elemento.tagName}${elemento.id ? `#${elemento.id}` : ''}${[...elemento.classList].map((c) => `.${c}`).join('')}${pseudo}` : 'sin elemento';
          return `${nombre} en ${donde}`;
        });
      }
      // Se vuelve a mirar cuando termina la tanda o a los 100 ms, lo que llegue primero: una animación que se pausa a mitad de la
      // espera deja de correr y su `finished` no llega (revisión de #192). Después, dos cuadros más, para que una transición que
      // arrancó en su `transitionend` ya figure en la vuelta siguiente.
      await Promise.race([Promise.allSettled(corriendo.map((animacion) => animacion.finished)),
        new Promise((listo) => setTimeout(listo, Math.min(restante, 100)))]);
      await new Promise((listo) => requestAnimationFrame(() => requestAnimationFrame(listo)));
    }
  }, topeMs);
  if (trabadas.length > 0) throw new Error(`Animaciones finitas que siguen corriendo después de ${topeMs} ms (#183): ${trabadas.join('; ')}`);
}

async function leerRevision(): Promise<Entrada[]> {
  try {
    return JSON.parse(await readFile(ARCHIVO_REVISION, 'utf8')) as Entrada[];
  } catch {
    return [];
  }
}

// Captura y mide `pantalla`, que ya está en `pagina` y cargada, en 4 anchos × 2 temas. El tema se pone con `data-tema`, como
// `medirEnAnchosYTemas`, para no dejar una elección guardada, y al final se devuelven el tema y el tamaño de antes.
export async function capturar(pagina: Page, pantalla: string, origen: string): Promise<Entrada[]> {
  await mkdir(DIRECTORIO_CAPTURAS, { recursive: true });
  await sinSecretos(pagina, origen, `captura de ${pantalla}`);
  const tamano = pagina.viewportSize() ?? { width: 1280, height: 800 };
  const temaAntes = await pagina.evaluate(() => document.documentElement.dataset.tema);
  const entradas: Entrada[] = [];
  for (const tema of TEMAS) {
    await pagina.evaluate((elegido) => { document.documentElement.dataset.tema = elegido; }, tema);
    for (const ancho of ANCHOS) {
      await pagina.setViewportSize({ width: ancho, height: 800 });
      await asentar(pagina);
      const archivo = nombreDeArchivo(pantalla, ancho, tema);
      // La ventana crece hasta el alto de la página y la captura es de la ventana, no de página completa: así lo fijo (la barra del
      // último pedido) queda al pie, como lo ve quien llegó al final, y no tapa una franja del contenido (spec 120, T6).
      const alto = await pagina.evaluate(() => document.documentElement.scrollHeight);
      await pagina.setViewportSize({ width: ancho, height: Math.max(800, alto) });
      await asentar(pagina);
      await pagina.screenshot({ path: join(DIRECTORIO_CAPTURAS, archivo), animations: 'disabled', caret: 'hide' });
      await pagina.setViewportSize({ width: ancho, height: 800 });
      await asentar(pagina);
      const axe = await violacionesAxe(pagina);
      entradas.push({
        pantalla, ancho, tema, archivo,
        desborde: await desbordeHorizontal(pagina),
        controlesChicos: await controlesChicos(pagina),
        axeGraves: axe.filter((v) => v.id !== 'color-contrast' && (v.impacto === 'serious' || v.impacto === 'critical')),
        axeContraste: axe.filter((v) => v.id === 'color-contrast'),
      });
    }
  }
  await pagina.evaluate((elegido) => {
    if (elegido === undefined) delete document.documentElement.dataset.tema;
    else document.documentElement.dataset.tema = elegido;
  }, temaAntes);
  await pagina.setViewportSize(tamano);
  // Las pruebas de capturas corren de a una (`fileParallelism: false`), así que leer, sumar y escribir no pisa a nadie.
  await writeFile(ARCHIVO_REVISION, `${JSON.stringify([...(await leerRevision()), ...entradas], null, 2)}\n`);
  return entradas;
}

export const ARCHIVO_RESUMEN = join(DIRECTORIO_CAPTURAS, 'resumen.txt');

// El resumen para el final de la corrida: cuántas capturas hay y cuáles tienen algún hallazgo, con qué. No falla: T6 decide. Queda
// también en `resumen.txt`, porque Vitest no muestra la consola de una prueba que pasa.
export async function reportarRevision(): Promise<string> {
  const resumen = await resumenDeRevision();
  await writeFile(ARCHIVO_RESUMEN, `${resumen}\n`);
  console.log(resumen);
  return resumen;
}

async function resumenDeRevision(): Promise<string> {
  const revision = await leerRevision();
  const conHallazgo = revision.filter(esHallazgo);
  const lineas = conHallazgo.map((e) => {
    const partes = [
      e.desborde > 0 ? `desborde ${e.desborde} px` : '',
      e.controlesChicos.length > 0 ? `controles chicos: ${e.controlesChicos.join(', ')}` : '',
      e.axeGraves.length > 0 ? `axe: ${e.axeGraves.map((v) => `${v.id} (${v.impacto ?? 'sin impacto'})`).join(', ')}` : '',
      e.axeContraste.length > 0 ? `contraste: ${e.axeContraste.flatMap((v) => v.nodos).join(', ')}` : '',
    ].filter(Boolean);
    return `- ${e.archivo}: ${partes.join('; ')}`;
  });
  return [`${revision.length} capturas, ${conHallazgo.length} con algún hallazgo de medición.`, ...lineas].join('\n');
}

// El juego que se commitea (RNF-15.120.1): 360 y 1280 px, en los dos temas, de las 15 pantallas. Solo se copia una corrida completa
// (las 120 capturas), y antes se borran los PNG del juego anterior, así una segunda corrida reemplaza los mismos 60 nombres sin sumar
// archivos. Devuelve cuántos copió, o `undefined` si la corrida no estaba completa.
export const DIRECTORIO_JUEGO = fileURLToPath(new URL('../../docs/capturas', import.meta.url));
export const ANCHOS_DEL_JUEGO = [360, 1280] as const;
export const CAPTURAS_POR_CORRIDA = 120;

export async function copiarJuego(): Promise<number | undefined> {
  const revision = await leerRevision();
  if (revision.length !== CAPTURAS_POR_CORRIDA) return undefined;
  const delJuego = revision.filter((e) => (ANCHOS_DEL_JUEGO as readonly number[]).includes(e.ancho));
  await mkdir(DIRECTORIO_JUEGO, { recursive: true });
  for (const viejo of (await readdir(DIRECTORIO_JUEGO)).filter((nombre) => nombre.endsWith('.png'))) {
    await rm(join(DIRECTORIO_JUEGO, viejo));
  }
  for (const { archivo } of delJuego) await copyFile(join(DIRECTORIO_CAPTURAS, archivo), join(DIRECTORIO_JUEGO, archivo));
  return delJuego.length;
}
