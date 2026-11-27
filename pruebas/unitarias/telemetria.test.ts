import { describe, expect, it } from 'vitest';
import { limpiarSecretos, secretosDeConfig } from '../../src/logs.js';
import { inicializarTelemetria, obtenerMetricasModulo } from '../../src/telemetria.js';

describe('telemetría: privacidad de credenciales OTLP (spec 133, RNF-19)', () => {
  it('secretosDeConfig incluye la cabecera OTLP y el token para ocultarlos en logs', () => {
    const token = 'glc_token_secreto_123456';
    const cabecera = `Authorization=Basic ${token}`;
    const secretos = secretosDeConfig({
      claveTokens: 'clave-de-prueba-de-32-caracteres!',
      urlBd: 'postgres://m2:pass@bd:5432/m2',
      otelHeaders: cabecera,
    });

    expect(limpiarSecretos(`Error enviando con ${cabecera}`, secretos)).toBe('Error enviando con [oculto]');
    expect(limpiarSecretos(`Token ${token} filtrado`, secretos)).toBe('Token [oculto] filtrado');
  });
});

describe('inicializarTelemetria (spec 133, RNF-16.2)', () => {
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
