import { describe, expect, it } from 'vitest';
import { META_P95_MS, leerCorrida, veredicto, type Corrida } from '../../scripts/rendimiento/informe.mjs';

// Spec 189: de un resumen de k6 a los números de la corrida (RNF-16.189.4, RNF-16.189.5) y el veredicto contra la meta
// (RNF-16.189.1, RNF-16.189.6, RNF-16.189.7).

type Opciones = { consultas?: number; porSegundo?: number; p50?: number; p95?: number; p99?: number; max?: number; errores?: Record<string, number>; total?: number };

// Un resumen con la forma del que escribe `handleSummary` de k6 2.4.0: cada submétrica con su nombre y sus tags entre llaves.
function resumenK6({ consultas = 30000, porSegundo = 500, p50 = 12, p95 = 40, p99 = 80, max = 300, errores = {}, total }: Opciones = {}) {
  const contador = (count: number) => ({ type: 'counter', contains: 'default', values: { count, rate: count / 60 }, thresholds: { 'count>=0': { ok: true } } });
  const metricas: Record<string, unknown> = {
    'http_req_duration{consulta:estado-cuenta}': { type: 'trend', contains: 'time', values: { med: p50, 'p(95)': p95, 'p(99)': p99, max }, thresholds: { 'max>=0': { ok: true } } },
    'http_reqs{consulta:estado-cuenta}': { type: 'counter', contains: 'default', values: { count: consultas, rate: porSegundo } },
    errores: contador(total ?? Object.values(errores).reduce((a, b) => a + b, 0)),
    // Todos los códigos vigilados aparecen, también con 0.
    'errores{codigo:0}': contador(0),
    'errores{codigo:200}': contador(0),
    'errores{codigo:500}': contador(0),
  };
  for (const [codigo, cantidad] of Object.entries(errores)) metricas[`errores{codigo:${codigo}}`] = contador(cantidad);
  return { metrics: metricas, state: { testRunDurationMs: 60000 }, options: {}, root_group: {} };
}

const corrida = (opciones: Opciones = {}): Corrida => leerCorrida(resumenK6(opciones));

describe('leerCorrida (RNF-16.189.4, RNF-16.189.5)', () => {
  it('saca consultas, consultas por segundo, p50, p95, p99 y máximo', () => {
    expect(corrida({ consultas: 31234, porSegundo: 520.5, p50: 11.2, p95: 48.7, p99: 90.1, max: 412.3 })).toEqual({
      consultas: 31234,
      porSegundo: 520.5,
      p50: 11.2,
      p95: 48.7,
      p99: 90.1,
      max: 412.3,
      errores: {},
    });
  });

  it('cuenta los errores por código y omite los códigos en 0', () => {
    expect(corrida({ errores: { 0: 3, 401: 2, 500: 1 } }).errores).toEqual({ 0: 3, 401: 2, 500: 1 });
  });

  it('conserva cada código por separado, también los no habituales', () => {
    expect(corrida({ errores: { 418: 4, 507: 1, 503: 2 } }).errores).toEqual({ 418: 4, 503: 2, 507: 1 });
  });

  it('falla si los códigos no suman el total de errores (resumen incompleto)', () => {
    expect(() => corrida({ errores: { 500: 1 }, total: 3 })).toThrow(/no suman/);
  });

  it('falla si falta una métrica de la consulta medida', () => {
    const resumen = resumenK6();
    delete (resumen.metrics as Record<string, unknown>)['http_req_duration{consulta:estado-cuenta}'];
    expect(() => leerCorrida(resumen)).toThrow(/http_req_duration\{consulta:estado-cuenta\}/);
  });

  it('falla si no hubo ninguna consulta', () => {
    expect(() => corrida({ consultas: 0 })).toThrow(/ninguna consulta/);
  });
});

describe('veredicto (RNF-16.189.1, RNF-16.189.6, RNF-16.189.7)', () => {
  it('la meta es p95 de 200 ms', () => {
    expect(META_P95_MS).toBe(200);
  });

  it('cumple con p95 en 200 ms y 0 errores', () => {
    expect(veredicto({ conCache: corrida({ p95: 200 }) })).toEqual({ cumple: true, motivos: [] });
  });

  it('no cumple con p95 en 201 ms', () => {
    const resultado = veredicto({ conCache: corrida({ p95: 201 }) });
    expect(resultado.cumple).toBe(false);
    expect(resultado.motivos).toEqual(['p95 de 201 ms, por encima de 200 ms']);
  });

  it('no cumple con un solo error', () => {
    const resultado = veredicto({ conCache: corrida({ p95: 20, errores: { 500: 1 } }) });
    expect(resultado.cumple).toBe(false);
    expect(resultado.motivos).toEqual(['1 error']);
  });

  it('nombra los dos motivos cuando fallan los dos', () => {
    expect(veredicto({ conCache: corrida({ p95: 250, errores: { 0: 2, 401: 3 } }) }).motivos).toEqual(['p95 de 250 ms, por encima de 200 ms', '5 errores']);
  });

  it('ignora la corrida sin caché', () => {
    const sinCache = corrida({ p95: 5000, errores: { 500: 40 } });
    expect(veredicto({ conCache: corrida({ p95: 30 }), sinCache })).toEqual({ cumple: true, motivos: [] });
  });
});
