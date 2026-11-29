import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { MenuLateral } from '../../../panel/cliente/src/componentes/menu-lateral.js';
import { enlace, type Pantalla, type Rol, type Ruta } from '../../../panel/cliente/src/rutas.js';

// El espacio de evaluación en la barra lateral (spec 155, T2; RNF-15.155.2, RNF-12.155.1). Se dibuja `MenuLateral` estático, como
// lo entrega el marco: lo que se mira es qué enlaces y qué variante muestra según el rol, la pantalla y el modo. Lo interactivo
// (menú del teléfono, Escape, foco, tema) lo prueba `navegador/menu-tema.test.ts`.

const dibujar = (rol: Rol | undefined, pantalla: Ruta['pantalla'], modoReal = false) =>
  renderToStaticMarkup(createElement(MenuLateral, { rol, ruta: { pantalla } as Ruta, modoReal }));

// Los enlaces del HTML, en orden: su destino y su texto (sin el ícono, que es un SVG sin texto).
function enlaces(html: string): { href: string; texto: string }[] {
  return [...html.matchAll(/<a [^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/g)].map(([, href, cuerpo]) => ({
    href: href!,
    texto: cuerpo!.replace(/<[^>]+>/g, '').trim(),
  }));
}
const destinos = (html: string) => enlaces(html).map((e) => e.href);
const espacio = (html: string) => /<aside [^>]*data-espacio="([^"]+)"/.exec(html)?.[1];
const enlaceA = (html: string, texto: string) => enlaces(html).find((e) => e.texto === texto)?.href;

const GENERALES: Pantalla[] = ['detalle-tecnico', 'm6-simulado', 'demostracion'];

describe('la barra de la app, en el modo de desarrollo', () => {
  it('el CLIENTE ve su cuenta sin herramientas y «Evaluación» al pie, que lleva a Detalle técnico', () => {
    const html = dibujar('CLIENTE', 'perfil');

    expect(espacio(html)).toBe('app');
    expect(html).not.toContain('Herramientas');
    // El único enlace a una herramienta es el propio «Evaluación».
    const secciones = enlaces(html).filter((e) => e.texto !== 'Evaluación').map((e) => e.href);
    for (const herramienta of GENERALES) expect(secciones).not.toContain(enlace(herramienta));
    expect(enlaceA(html, 'Evaluación')).toBe(enlace('detalle-tecnico'));
    expect(enlaceA(html, 'Volver a la app')).toBeUndefined();
  });

  it('«Evaluación» va después de las secciones y antes del selector de tema', () => {
    const html = dibujar('OPERADOR', 'operador');

    expect(html.indexOf('Bloqueos de clientes')).toBeLessThan(html.indexOf('>Evaluación<'));
    expect(html.indexOf('>Evaluación<')).toBeLessThan(html.indexOf('aria-label="Tema"'));
  });

  it.each([
    ['OPERADOR', 'operador'],
    ['CONDUCTOR', 'perfil'],
  ] as const)('el %s también ve «Evaluación» hacia Detalle técnico', (rol, pantalla) => {
    expect(enlaceA(dibujar(rol, pantalla), 'Evaluación')).toBe(enlace('detalle-tecnico'));
  });
});

describe('la barra del espacio de evaluación, en el modo de desarrollo', () => {
  it.each(['otro-modulo', ...GENERALES] as const)('con la pantalla %s, la barra es la de evaluación', (pantalla) => {
    expect(espacio(dibujar('SERVICIO', pantalla))).toBe('evaluacion');
  });

  it('el CLIENTE ve la etiqueta «Evaluación», las tres herramientas y «Volver a la app» hacia Inicio, sin su cuenta', () => {
    const html = dibujar('CLIENTE', 'detalle-tecnico');

    expect(html).toMatch(/<p [^>]*class="[^"]*"[^>]*>Evaluación<\/p>/);
    expect(destinos(html).filter((d) => GENERALES.map((p) => enlace(p)).includes(d))).toEqual(GENERALES.map((p) => enlace(p)));
    expect(enlaceA(html, 'Volver a la app')).toBe(enlace('inicio'));
    expect(destinos(html)).not.toContain(enlace('perfil'));
    expect(enlaceA(html, 'Evaluación')).toBeUndefined();
  });

  it('la herramienta actual está marcada', () => {
    const html = dibujar('CLIENTE', 'm6-simulado');

    expect(html).toMatch(new RegExp(`href="${enlace('m6-simulado')}"[^>]*aria-current="page"`));
  });

  it('el OPERADOR vuelve a sus bloqueos', () => {
    expect(enlaceA(dibujar('OPERADOR', 'demostracion'), 'Volver a la app')).toBe(enlace('operador'));
  });

  it('el CONDUCTOR ve las tres herramientas generales y vuelve a su perfil', () => {
    const html = dibujar('CONDUCTOR', 'detalle-tecnico');

    for (const herramienta of GENERALES) expect(destinos(html)).toContain(enlace(herramienta));
    expect(destinos(html)).not.toContain(enlace('otro-modulo'));
    expect(enlaceA(html, 'Volver a la app')).toBe(enlace('perfil'));
  });

  it('el SERVICIO ve Otro módulo primero y no ve «Volver a la app», porque no tiene pantallas de app', () => {
    const html = dibujar('SERVICIO', 'otro-modulo');
    const herramientas = enlaces(html);

    expect(herramientas.map((e) => e.href)).toEqual(['otro-modulo', ...GENERALES].map((p) => enlace(p as Pantalla)));
    expect(herramientas[0]!.texto).toBe('Consultar estado de cuenta');
    expect(enlaceA(html, 'Volver a la app')).toBeUndefined();
  });

  it('el selector de tema sigue al pie', () => {
    expect(dibujar('CLIENTE', 'demostracion')).toContain('aria-label="Tema"');
  });
});

describe('el modo real (RNF-12.155.1)', () => {
  it('no aparece «Evaluación» ni ninguna herramienta en la barra del cliente ni en la del operador', () => {
    for (const [rol, pantalla] of [
      ['CLIENTE', 'perfil'],
      ['OPERADOR', 'operador'],
    ] as const) {
      const html = dibujar(rol, pantalla, true);
      expect(espacio(html)).toBe('app');
      expect(enlaceA(html, 'Evaluación')).toBeUndefined();
      for (const herramienta of ['otro-modulo', ...GENERALES] as const) expect(destinos(html)).not.toContain(enlace(herramienta));
    }
  });

  it('Detalle técnico, que se abre por su dirección, muestra la barra de la app y no la de evaluación', () => {
    const html = dibujar('CLIENTE', 'detalle-tecnico', true);

    expect(espacio(html)).toBe('app');
    expect(destinos(html)).toContain(enlace('perfil'));
    expect(enlaceA(html, 'Volver a la app')).toBeUndefined();
    expect(destinos(html)).not.toContain(enlace('detalle-tecnico'));
  });
});

describe('sin sesión', () => {
  it('solo está «Ingresar», sin «Evaluación»', () => {
    const html = dibujar(undefined, 'ingresar');

    expect(espacio(html)).toBe('app');
    expect(destinos(html)).toEqual([enlace('ingresar')]);
  });
});
