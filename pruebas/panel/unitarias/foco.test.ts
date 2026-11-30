import { describe, expect, it, vi } from 'vitest';
import { destinoDelFoco } from '../../../panel/cliente/src/logica/foco.js';

// Adónde va el foco al cerrar un diálogo del operador (spec 155, RNF-15.155.5): al primero de la lista que esté en pantalla y
// habilitado; si ninguno, al último, que es el título de la sección y siempre lo acepta. Con objetos simulados, sin DOM.

type Opciones = { conectado?: boolean; visible?: boolean; deshabilitado?: boolean };
const enfocable = (nombre: string, { conectado = true, visible = true, deshabilitado }: Opciones = {}) => ({
  nombre,
  isConnected: conectado,
  checkVisibility: () => visible,
  focus: vi.fn(),
  ...(deshabilitado === undefined ? {} : { disabled: deshabilitado }),
});

describe('destinoDelFoco (RNF-15.155.5)', () => {
  it('el primero que está en pantalla y habilitado', () => {
    const boton = enfocable('Bloquear cliente', { deshabilitado: false });

    expect(destinoDelFoco([boton, enfocable('título')])).toBe(boton);
  });

  it('salta los que ya no están en la página, los ocultos y los deshabilitados', () => {
    const quitado = enfocable('Levantar', { conectado: false });
    const oculto = enfocable('Reintentar', { visible: false });
    const deshabilitado = enfocable('Bloquear cliente', { deshabilitado: true });
    const titulo = enfocable('Bloquear al cliente');
    const sobra = enfocable('otro');

    expect(destinoDelFoco([quitado, oculto, deshabilitado, titulo, sobra])).toBe(titulo);
  });

  it('salta los que no existen (una referencia vacía)', () => {
    const titulo = enfocable('título');

    expect(destinoDelFoco([null, undefined, titulo])).toBe(titulo);
  });

  it('si todos fallan, el último: el título, aunque no se pueda comprobar', () => {
    const titulo = enfocable('título', { visible: false });

    expect(destinoDelFoco([enfocable('a', { conectado: false }), enfocable('b', { deshabilitado: true }), titulo])).toBe(titulo);
    expect(destinoDelFoco([enfocable('a', { deshabilitado: true }), null])).toBeUndefined();
  });

  it('sin candidatos, ninguno', () => {
    expect(destinoDelFoco([])).toBeUndefined();
  });

  it('no mueve el foco: solo lo elige', () => {
    const boton = enfocable('botón');

    destinoDelFoco([boton]);

    expect(boton.focus).not.toHaveBeenCalled();
  });
});
