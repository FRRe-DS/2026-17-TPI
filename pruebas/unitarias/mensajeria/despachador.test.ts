import { describe, expect, it } from 'vitest';
import { esperaTrasFallo } from '../../../src/mensajeria/despachador.js';

// Spec 176 (RNF-09.176.2): la espera entre reintentos crece en cada fallo hasta el tope y se queda ahí.
describe('esperaTrasFallo', () => {
  it('da 1, 2, 4 y 8 segundos en los primeros fallos', () => {
    expect([1, 2, 3, 4].map((fallos) => esperaTrasFallo(fallos, 60))).toEqual([1, 2, 4, 8]);
  });

  it('llega al tope y se queda ahí', () => {
    expect([6, 7, 8, 50, 1000].map((fallos) => esperaTrasFallo(fallos, 60))).toEqual([32, 60, 60, 60, 60]);
  });

  it('con un tope chico, el tope manda desde el principio', () => {
    expect([1, 2, 3].map((fallos) => esperaTrasFallo(fallos, 1))).toEqual([1, 1, 1]);
  });

  it('sin fallos no espera', () => {
    expect(esperaTrasFallo(0, 60)).toBe(0);
  });
});
