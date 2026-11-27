import { describe, expect, it } from 'vitest';
import { limpiarSecretos, secretosDeConfig } from '../../src/logs.js';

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
