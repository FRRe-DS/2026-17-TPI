import { describe, expect, it } from 'vitest';
import { CLAVE_TEMA, guardarTema, leerTema, temaEfectivo } from '../../../panel/cliente/src/logica/tema.js';

// El tema del panel (spec 119, RNF-15.119.2): sigue al sistema hasta que la persona elige claro u oscuro, y la elección se guarda
// en el navegador con la clave `panel.tema`. Si el almacenamiento falla, el tema sigue al sistema y nada se rompe.

// Un almacén en memoria, como `localStorage`.
function almacen(inicial: Record<string, string> = {}) {
  const datos = new Map(Object.entries(inicial));
  return {
    datos,
    getItem: (clave: string) => datos.get(clave) ?? null,
    setItem: (clave: string, valor: string) => void datos.set(clave, valor),
  };
}

// Uno que tira error al leer y al escribir, como el de una ventana privada o con los datos del sitio bloqueados.
const roto = {
  getItem: (): string | null => {
    throw new Error('SecurityError: almacenamiento bloqueado');
  },
  setItem: (): void => {
    throw new Error('QuotaExceededError');
  },
};

describe('temaEfectivo', () => {
  it('con una elección guardada, manda la elección aunque el sistema diga otra cosa', () => {
    expect(temaEfectivo('oscuro', false)).toBe('oscuro');
    expect(temaEfectivo('claro', true)).toBe('claro');
  });

  it('sin elección, sigue al sistema', () => {
    expect(temaEfectivo(undefined, true)).toBe('oscuro');
    expect(temaEfectivo(undefined, false)).toBe('claro');
  });

  it.each([['vacío', ''], ['otro valor', 'azul'], ['en mayúsculas', 'OSCURO'], ['un número', 1], ['null', null]])(
    'con un valor inválido (%s), sigue al sistema',
    (_caso, valor) => {
      expect(temaEfectivo(valor, true)).toBe('oscuro');
      expect(temaEfectivo(valor, false)).toBe('claro');
    },
  );
});

describe('leerTema', () => {
  it('lee la elección guardada en `panel.tema`', () => {
    expect(CLAVE_TEMA).toBe('panel.tema');
    expect(leerTema(almacen({ 'panel.tema': 'oscuro' }))).toBe('oscuro');
    expect(leerTema(almacen({ 'panel.tema': 'claro' }))).toBe('claro');
  });

  it('sin nada guardado o con un valor que no es un tema, no hay elección', () => {
    expect(leerTema(almacen())).toBeUndefined();
    expect(leerTema(almacen({ 'panel.tema': 'azul' }))).toBeUndefined();
  });

  it('si el almacén tira error o no existe, no hay elección y no falla', () => {
    expect(leerTema(roto)).toBeUndefined();
    expect(leerTema(undefined)).toBeUndefined();
  });
});

describe('guardarTema', () => {
  it('guarda la elección en `panel.tema` y avisa que pudo', () => {
    const local = almacen();

    expect(guardarTema(local, 'oscuro')).toBe(true);
    expect(local.datos.get('panel.tema')).toBe('oscuro');
    expect(leerTema(local)).toBe('oscuro');
  });

  it('si el almacén tira error o no existe, avisa que no pudo y no falla', () => {
    expect(guardarTema(roto, 'claro')).toBe(false);
    expect(guardarTema(undefined, 'claro')).toBe(false);
  });

  it('guarda solo esa clave', () => {
    const local = almacen();

    guardarTema(local, 'claro');

    expect([...local.datos.keys()]).toEqual(['panel.tema']);
  });
});
