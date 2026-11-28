import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Las pantallas de la cuenta del cliente con el diseño nuevo (spec 119, T8 y T9; RNF-15.119.5): cada una tiene su CSS Module, sin
// estilos en línea, y los colores salen de los tokens de `estilos/variables.css`, así el tema oscuro y la prueba de contraste las
// cubren. T9 suma las suyas a la lista.
const SRC = new URL('../../../panel/cliente/src/', import.meta.url);
const leer = (ruta: string) => readFileSync(new URL(ruta, SRC), 'utf8');
const sinComentarios = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');

const PANTALLAS = ['perfil', 'completar-perfil', 'direcciones', 'preferencias', 'historial', 'calificar', 'calificaciones', 'estado-cuenta'];
// Lo compartido que estas pantallas dibujan: el título con su bajada, la hoja del formulario y la de los datos de ejemplo.
const COMPARTIDOS = ['componentes/titulo.module.css', 'componentes/formulario.module.css', 'pantallas/cargar-ejemplo.module.css'];
// Un color escrito a mano: hexadecimal o una función de color. `color-mix(…)` con tokens no cuenta.
const COLOR_SUELTO = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/gi;

describe('pantallas de la cuenta con el diseño nuevo (RNF-15.119.5)', () => {
  it.each(PANTALLAS)('%s no tiene estilos en línea y usa su propio CSS Module', (pantalla) => {
    const fuente = leer(`pantallas/${pantalla}.tsx`);
    expect(fuente).not.toMatch(/\bstyle=/);
    expect(fuente).toContain(`from './${pantalla}.module.css'`);
  });

  it.each([...PANTALLAS.map((pantalla) => `pantallas/${pantalla}.module.css`), ...COMPARTIDOS])('%s toma los colores de los tokens', (ruta) => {
    expect(sinComentarios(leer(ruta)).match(COLOR_SUELTO) ?? []).toEqual([]);
  });
});
