import { describe, expect, it } from 'vitest';
import { entradaDeEvaluacion, esEvaluacion, herramientasDe, marcadaEn, menuDe } from '../../../panel/cliente/src/logica/menu.js';
import { inicioDe, PANTALLAS, ROLES, type Pantalla } from '../../../panel/cliente/src/rutas.js';

const VIAJE = '7d44a3b2-1c10-4e6f-9a7b-1c2d3e4f5a6b';
const pantallasDe = (rol: Parameters<typeof menuDe>[0]): Pantalla[] => menuDe(rol).flatMap((grupo) => grupo.elementos.map((e) => e.pantalla));
const herramientasPara = (rol: Parameters<typeof herramientasDe>[0]): Pantalla[] => herramientasDe(rol).map((e) => e.pantalla);
// Lo que un rol alcanza desde la barra: su menú de la app y sus herramientas del espacio de evaluación (spec 155).
const alcanzablesDe = (rol: Parameters<typeof menuDe>[0]): Pantalla[] => [...pantallasDe(rol), ...herramientasPara(rol)];
const HERRAMIENTAS_GENERALES = ['detalle-tecnico', 'm6-simulado', 'demostracion'];

describe('menuDe: el menú según el rol (T17)', () => {
  it('sin sesión solo está «Ingresar»', () => {
    expect(menuDe(undefined)).toEqual([{ titulo: 'Panel', elementos: [{ pantalla: 'ingresar', etiqueta: 'Ingresar' }] }]);
  });

  it('el CLIENTE ve su cuenta, empezando por Inicio (spec 119, T6), sin las herramientas (spec 155)', () => {
    expect(menuDe('CLIENTE').map((g) => g.titulo)).toEqual(['Mi cuenta']);
    expect(pantallasDe('CLIENTE')).toEqual([
      'inicio',
      'perfil',
      'direcciones',
      'preferencias',
      'historial',
      'calificaciones',
      'estado-cuenta',
    ]);
  });

  // Las etiquetas de la maqueta de #119 (spec 119, RNF-15.119.1). Los títulos de las pantallas siguen siendo los de `TITULOS`
  // (plan, Decisiones): el menú dice «Mis viajes» y la pantalla, «Historial de viajes».
  it('las etiquetas de la cuenta del CLIENTE son las de la maqueta (spec 119)', () => {
    const cuenta = menuDe('CLIENTE').find((g) => g.titulo === 'Mi cuenta');

    expect(cuenta?.elementos.map((e) => e.etiqueta)).toEqual([
      'Inicio',
      'Mi perfil',
      'Direcciones',
      'Preferencias',
      'Mis viajes',
      'Calificaciones',
      'Estado de cuenta',
    ]);
  });

  // El SERVICIO no tiene pantallas de app: su única pantalla, Otro módulo, es una herramienta de evaluación (spec 155).
  it('el OPERADOR ve los bloqueos; el SERVICIO, ningún grupo; el CONDUCTOR, el perfil (spec 155)', () => {
    expect(pantallasDe('OPERADOR')).toEqual(['operador']);
    expect(menuDe('SERVICIO')).toEqual([]);
    expect(pantallasDe('CONDUCTOR')).toEqual(['perfil']);
  });

  it('ningún rol tiene el grupo «Herramientas» en el menú de la app (spec 155, RNF-15.155.2)', () => {
    for (const rol of [undefined, ...ROLES]) expect(menuDe(rol).map((g) => g.titulo)).not.toContain('Herramientas');
  });

  // Con el SERVICIO, su inicio es Otro módulo, que está en sus herramientas (spec 155).
  it.each(ROLES)('la pantalla de inicio de %s está en su menú o en sus herramientas, y «Ingresar» no', (rol) => {
    expect(alcanzablesDe(rol)).toContain(inicioDe(rol));
    expect(alcanzablesDe(rol)).not.toContain('ingresar');
  });

  it('toda pantalla, salvo «Calificar» (se llega desde el historial), está en algún menú o en las herramientas de algún rol', () => {
    const enAlguno = new Set([undefined, ...ROLES].flatMap((rol) => alcanzablesDe(rol)));

    expect(PANTALLAS.filter((p) => !enAlguno.has(p))).toEqual(['calificar']);
  });

  it('la «Demostración» está en las herramientas de los cuatro roles y no sin sesión (spec 072, T14; spec 155)', () => {
    for (const rol of ROLES) expect(herramientasDe(rol).map((e) => e.etiqueta)).toContain('Demostración');
    expect(alcanzablesDe(undefined)).not.toContain('demostracion');
  });

  it('ninguna etiqueta se repite dentro de un menú ni dentro de las herramientas', () => {
    for (const rol of ROLES) {
      const etiquetas = menuDe(rol).flatMap((g) => g.elementos.map((e) => e.etiqueta));
      const herramientas = herramientasDe(rol).map((e) => e.etiqueta);
      expect(new Set(etiquetas).size).toBe(etiquetas.length);
      expect(new Set(herramientas).size).toBe(herramientas.length);
    }
  });
});

describe('herramientasDe: las herramientas del espacio de evaluación (spec 155, RNF-15.155.2)', () => {
  it('sin sesión no hay herramientas', () => {
    expect(herramientasDe(undefined)).toEqual([]);
  });

  it('el SERVICIO tiene Otro módulo primero y después las generales', () => {
    expect(herramientasPara('SERVICIO')).toEqual(['otro-modulo', ...HERRAMIENTAS_GENERALES]);
    expect(herramientasDe('SERVICIO')[0]).toEqual({ pantalla: 'otro-modulo', etiqueta: 'Consultar estado de cuenta' });
  });

  it.each(['CLIENTE', 'OPERADOR', 'CONDUCTOR'] as const)('%s tiene solo las generales, sin Otro módulo', (rol) => {
    expect(herramientasPara(rol)).toEqual(HERRAMIENTAS_GENERALES);
  });

  it('ninguna herramienta está también en el menú de la app del mismo rol', () => {
    for (const rol of ROLES) expect(pantallasDe(rol).filter((p) => herramientasPara(rol).includes(p))).toEqual([]);
  });
});

describe('esEvaluacion: qué pantallas son del espacio de evaluación (spec 155)', () => {
  it('son las cuatro herramientas y ninguna otra pantalla', () => {
    expect(PANTALLAS.filter((p) => esEvaluacion(p))).toEqual(['otro-modulo', ...HERRAMIENTAS_GENERALES]);
  });

  it('la raíz y una ruta no encontrada no son de evaluación', () => {
    expect(esEvaluacion('raiz')).toBe(false);
    expect(esEvaluacion('no-encontrada')).toBe(false);
  });
});

describe('entradaDeEvaluacion: adónde lleva «Evaluación» (spec 155)', () => {
  it.each(ROLES)('para %s es su primera herramienta', (rol) => {
    expect(entradaDeEvaluacion(rol)).toBe(herramientasPara(rol)[0]);
  });

  it('el SERVICIO entra a Otro módulo y los demás, a Detalle técnico', () => {
    expect(entradaDeEvaluacion('SERVICIO')).toBe('otro-modulo');
    for (const rol of ['CLIENTE', 'OPERADOR', 'CONDUCTOR'] as const) expect(entradaDeEvaluacion(rol)).toBe('detalle-tecnico');
  });
});

describe('marcadaEn: qué elemento del menú corresponde a la ruta', () => {
  it('la pantalla misma, con o sin id', () => {
    expect(marcadaEn({ pantalla: 'perfil' })).toBe('perfil');
    expect(marcadaEn({ pantalla: 'direcciones', id: VIAJE })).toBe('direcciones');
    expect(marcadaEn({ pantalla: 'calificaciones', id: VIAJE })).toBe('calificaciones');
  });

  it('calificar un viaje marca el historial, desde donde se llega', () => {
    expect(marcadaEn({ pantalla: 'calificar', id: VIAJE })).toBe('historial');
  });

  it('la raíz y una ruta no encontrada no marcan nada', () => {
    expect(marcadaEn({ pantalla: 'raiz' })).toBeUndefined();
    expect(marcadaEn({ pantalla: 'no-encontrada' })).toBeUndefined();
  });
});
