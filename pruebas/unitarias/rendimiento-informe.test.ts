import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  META_P95_MS,
  informeMarkdown,
  leerCorrida,
  ocultar,
  veredicto,
  type Condiciones,
  type Corrida,
} from '../../scripts/rendimiento/informe.mjs';

// Spec 189: de un resumen de k6 a los números de la corrida (RNF-16.189.4, RNF-16.189.5) y el veredicto contra la meta
// (RNF-16.189.1, RNF-16.189.6, RNF-16.189.7).

type Opciones = { consultas?: number; porSegundo?: number; p50?: number; p95?: number; p99?: number; max?: number; errores?: Record<string, number>; total?: number };

const POR_DEFECTO = { consultas: 30000, porSegundo: 500, p50: 12, p95: 40, p99: 80, max: 300 };

const contador = (count: number) => ({ type: 'counter', contains: 'default', values: { count, rate: count / 60 }, thresholds: { 'count>=0': { ok: true } } });

// Un contador por código: los vigilados que no tuvieron errores aparecen igual, con 0; después, los pedidos.
function erroresPorCodigo(errores: Record<string, number>): Record<string, unknown> {
  const metricas: Record<string, unknown> = { 'errores{codigo:0}': contador(0), 'errores{codigo:200}': contador(0), 'errores{codigo:500}': contador(0) };
  for (const [codigo, cantidad] of Object.entries(errores)) metricas[`errores{codigo:${codigo}}`] = contador(cantidad);
  return metricas;
}

// Un resumen con la forma del que escribe `handleSummary` de k6 2.4.0: cada submétrica con su nombre y sus tags entre llaves.
// `total` permite un total de errores que no coincida con los códigos.
function resumenK6(opciones: Opciones = {}) {
  const { consultas, porSegundo, p50, p95, p99, max } = { ...POR_DEFECTO, ...opciones };
  const errores = opciones.errores ?? {};
  const metricas: Record<string, unknown> = {
    'http_req_duration{consulta:estado-cuenta}': { type: 'trend', contains: 'time', values: { med: p50, 'p(95)': p95, 'p(99)': p99, max }, thresholds: { 'max>=0': { ok: true } } },
    'http_reqs{consulta:estado-cuenta}': { type: 'counter', contains: 'default', values: { count: consultas, rate: porSegundo } },
    errores: contador(opciones.total ?? Object.values(errores).reduce((a, b) => a + b, 0)),
    ...erroresPorCodigo(errores),
  };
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

// El secreto de desarrollo de grupo-13 en el realm del repositorio: el que usa la medición.
const realm = JSON.parse(readFileSync(new URL('../../keycloak/ds-2026-realm-realm.json', import.meta.url), 'utf8')) as {
  clients: { clientId: string; secret?: string }[];
};
const SECRETO = realm.clients.find((c) => c.clientId === 'grupo-13')?.secret ?? '';
const JWT = 'eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJncnVwby0xMyJ9.c2lnbmF0dXJhLWRlLXBydWViYQ';
const FORMA_JWT = /eyJ[A-Za-z0-9_-]{10,}/;

const condiciones: Condiciones = {
  fecha: '2026-12-01T17:00:00.000Z',
  commit: 'abc1234',
  cambiosSinCommitear: false,
  procesador: 'AMD Ryzen 7 5800H with Radeon Graphics',
  nucleos: 16,
  memoriaBytes: 16 * 1024 ** 3,
  sistema: 'Linux 7.2.15-76070215-generic',
  node: 'v24.15.0',
  docker: '29.1.0',
  k6: 'k6 v2.4.0 (commit/dd9395906d, go1.27.3, linux/amd64)',
};

describe('informeMarkdown (RNF-16.189.5, RNF-16.189.7, RNF-20.189.1)', () => {
  const conCache = corrida({ consultas: 31234, porSegundo: 520.5, p50: 11.24, p95: 48.66, p99: 90.1, max: 412.3 });
  const sinCache = corrida({ consultas: 20000, porSegundo: 333.3, p50: 30, p95: 150, p99: 260, max: 900, errores: { 0: 1, 503: 2 } });
  const cumplida = informeMarkdown({ conCache, sinCache, condiciones, veredicto: veredicto({ conCache, sinCache }) });

  it('dice la meta y de dónde sale', () => {
    expect(cumplida).toContain('200 ms');
    expect(cumplida).toContain('2 s');
    expect(cumplida).toContain('FRRe-DS/2026-13-TPI');
    expect(cumplida).toContain('grupo-13');
  });

  it('trae la tabla con y sin caché, con consultas, consultas por segundo, percentiles y máximo', () => {
    expect(cumplida).toMatch(/\| *Consultas *\| *31234 *\| *20000 *\|/);
    expect(cumplida).toMatch(/\| *Consultas por segundo *\| *520\.5 *\| *333\.3 *\|/);
    expect(cumplida).toMatch(/\| *p50 \(ms\) *\| *11\.2 *\| *30 *\|/);
    expect(cumplida).toMatch(/\| *p95 \(ms\) *\| *48\.7 *\| *150 *\|/);
    expect(cumplida).toMatch(/\| *p99 \(ms\) *\| *90\.1 *\| *260 *\|/);
    expect(cumplida).toMatch(/\| *Máximo \(ms\) *\| *412\.3 *\| *900 *\|/);
    expect(cumplida).toMatch(/\| *Errores *\| *0 *\| *3 *\|/);
  });

  it('detalla los errores por código, con 0 como «sin respuesta»', () => {
    expect(cumplida).toContain('Con caché: ninguno.');
    expect(cumplida).toContain('Sin caché: 1 sin respuesta (0), 2 con 503.');
  });

  it('dice «Meta cumplida» cuando se cumple', () => {
    expect(cumplida).toContain('**Meta cumplida**');
    expect(cumplida).not.toContain('Meta no cumplida');
  });

  it('dice «Meta no cumplida» y por qué cuando no se cumple', () => {
    const mala = corrida({ p95: 230, errores: { 401: 2 } });
    const texto = informeMarkdown({ conCache: mala, sinCache, condiciones, veredicto: veredicto({ conCache: mala }) });
    expect(texto).toContain('**Meta no cumplida**');
    expect(texto).toContain('p95 de 230 ms, por encima de 200 ms');
    expect(texto).toContain('2 errores');
    expect(texto).toContain('Con caché: 2 con 401.');
  });

  it('registra las condiciones: fecha, commit, máquina y versiones', () => {
    for (const dato of ['2026-12-01', 'abc1234', 'AMD Ryzen 7 5800H with Radeon Graphics', '16 núcleos', '16 GiB', 'Linux 7.2.15-76070215-generic', 'v24.15.0', '29.1.0', 'k6 v2.4.0']) {
      expect(cumplida).toContain(dato);
    }
    expect(cumplida).toContain('50 usuarios virtuales');
    expect(cumplida).toContain('60 s');
    expect(cumplida).toContain('1000 clientes');
  });

  it('avisa si el árbol tenía cambios sin commitear', () => {
    expect(cumplida).not.toContain('cambios sin commitear');
    const texto = informeMarkdown({ conCache, sinCache, condiciones: { ...condiciones, cambiosSinCommitear: true }, veredicto: veredicto({ conCache }) });
    expect(texto).toContain('abc1234 con cambios sin commitear');
  });

  it('dice cómo repetirla', () => {
    expect(cumplida).toContain('npm run rendimiento:estado-cuenta');
    expect(cumplida).toContain('docs/probar-m2.md');
  });

  it('no contiene el secreto de grupo-13 ni nada con forma de JWT (RNF-19.189.1)', () => {
    expect(SECRETO).not.toBe('');
    expect(cumplida).not.toContain(SECRETO);
    expect(cumplida).not.toMatch(FORMA_JWT);
  });
});

describe('ocultar (RNF-19.189.1)', () => {
  it('reemplaza por [oculto] la línea que contiene el secreto', () => {
    const salida = ocultar(`arranca\nclient_secret=${SECRETO}&grant_type=client_credentials\ntermina`, [SECRETO]);
    expect(salida).toBe('arranca\n[oculto]\ntermina');
  });

  it('reemplaza por [oculto] la línea que contiene un JWT, aunque esté cortado', () => {
    expect(ocultar(`Authorization: Bearer ${JWT}`, [])).toBe('[oculto]');
    expect(ocultar(`token=${JWT.slice(0, 20)}…`, [])).toBe('[oculto]');
  });

  it('deja intactas las demás líneas y no tiene en cuenta secretos vacíos', () => {
    expect(ocultar('m2-rendimiento-m2-1  Healthy\nlisto', ['', undefined])).toBe('m2-rendimiento-m2-1  Healthy\nlisto');
  });

  it('nada de lo filtrado conserva el secreto ni un JWT', () => {
    const salida = ocultar([SECRETO, JWT, `x${SECRETO}y`, 'normal'].join('\n'), [SECRETO]);
    expect(salida).not.toContain(SECRETO);
    expect(salida).not.toMatch(FORMA_JWT);
    expect(salida.split('\n')).toEqual(['[oculto]', '[oculto]', '[oculto]', 'normal']);
  });
});
