import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BLOQUEADOS, CANTIDAD_CLIENTES, generarDatos } from '../../scripts/rendimiento/datos.mjs';

// Spec 189, RNF-16.189.2: 1000 clientes con perfil, un 20 % con un bloqueo vigente, cargados en la base de M2 en una sola transacción.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// La restricción del teléfono, leída de la migración: si la base la cambia, esta prueba lo nota.
const migracion = readFileSync(new URL('../../migraciones/1792723535129_perfil-bloqueos.sql', import.meta.url), 'utf8');
const restriccion = /clientes_telefono_e164 CHECK \(telefono ~ '([^']+)'\)/.exec(migracion);
if (!restriccion) throw new Error('No se encontró la restricción clientes_telefono_e164 en la migración');
const TELEFONO_VALIDO = new RegExp(restriccion[1]);

const filasDe = (sql: string, tabla: string): string[][] => {
  const bloque = new RegExp(`INSERT INTO ${tabla} \\([^)]*\\) VALUES\\n([\\s\\S]*?);`).exec(sql);
  if (!bloque) return [];
  return bloque[1].split(',\n').map((fila) => [...fila.matchAll(/'((?:[^']|'')*)'/g)].map((m) => m[1]));
};

describe('generarDatos (RNF-16.189.2)', () => {
  const datos = generarDatos();

  it('genera 1000 clienteId únicos con forma de UUID', () => {
    expect(CANTIDAD_CLIENTES).toBe(1000);
    expect(datos.clientes).toHaveLength(1000);
    expect(new Set(datos.clientes).size).toBe(1000);
    for (const id of datos.clientes) expect(id).toMatch(UUID);
  });

  it('bloquea a 200, todos de la lista y sin repetir', () => {
    expect(BLOQUEADOS).toBe(200);
    expect(datos.bloqueados).toHaveLength(200);
    expect(new Set(datos.bloqueados).size).toBe(200);
    const clientes = new Set(datos.clientes);
    for (const id of datos.bloqueados) expect(clientes.has(id)).toBe(true);
  });

  it('el SQL es una sola transacción', () => {
    expect(datos.sql.trimStart().startsWith('BEGIN;')).toBe(true);
    expect(datos.sql.trimEnd().endsWith('COMMIT;')).toBe(true);
    expect(datos.sql.match(/BEGIN;/g)).toHaveLength(1);
    expect(datos.sql.match(/COMMIT;/g)).toHaveLength(1);
  });

  it('inserta los 1000 perfiles con teléfonos que cumplen la restricción de la base', () => {
    const filas = filasDe(datos.sql, 'clientes');
    expect(filas).toHaveLength(1000);
    expect(filas.map(([id]) => id).sort()).toEqual([...datos.clientes].sort());
    for (const [, nombre, apellido, telefono] of filas) {
      expect(nombre).not.toBe('');
      expect(apellido).not.toBe('');
      expect(telefono).toMatch(TELEFONO_VALIDO);
    }
    expect(new Set(filas.map(([, , , telefono]) => telefono)).size).toBe(1000);
  });

  it('inserta los 200 bloqueos vigentes (sin hasta ni levantamiento) de los clientes bloqueados', () => {
    const filas = filasDe(datos.sql, 'bloqueos_cliente');
    expect(filas).toHaveLength(200);
    expect(new Set(filas.map(([bloqueoId]) => bloqueoId)).size).toBe(200);
    for (const [bloqueoId, , motivo, creadoPor] of filas) {
      expect(bloqueoId).toMatch(UUID);
      expect(motivo).toBe('Medición de rendimiento (spec 189)');
      expect(creadoPor).toBe('rendimiento');
    }
    expect(filas.map(([, clienteId]) => clienteId).sort()).toEqual([...datos.bloqueados].sort());
    expect(datos.sql).not.toMatch(/hasta|levantado/);
  });

  it('cada corrida genera clientes distintos', () => {
    const otra = generarDatos();
    expect(otra.clientes.filter((id) => datos.clientes.includes(id))).toEqual([]);
  });
});
