import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.restoreAllMocks();
  vi.doUnmock('../../src/arranque.js');
  vi.doUnmock('../../src/telemetria.js');
  vi.doUnmock('node:module');
  vi.doUnmock('@opentelemetry/sdk-node');
});

it('valida el endpoint y registra el hook antes de crear el SDK', async () => {
  vi.resetModules();
  const pasos: string[] = [];
  const modulo = await vi.importActual<typeof import('node:module')>('node:module');
  vi.doMock('node:module', () => ({ ...modulo, register: () => { pasos.push('hook'); } }));
  vi.doMock('@opentelemetry/sdk-node', () => ({ NodeSDK: class {
    constructor() { pasos.push('sdk'); }
    start() { pasos.push('inicio'); }
    async shutdown() {}
  } }));
  const { inicializarTelemetria } = await import('../../src/telemetria.js');
  expect(() => inicializarTelemetria({ OTEL_EXPORTER_OTLP_ENDPOINT: 'ftp://invalido' })).toThrow('OTEL_EXPORTER_OTLP_ENDPOINT');
  expect(inicializarTelemetria({})).toBeUndefined();
  expect(pasos).toEqual([]);
  const cerrar = inicializarTelemetria({ OTEL_EXPORTER_OTLP_ENDPOINT: 'http://localhost:4318' });
  expect(pasos).toEqual(['hook', 'sdk', 'inicio']);
  await cerrar?.();
});

it('inicia la telemetría antes de cargar los servicios de la aplicación', async () => {
  vi.resetModules();
  let iniciada = false;
  let iniciadaAlCargar = false;
  vi.spyOn(process, 'on').mockImplementation(() => process);
  vi.doMock('../../src/telemetria.js', () => ({
    inicializarTelemetria: () => { iniciada = true; },
  }));
  vi.doMock('../../src/arranque.js', () => {
    iniciadaAlCargar = iniciada;
    return { arrancar: async () => undefined };
  });

  await import('../../src/servidor.js');
  expect(iniciadaAlCargar).toBe(true);
});
