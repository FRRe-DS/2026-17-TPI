import { afterEach, describe, expect, it } from 'vitest';
import { crearEntorno } from '../../entorno-real/entorno.js';
import * as frontKeycloak from '../../front-keycloak/entorno.js';

// El entorno real parametrizable (spec 120, T1, RNF-07.120.3, RNF-07.120.4, RNF-19.120.1).
const ENTREGA = crearEntorno({ proyecto: 'm2-entrega', puertos: { panel: 38083, keycloak: 38080, m2: 38082 }, keycloak: 'propio' });

describe('crearEntorno', () => {
  afterEach(() => { delete process.env.M2_SECRETO_SERVICIO_PRUEBA; });

  it('deriva el origen, el realm y las variables de compose de los puertos del entorno', () => {
    expect(ENTREGA.origen).toBe('http://localhost:38083');
    expect(ENTREGA.realm).toBe('http://localhost:38080/realms/ds-2026-realm');
    const env = ENTREGA.env();
    expect(env).toMatchObject({ COMPOSE_PROFILES: 'front,keycloak', PANEL_PUERTO: '38083', KEYCLOAK_PUERTO: '38080',
      M2_PUERTO: '38082', M2_MODO_TOKENS: 'jwks', M2_EMISOR_TOKENS: 'http://localhost:38080/realms/ds-2026-realm' });
    // Los centinelas comprueban que el panel de la imagen no hereda la base ni el control del M6 simulado.
    expect(env.PANEL_URL_BD).toMatch(/^centinela-/);
    expect(env.PANEL_URL_M6_CONTROL).toMatch(/^centinela-/);
  });

  it('describirFalla tapa los secretos del entorno y nombra su proyecto, con otros puertos', () => {
    process.env.M2_SECRETO_SERVICIO_PRUEBA = 'secreto-del-entorno-de-entrega';
    const mensaje = ENTREGA.describirFalla({ stderr: [
      'port 38083 is already allocated',
      `M2_SECRETO_SERVICIO_PRUEBA=${process.env.M2_SECRETO_SERVICIO_PRUEBA}`,
      `PANEL_URL_BD=${ENTREGA.env().PANEL_URL_BD}`,
      'http://admin:clave-admin@localhost:38080/admin',
      'Bearer eyJhbGciOi.eyJzdWIiOi.firma',
    ].join('\n') });
    expect(mensaje).toContain('m2-entrega');
    expect(mensaje).toContain('port 38083 is already allocated');
    for (const secreto of ['secreto-del-entorno-de-entrega', 'centinela-base-no-heredar', 'clave-admin', 'eyJhbGciOi.eyJzdWIiOi.firma']) {
      expect(mensaje).not.toContain(secreto);
    }
  });

  it('front-keycloak sigue con su proyecto, sus puertos y sus exportaciones de siempre', () => {
    expect(frontKeycloak.PROYECTO).toBe('m2-front-keycloak');
    expect(frontKeycloak.ORIGEN).toBe('http://localhost:28083');
    expect(frontKeycloak.REALM).toBe('http://localhost:28080/realms/ds-2026-realm');
    expect(frontKeycloak.envFront()).toMatchObject({ PANEL_PUERTO: '28083', KEYCLOAK_PUERTO: '28080', M2_PUERTO: '28082' });
    expect(frontKeycloak.ENTORNO.vidaDelAccesoS).toBe(40);
    expect(typeof frontKeycloak.compose).toBe('function');
    expect(typeof frontKeycloak.docker).toBe('function');
    expect(frontKeycloak.describirFallaDocker({ stderr: 'x' })).toContain('m2-front-keycloak');
  });
});
