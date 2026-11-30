import { describe, expect, it, vi } from 'vitest';
import { limpiarSecretos, secretosDeConfig } from '../../src/logs.js';
import { cerrarConLimite, inicializarTelemetria, obtenerMetricasModulo } from '../../src/telemetria.js';

describe('telemetría: privacidad de credenciales OTLP (spec 133, RNF-19)', () => {
  it('secretosDeConfig incluye la cabecera OTLP y el token para ocultarlos en logs', () => {
    const token = 'glc_token_secreto_123456';
    const cabecera = `Authorization=Basic%20${token}`;
    const secretos = secretosDeConfig({
      claveTokens: 'clave-de-prueba-de-32-caracteres!',
      urlBd: 'postgres://m2:pass@bd:5432/m2',
      otelHeaders: cabecera,
    });

    expect(limpiarSecretos(`Error enviando con ${cabecera}`, secretos)).toBe('Error enviando con [oculto]');
    expect(limpiarSecretos(`Basic%20${token}`, secretos)).toBe('[oculto]');
    expect(limpiarSecretos(`Basic ${token}`, secretos)).toBe('[oculto]');
    expect(limpiarSecretos(`Token ${token} filtrado`, secretos)).toBe('Token [oculto] filtrado');
    expect(limpiarSecretos('Authorization', secretos)).toBe('Authorization');
  });

  it('conserva los valores cortos de encabezados OTLP que coinciden con texto del log', () => {
    const secretos = secretosDeConfig({
      claveTokens: 'clave-de-prueba-de-32-caracteres!',
      urlBd: 'postgres://m2:pass@bd:5432/m2',
      otelHeaders: 'X-Scope-OrgID=1,x-sampling=true,Authorization=Basic%20dXNlcjpwYXNz',
    });
    const linea = '{"msg":"solicitud","url":"/api/v1/clientes/1","status":201,"activo":true}';

    expect(limpiarSecretos(linea, secretos)).toBe(linea);
  });
});

it('configura ambos exportadores con un límite de 800 ms', async () => {
  vi.resetModules();
  const opciones: unknown[] = [];
  let propagadores: string | undefined;
  vi.doMock('@opentelemetry/exporter-metrics-otlp-http', () => ({ OTLPMetricExporter: class {
    constructor(opcion: unknown) { opciones.push(opcion); }
  } }));
  vi.doMock('@opentelemetry/exporter-trace-otlp-http', () => ({ OTLPTraceExporter: class {
    constructor(opcion: unknown) { opciones.push(opcion); }
  } }));
  vi.doMock('@opentelemetry/sdk-node', () => ({ NodeSDK: class {
    start() { propagadores = process.env.OTEL_PROPAGATORS; }
    async shutdown() {}
  } }));
  try {
    const modulo = await import('../../src/telemetria.js');
    const cerrar = modulo.inicializarTelemetria({ OTEL_EXPORTER_OTLP_ENDPOINT: 'http://localhost:4318' });
    expect(opciones).toEqual([{ timeoutMillis: 800 }, { timeoutMillis: 800 }]);
    expect(propagadores).toBe('tracecontext');
    await cerrar?.();
  } finally {
    vi.doUnmock('@opentelemetry/exporter-metrics-otlp-http');
    vi.doUnmock('@opentelemetry/exporter-trace-otlp-http');
    vi.doUnmock('@opentelemetry/sdk-node');
  }
});

it('espera el cierre de telemetría antes de salir', async () => {
  vi.resetModules();
  let resolver!: () => void;
  const cierre = new Promise<void>(resolve => { resolver = resolve; });
  const salirProceso = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);
  vi.spyOn(process, 'on').mockImplementation(() => process);
  vi.doMock('../../src/telemetria.js', () => ({ inicializarTelemetria: () => () => cierre }));
  vi.doMock('../../src/arranque.js', () => ({ arrancar: async (_env: unknown, salir: (codigo: number) => void) => { salir(0); } }));
  try {
    await import('../../src/servidor.js');
    expect(salirProceso).not.toHaveBeenCalled();
    resolver();
    await cierre;
    await vi.waitFor(() => expect(salirProceso).toHaveBeenCalledExactlyOnceWith(0));
  } finally {
    vi.restoreAllMocks();
    vi.doUnmock('../../src/telemetria.js');
    vi.doUnmock('../../src/arranque.js');
  }
});

describe('inicializarTelemetria (spec 133, RNF-16.2)', () => {
  it('rechaza endpoint inválido antes del SDK sin revelar el valor', () => {
    expect(() => inicializarTelemetria({ OTEL_EXPORTER_OTLP_ENDPOINT: 'ftp://secreto@destino' }))
      .toThrow('OTEL_EXPORTER_OTLP_ENDPOINT: URL HTTP(S) sin credenciales requerida');
  });
  it('limita el cierre a 1000 ms aunque el SDK no termine', async () => {
    vi.useFakeTimers();
    try {
      let termino = false;
      const cierre = cerrarConLimite(() => new Promise<void>(() => {})).then(() => { termino = true; });
      await vi.advanceTimersByTimeAsync(999);
      expect(termino).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await cierre;
      expect(termino).toBe(true);
      expect(vi.getTimerCount()).toBe(0);
    } finally { vi.useRealTimers(); }
  });
  it('sin OTEL_EXPORTER_OTLP_ENDPOINT no inicializa SDK remoto y devuelve undefined', () => {
    expect(inicializarTelemetria({})).toBeUndefined();
    expect(inicializarTelemetria({ OTEL_EXPORTER_OTLP_ENDPOINT: '   ' })).toBeUndefined();
  });

  it('obtenerMetricasModulo devuelve los tres contadores en modo no-op sin SDK activo', () => {
    const metricas = obtenerMetricasModulo();
    expect(() => {
      metricas.bloqueosCreados.add(1, { resultado: 'creado' });
      metricas.consultasEstadoCuenta.add(1, { resultado: 'exitosa' });
      metricas.calificacionesRegistradas.add(1, { resultado: 'creada' });
    }).not.toThrow();
  });
});


it('registra el cierre y distingue si vence el plazo', async () => {
  const salida = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
  try {
    await cerrarConLimite(async () => undefined);
    expect(JSON.parse(String(salida.mock.calls.at(-1)?.[0])).msg).toBe('Telemetria OTLP detenida');
    vi.useFakeTimers();
    const cierre = cerrarConLimite(() => new Promise<void>(() => {}));
    await vi.advanceTimersByTimeAsync(1000);
    await cierre;
    expect(JSON.parse(String(salida.mock.calls.at(-1)?.[0])).msg).toBe('Plazo de cierre de telemetria agotado');
  } finally { vi.useRealTimers(); salida.mockRestore(); }
});
