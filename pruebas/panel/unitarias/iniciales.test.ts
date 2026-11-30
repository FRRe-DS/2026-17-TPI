import { describe, expect, it } from 'vitest';
import { iniciales } from '../../../panel/cliente/src/logica/iniciales.js';

// Las iniciales del círculo del encabezado (spec 119, RNF-15.119.7): la primera letra del nombre y la del apellido, en mayúsculas.
describe('iniciales', () => {
  it('la primera letra de cada uno, en mayúsculas', () => {
    expect(iniciales('Ana', 'Gómez')).toBe('AG');
    expect(iniciales('ana', 'gómez')).toBe('AG');
  });

  it('respeta las tildes y la ñ', () => {
    expect(iniciales('Ángela', 'Ñúñez')).toBe('ÁÑ');
    expect(iniciales('élida', 'ñandú')).toBe('ÉÑ');
    expect(iniciales('Úrsula', 'Íñiguez')).toBe('ÚÍ');
  });

  it('una tilde escrita aparte (forma descompuesta) queda en la misma letra', () => {
    expect(iniciales('Ángela', 'Ñuñez')).toBe('ÁÑ');
  });

  it('con el apellido vacío, solo la del nombre', () => {
    expect(iniciales('Ana', '')).toBe('A');
    expect(iniciales('Ana', '   ')).toBe('A');
  });

  it('ignora los espacios de los costados', () => {
    expect(iniciales('  ana ', ' gómez')).toBe('AG');
  });

  it('sin nombre ni apellido, nada', () => {
    expect(iniciales('', '')).toBe('');
  });

  it('un nombre compuesto da una sola letra: la del primero', () => {
    expect(iniciales('María José', 'de la Fuente')).toBe('MD');
  });
});
