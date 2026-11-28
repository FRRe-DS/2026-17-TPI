import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.restoreAllMocks();
  vi.doUnmock('../../src/arranque.js');
  vi.doUnmock('../../src/telemetria.js');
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
