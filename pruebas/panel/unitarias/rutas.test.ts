import { describe, expect, it } from 'vitest';
import { enlace, inicioDe, interpretar, PANTALLAS, resolver, sesionParaRutas, TITULOS } from '../../../panel/cliente/src/rutas.js';

const ID = '3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b';

describe('las catorce pantallas (plan, Estructura; la 072 suma «demostracion» y la 119, «inicio»)', () => {
  it('son catorce y cada una tiene título', () => {
    expect(PANTALLAS).toHaveLength(14);
    expect(new Set(PANTALLAS).size).toBe(14);
    for (const pantalla of PANTALLAS) expect(TITULOS[pantalla].trim(), pantalla).not.toBe('');
  });

  it.each(PANTALLAS)('#/%s se interpreta (con su parámetro si lo pide)', (pantalla) => {
    const pideId = pantalla === 'calificar';
    const hash = pideId ? `#/${pantalla}/${ID}` : `#/${pantalla}`;

    expect(interpretar(hash)).toEqual(pideId ? { pantalla, id: ID } : { pantalla });
  });

  it.each(PANTALLAS)('enlace(%s) es la ruta que interpretar entiende', (pantalla) => {
    const id = pantalla === 'calificar' ? ID : undefined;

    expect(interpretar(enlace(pantalla, id))).toEqual(id === undefined ? { pantalla } : { pantalla, id });
  });
});

describe('#/inicio (spec 119, T5)', () => {
  it('se interpreta, sin id, y se llama «Inicio»', () => {
    expect(interpretar('#/inicio')).toEqual({ pantalla: 'inicio' });
    expect(interpretar('#/inicio/')).toEqual({ pantalla: 'inicio' });
    expect(interpretar(`#/inicio/${ID}`)).toEqual({ pantalla: 'no-encontrada' });
    expect(TITULOS.inicio).toBe('Inicio');
  });
});

describe('#/demostracion (spec 072, T14)', () => {
  it('se interpreta, sin id, y se llama «Demostración»', () => {
    expect(interpretar('#/demostracion')).toEqual({ pantalla: 'demostracion' });
    expect(interpretar('#/demostracion/')).toEqual({ pantalla: 'demostracion' });
    expect(interpretar(`#/demostracion/${ID}`)).toEqual({ pantalla: 'no-encontrada' });
    expect(TITULOS.demostracion).toBe('Demostración');
  });

  it('sin sesión manda a #/ingresar, y con ella la deja pasar', () => {
    expect(resolver('#/demostracion', undefined)).toEqual({ ruta: { pantalla: 'ingresar' }, redirigirA: '#/ingresar' });
    for (const rol of ['CLIENTE', 'OPERADOR', 'SERVICIO', 'CONDUCTOR'] as const) {
      expect(resolver('#/demostracion', { rol })).toEqual({ ruta: { pantalla: 'demostracion' } });
    }
  });
});

describe('parámetros de ruta', () => {
  it.each([['direcciones'], ['calificaciones']] as const)('%s admite un id opcional, que tiene que ser un UUID', (pantalla) => {
    expect(interpretar(`#/${pantalla}`)).toEqual({ pantalla });
    expect(interpretar(`#/${pantalla}/${ID}`)).toEqual({ pantalla, id: ID });
    expect(interpretar(`#/${pantalla}/no-es-un-uuid`)).toEqual({ pantalla: 'no-encontrada' });
  });

  it('calificar exige el id del viaje', () => {
    expect(interpretar('#/calificar')).toEqual({ pantalla: 'no-encontrada' });
    expect(interpretar(`#/calificar/${ID}`)).toEqual({ pantalla: 'calificar', id: ID });
  });

  it('las demás no admiten nada después', () => {
    expect(interpretar(`#/perfil/${ID}`)).toEqual({ pantalla: 'no-encontrada' });
    expect(interpretar('#/historial/otra')).toEqual({ pantalla: 'no-encontrada' });
  });

  it('el id en mayúsculas es el mismo UUID', () => {
    expect(interpretar(`#/direcciones/${ID.toUpperCase()}`)).toEqual({ pantalla: 'direcciones', id: ID.toUpperCase() });
  });

  it('una barra final se tolera', () => {
    expect(interpretar('#/perfil/')).toEqual({ pantalla: 'perfil' });
  });
});

describe('lo que no es una ruta', () => {
  it.each([
    ['una pantalla que no existe', '#/nada'],
    ['mayúsculas', '#/PERFIL'],
    ['sin la barra', '#perfil'],
    ['sin el #', '/perfil'],
    ['una barra codificada', '#/perfil%2Fx'],
    ['subir un nivel', '#/perfil/..'],
    ['una consulta', '#/historial?page=2'],
    ['espacios', '#/ perfil'],
    ['dos barras', '#//perfil'],
  ])('%s: no encontrada', (_nombre, hash) => {
    expect(interpretar(hash)).toEqual({ pantalla: 'no-encontrada' });
  });

  it.each([[''], ['#'], ['#/']])('el hash vacío (%j) es la raíz', (hash) => {
    expect(interpretar(hash)).toEqual({ pantalla: 'raiz' });
  });
});

describe('sin sesión todo manda a #/ingresar (RNF-12.9)', () => {
  it.each([...PANTALLAS.filter((p) => p !== 'ingresar'), 'raiz', 'no-encontrada'])('%s', (pantalla) => {
    const hash = pantalla === 'raiz' ? '' : pantalla === 'no-encontrada' ? '#/nada' : pantalla === 'calificar' ? `#/calificar/${ID}` : `#/${pantalla}`;

    expect(resolver(hash, undefined)).toEqual({ ruta: { pantalla: 'ingresar' }, redirigirA: '#/ingresar' });
  });

  it('#/ingresar sin sesión se queda donde está', () => {
    expect(resolver('#/ingresar', undefined)).toEqual({ ruta: { pantalla: 'ingresar' } });
  });

  // Hallazgo del recorrido de entrega (spec 120, T2): en el modo real, al recargar o abrir una dirección en una pestaña nueva, la
  // sesión todavía se está consultando. Redirigir a #/ingresar en ese momento perdía la pantalla, y la sesión terminaba en Inicio
  // (rompía RNF-12.155.1: Detalle técnico se abre por su dirección).
  it('mientras se consulta la sesión no redirige: la pantalla pedida sigue en el hash', () => {
    expect(resolver('#/perfil', 'consultando')).toEqual({ ruta: { pantalla: 'perfil' } });
    expect(resolver('#/detalle-tecnico', 'consultando')).toEqual({ ruta: { pantalla: 'detalle-tecnico' } });
    expect(resolver('', 'consultando')).toEqual({ ruta: { pantalla: 'raiz' } });
  });
});

describe('con sesión', () => {
  const conRol = (rol: 'CLIENTE' | 'OPERADOR' | 'SERVICIO' | 'CONDUCTOR') => ({ rol });

  it('una pantalla se muestra tal cual, sin redirigir', () => {
    expect(resolver(`#/calificar/${ID}`, conRol('CLIENTE'))).toEqual({ ruta: { pantalla: 'calificar', id: ID } });
  });

  it('#/ingresar sigue disponible: es donde se cierra la sesión o se cambia de identidad', () => {
    expect(resolver('#/ingresar', conRol('CLIENTE'))).toEqual({ ruta: { pantalla: 'ingresar' } });
  });

  // El cliente entra a Inicio desde la spec 119 (RF-2.1.119.2, T6); el CONDUCTOR sigue yendo al perfil, donde ve el 403 de M2.
  it('la raíz va al inicio del rol', () => {
    for (const rol of ['CLIENTE', 'OPERADOR', 'SERVICIO', 'CONDUCTOR'] as const) {
      expect(resolver('', conRol(rol))).toEqual({ ruta: interpretar(enlace(inicioDe(rol))), redirigirA: enlace(inicioDe(rol)) });
    }
    expect(inicioDe('OPERADOR')).toBe('operador');
    expect(inicioDe('SERVICIO')).toBe('otro-modulo');
    expect(inicioDe('CLIENTE')).toBe('inicio');
    expect(inicioDe('CONDUCTOR')).toBe('perfil');
  });

  it('una ruta inexistente es «no encontrada» y no redirige', () => {
    expect(resolver('#/nada', conRol('CLIENTE'))).toEqual({ ruta: { pantalla: 'no-encontrada' } });
  });
});

describe('modo real con la identidad no disponible (#182)', () => {
  // Sin sesión y con la identidad caída (`/auth/sesion` da 503) todavía no se sabe si hay sesión. Redirigir a #/ingresar
  // perdía la pantalla pedida, y «Reintentar» terminaba en Inicio.
  it('sin sesión y con la identidad no disponible, el modo real tampoco redirige: la pantalla pedida sigue en el hash', () => {
    expect(sesionParaRutas('no-disponible', undefined)).toBe('consultando');
    expect(resolver('#/preferencias', sesionParaRutas('no-disponible', undefined))).toEqual({ ruta: { pantalla: 'preferencias' } });
    expect(resolver(`#/calificar/${ID}`, sesionParaRutas('no-disponible', undefined))).toEqual({ ruta: { pantalla: 'calificar', id: ID } });
  });

  it('el modo real pasa a resolver la sesión que hay, o «consultando» mientras no se sabe', () => {
    const cliente = { rol: 'CLIENTE' as const };
    expect(sesionParaRutas('cargando', undefined)).toBe('consultando');
    expect(sesionParaRutas('sin-sesion', undefined)).toBeUndefined();
    expect(sesionParaRutas('activa', cliente)).toBe(cliente);
    // Con sesión, una caída de la identidad no cambia la ruta: la pantalla sigue y el aviso de reingreso lo dice.
    expect(sesionParaRutas('no-disponible', cliente)).toBe(cliente);
    expect(sesionParaRutas('sin-sesion', cliente)).toBe(cliente);
  });

  it('en la raíz, con la identidad caída no redirige, y al volver la sesión lleva a Inicio', () => {
    expect(resolver('', sesionParaRutas('no-disponible', undefined))).toEqual({ ruta: { pantalla: 'raiz' } });
    expect(resolver('', sesionParaRutas('activa', { rol: 'CLIENTE' }))).toEqual({ ruta: { pantalla: 'inicio' }, redirigirA: '#/inicio' });
  });
});
