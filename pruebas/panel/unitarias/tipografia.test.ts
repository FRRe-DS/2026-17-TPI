import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// La tipografía propia del panel (spec 119, RNF-15.119.3, RNF-15.119.6): Inter, servida por el propio panel, con su licencia en el
// repositorio y la pila del sistema detrás por si no carga.
const CARPETA = new URL('../../../panel/cliente/src/tipografia/', import.meta.url);
const FUENTE = new URL('inter-latin-wght-normal.woff2', CARPETA);
const LEEME = readFileSync(new URL('LEEME.md', CARPETA), 'utf8');
const TIPOGRAFIA_CSS = readFileSync(new URL('../../../panel/cliente/src/estilos/tipografia.css', import.meta.url), 'utf8');
const VARIABLES_CSS = readFileSync(new URL('../../../panel/cliente/src/estilos/variables.css', import.meta.url), 'utf8');

describe('el archivo de la fuente (RNF-15.119.3)', () => {
  it('es el que dice LEEME.md: su sha256 coincide', () => {
    const anotado = /sha256[^0-9a-f]*([0-9a-f]{64})/i.exec(LEEME);
    expect(anotado, 'LEEME.md tiene que anotar el sha256').not.toBeNull();

    const calculado = createHash('sha256').update(readFileSync(FUENTE)).digest('hex');

    expect(calculado).toBe(anotado![1]);
  });

  it('LEEME.md dice de qué paquete y versión salió', () => {
    expect(LEEME).toContain('@fontsource-variable/inter');
    expect(LEEME).toContain('5.3.0');
  });

  it('la licencia OFL está al lado', () => {
    expect(existsSync(new URL('OFL.txt', CARPETA))).toBe(true);
    expect(readFileSync(new URL('OFL.txt', CARPETA), 'utf8')).toContain('SIL Open Font License, Version 1.1');
  });
});

describe('la declaración de la fuente (RNF-15.119.3, RNF-15.119.6)', () => {
  it('tipografia.css declara «Inter M2» con el archivo del panel, todos los pesos y font-display: swap', () => {
    expect(TIPOGRAFIA_CSS).toMatch(/@font-face\s*\{/);
    expect(TIPOGRAFIA_CSS).toMatch(/font-family:\s*'Inter M2'/);
    expect(TIPOGRAFIA_CSS).toMatch(/src:\s*url\(\.\.\/tipografia\/inter-latin-wght-normal\.woff2\)\s*format\('woff2'\)/);
    expect(TIPOGRAFIA_CSS).toMatch(/font-weight:\s*100 900/);
    expect(TIPOGRAFIA_CSS).toMatch(/font-display:\s*swap/);
  });

  it('no trae nada de afuera: la única dirección es la del archivo del panel', () => {
    const direcciones = [...TIPOGRAFIA_CSS.matchAll(/url\(([^)]*)\)/g)].map((m) => m[1]);

    expect(direcciones).toEqual(['../tipografia/inter-latin-wght-normal.woff2']);
    expect(TIPOGRAFIA_CSS).not.toMatch(/@import|https?:/i);
  });

  it('--sans empieza por «Inter M2» y sigue con la pila del sistema, por si la fuente no carga', () => {
    const sans = /--sans:\s*([^;]+);/.exec(VARIABLES_CSS)?.[1];

    expect(sans).toMatch(/^'Inter M2',\s*system-ui,/);
    expect(sans).toMatch(/sans-serif$/);
  });
});
