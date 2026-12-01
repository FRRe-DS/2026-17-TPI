import { describe, expect, it } from 'vitest';
import {
  cargarConfig,
  cargarConfigTokens,
  type Entorno,
  type ErrorConfig,
  type ResultadoConfig,
} from '../../src/config.js';

const CLAVE = 'clave-secreta-de-prueba-0123456789abcdef'; // 40 caracteres
const CONTRASENA_BD = 'contrasena-secreta-de-la-base';

// Solo las variables obligatorias: todo lo demás toma su valor por defecto.
const OBLIGATORIAS = {
  M2_URL_BD: `postgres://m2:${CONTRASENA_BD}@bd:5432/m2`,
  M2_CLAVE_TOKENS: CLAVE,
  M2_EMISOR_TOKENS: 'm1-identidad',
  M2_AUDIENCIA_TOKENS: 'm2-clientes',
  M2_URL_M6: 'http://m6:3006',
};
const NOMBRES_OBLIGATORIAS = Object.keys(OBLIGATORIAS);

const sin = (env: Entorno, variable: string): Entorno =>
  Object.fromEntries(Object.entries(env).filter(([nombre]) => nombre !== variable));

const nombres = (errores: ErrorConfig[]): string[] => errores.map((error) => error.variable).sort();

function cargada(env: Entorno) {
  const resultado = cargarConfig(env);
  if (resultado.errores) throw new Error(`la configuración no cargó: ${JSON.stringify(resultado.errores)}`);
  return resultado.config;
}

function erroresDe(resultado: ResultadoConfig<unknown>): ErrorConfig[] {
  if (!resultado.errores) throw new Error('la configuración cargó sin errores');
  return resultado.errores;
}

describe('cargarConfig: valores (RNF-06.1)', () => {
  it('con solo las obligatorias, usa los valores por defecto', () => {
    expect(cargada(OBLIGATORIAS)).toEqual({
      urlBd: OBLIGATORIAS.M2_URL_BD,
      puerto: 8082,
      claveTokens: CLAVE,
      emisorTokens: 'm1-identidad',
      audienciaTokens: 'm2-clientes',
      campoRoles: 'roles',
      tiempoBdMs: 2000,
      tiempoModulosMs: 2000,
      reintentosModulos: 1,
      encabezadoCorrelacion: 'X-Request-Id',
      urlM6: 'http://m6:3006',
      audienciaM6: 'm6-viajes',
      reintentarDespuesS: 5,
      modoTokens: 'hs256',
      urlJwks: undefined,
      urlRedis: undefined,
      cacheTtlS: 60,
      tiempoRedisMs: 200,
      tokenServicio: undefined,
      otelEndpoint: undefined,
      otelHeaders: undefined,
      otelServicio: 'm2-clientes',
      mensajeria: { url: undefined, tiempoMs: 2000, esperaMaxS: 60 },
    });
  });

  it('con todas las variables definidas, usa sus valores y convierte los números', () => {
    const env = {
      ...OBLIGATORIAS,
      M2_PUERTO: '9090',
      M2_CAMPO_ROLES: 'permisos',
      M2_TIEMPO_BD_MS: '500',
      M2_TIEMPO_MODULOS_MS: '750',
      M2_REINTENTOS_MODULOS: '3',
      M2_ENCABEZADO_CORRELACION: 'X-Correlation-Id',
      M2_URL_M6: 'https://m6.interno:8443',
      M2_AUDIENCIA_M6: 'm6-prueba',
      M2_REINTENTAR_DESPUES_S: '30',
      M2_MODO_TOKENS: 'jwks',
      M2_URL_JWKS: 'https://keycloak.interno:8443/realms/ds-2026-realm/protocol/openid-connect/certs',
      M2_URL_REDIS: 'rediss://redis.interno:6380',
      M2_CACHE_TTL_S: '120',
      M2_TIEMPO_REDIS_MS: '50',
      M2_RABBITMQ_URL: 'amqps://m2:clave@rabbitmq.interno:5671/m2',
      M2_TIEMPO_RABBITMQ_MS: '500',
      M2_RABBITMQ_ESPERA_MAX_S: '120',
    };
    expect(cargada(env)).toEqual({
      urlBd: OBLIGATORIAS.M2_URL_BD,
      puerto: 9090,
      claveTokens: CLAVE,
      emisorTokens: 'm1-identidad',
      audienciaTokens: 'm2-clientes',
      campoRoles: 'permisos',
      tiempoBdMs: 500,
      tiempoModulosMs: 750,
      reintentosModulos: 3,
      encabezadoCorrelacion: 'X-Correlation-Id',
      urlM6: 'https://m6.interno:8443',
      audienciaM6: 'm6-prueba',
      reintentarDespuesS: 30,
      modoTokens: 'jwks',
      urlJwks: 'https://keycloak.interno:8443/realms/ds-2026-realm/protocol/openid-connect/certs',
      urlRedis: 'rediss://redis.interno:6380',
      cacheTtlS: 120,
      tiempoRedisMs: 50,
      tokenServicio: undefined,
      otelEndpoint: undefined,
      otelHeaders: undefined,
      otelServicio: 'm2-clientes',
      mensajeria: { url: 'amqps://m2:clave@rabbitmq.interno:5671/m2', tiempoMs: 500, esperaMaxS: 120 },
    });
  });

  // Cada fila: variable, valor, campo de la configuración y valor esperado. Son los bordes de cada regla.
  it.each<[string, string, string, unknown]>([
    ['M2_PUERTO', '1', 'puerto', 1],
    ['M2_PUERTO', '65535', 'puerto', 65535],
    ['M2_TIEMPO_BD_MS', '1', 'tiempoBdMs', 1],
    ['M2_TIEMPO_MODULOS_MS', '1', 'tiempoModulosMs', 1],
    ['M2_TIEMPO_BD_MS', '2147483647', 'tiempoBdMs', 2147483647],
    ['M2_TIEMPO_MODULOS_MS', '2147483647', 'tiempoModulosMs', 2147483647],
    ['M2_REINTENTOS_MODULOS', '0', 'reintentosModulos', 0],
    ['M2_REINTENTOS_MODULOS', '5', 'reintentosModulos', 5],
    ['M2_CLAVE_TOKENS', 'k'.repeat(32), 'claveTokens', 'k'.repeat(32)],
    ['M2_URL_BD', 'postgresql://m2:clave@bd:5432/m2', 'urlBd', 'postgresql://m2:clave@bd:5432/m2'],
    ['M2_URL_BD', 'POSTGRES://m2@localhost/m2', 'urlBd', 'POSTGRES://m2@localhost/m2'],
    ['M2_ENCABEZADO_CORRELACION', 'x-request_id.v2', 'encabezadoCorrelacion', 'x-request_id.v2'],
    ['M2_URL_M6', 'http://localhost:3006', 'urlM6', 'http://localhost:3006'],
    ['M2_URL_M6', 'HTTPS://m6.interno', 'urlM6', 'HTTPS://m6.interno'],
    ['M2_URL_M6', 'http://pasarela:8080/m6/', 'urlM6', 'http://pasarela:8080/m6'],
    ['M2_AUDIENCIA_M6', 'a', 'audienciaM6', 'a'],
    ['M2_AUDIENCIA_M6', 'https://m6.interno/viajes', 'audienciaM6', 'https://m6.interno/viajes'],
    ['M2_REINTENTAR_DESPUES_S', '1', 'reintentarDespuesS', 1],
    ['M2_REINTENTAR_DESPUES_S', '3600', 'reintentarDespuesS', 3600],
    ['M2_MODO_TOKENS', 'hs256', 'modoTokens', 'hs256'],
    ['M2_URL_JWKS', 'http://keycloak:8080/realms/r/protocol/openid-connect/certs', 'urlJwks', 'http://keycloak:8080/realms/r/protocol/openid-connect/certs'],
    ['M2_URL_JWKS', 'HTTPS://keycloak.interno/certs/', 'urlJwks', 'HTTPS://keycloak.interno/certs'],
    ['M2_URL_REDIS', 'redis://redis:6379', 'urlRedis', 'redis://redis:6379'],
    ['M2_URL_REDIS', 'REDIS://localhost', 'urlRedis', 'REDIS://localhost'],
    ['M2_URL_REDIS', 'rediss://:clave@redis.interno:6380/2', 'urlRedis', 'rediss://:clave@redis.interno:6380/2'],
    ['M2_URL_REDIS', 'redis://redis:6379/', 'urlRedis', 'redis://redis:6379/'],
    ['M2_URL_REDIS', 'redis://:clave%25con%40signos@redis/0', 'urlRedis', 'redis://:clave%25con%40signos@redis/0'],
    ['M2_URL_REDIS', '', 'urlRedis', undefined],
    ['M2_CACHE_TTL_S', '1', 'cacheTtlS', 1],
    ['M2_CACHE_TTL_S', '3600', 'cacheTtlS', 3600],
    ['M2_TIEMPO_REDIS_MS', '1', 'tiempoRedisMs', 1],
    ['M2_TIEMPO_REDIS_MS', '2147483647', 'tiempoRedisMs', 2147483647],
  ])('%s = %j es válida', (variable, valor, campo, esperado) => {
    expect(cargada({ ...OBLIGATORIAS, [variable]: valor })).toMatchObject({ [campo]: esperado });
  });
});

describe('cargarConfig: la caché de Redis (spec 107, RNF-06)', () => {
  it.each<[string, string, string]>([
    ['M2_URL_REDIS', 'http://redis:6379', 'no es una URL redis:// o rediss:// válida con host'],
    ['M2_URL_REDIS', 'redis:/redis', 'no es una URL redis:// o rediss:// válida con host'],
    ['M2_URL_REDIS', 'redis:6379', 'no es una URL redis:// o rediss:// válida con host'],
    ['M2_URL_REDIS', 'redis://redis:99999', 'no es una URL redis:// o rediss:// válida con host'],
    ['M2_URL_REDIS', 'redis:///', 'no es una URL redis:// o rediss:// válida con host'],
    ['M2_URL_REDIS', 'esto no es una url', 'no es una URL redis:// o rediss:// válida con host'],
    // node-redis lanzaría al crear el cliente, y M2 no arrancaría sin nombrar la variable: la base es un entero y la
    // contraseña o el usuario tienen que venir bien codificados.
    ['M2_URL_REDIS', 'redis://redis:6379/abc', 'no es una URL redis:// o rediss:// válida con host'],
    ['M2_URL_REDIS', 'redis://redis:6379/1.5', 'no es una URL redis:// o rediss:// válida con host'],
    ['M2_URL_REDIS', 'redis://redis:6379/0/otra', 'no es una URL redis:// o rediss:// válida con host'],
    ['M2_URL_REDIS', 'redis://:%zz@redis', 'no es una URL redis:// o rediss:// válida con host'],
    ['M2_URL_REDIS', 'redis://%zz:clave@redis', 'no es una URL redis:// o rediss:// válida con host'],
    ['M2_CACHE_TTL_S', '0', 'no es un entero entre 1 y 3600'],
    ['M2_CACHE_TTL_S', '3601', 'no es un entero entre 1 y 3600'],
    ['M2_CACHE_TTL_S', '-1', 'no es un entero entre 1 y 3600'],
    ['M2_CACHE_TTL_S', '1.5', 'no es un entero entre 1 y 3600'],
    ['M2_CACHE_TTL_S', 'un minuto', 'no es un entero entre 1 y 3600'],
    ['M2_TIEMPO_REDIS_MS', '0', 'no es un entero entre 1 y 2147483647'],
    ['M2_TIEMPO_REDIS_MS', '2147483648', 'no es un entero entre 1 y 2147483647'],
    ['M2_TIEMPO_REDIS_MS', 'rápido', 'no es un entero entre 1 y 2147483647'],
  ])('%s = %j: el error da el motivo', (variable, valor, motivo) => {
    expect(erroresDe(cargarConfig({ ...OBLIGATORIAS, [variable]: valor }))).toEqual([{ variable, motivo }]);
  });

  // La URL de Redis puede llevar la contraseña: el error nombra la variable y nada más.
  it.each<[string, string]>([
    ['M2_URL_REDIS', 'http://:valor-centinela-7f3a@redis:6379'],
    ['M2_URL_REDIS', 'redis://:valor-centinela-7f3a@redis:99999'],
    ['M2_URL_REDIS', 'redis://:%zz-valor-centinela-7f3a@redis'],
    ['M2_CACHE_TTL_S', 'valor-centinela-7f3a'],
    ['M2_TIEMPO_REDIS_MS', 'valor-centinela-7f3a'],
  ])('%s inválida: el error no repite el valor recibido', (variable, valor) => {
    const texto = JSON.stringify(erroresDe(cargarConfig({ ...OBLIGATORIAS, [variable]: valor })));
    expect(texto).not.toContain('valor-centinela-7f3a');
  });

  it('sin M2_URL_REDIS la configuración carga y la caché queda apagada', () => {
    expect(cargada(OBLIGATORIAS).urlRedis).toBeUndefined();
  });
});

describe('cargarConfig: valores inválidos (RNF-06.2)', () => {
  it.each<[string, string]>([
    ['M2_URL_BD', 'mysql://m2:clave@bd:3306/m2'],
    ['M2_URL_BD', 'http://bd:5432/m2'],
    ['M2_URL_BD', 'postgres:/bd/m2'],
    ['M2_URL_BD', 'bd:5432/m2'],
    ['M2_URL_BD', 'postgres://bd:99999/m2'],
    ['M2_URL_BD', 'esto no es una url'],
    ['M2_PUERTO', '0'],
    ['M2_PUERTO', '65536'],
    ['M2_PUERTO', '-1'],
    ['M2_PUERTO', '80.5'],
    ['M2_PUERTO', '1e3'],
    ['M2_PUERTO', '0x50'],
    ['M2_PUERTO', '8082 '],
    ['M2_PUERTO', 'abc'],
    ['M2_CLAVE_TOKENS', 'k'.repeat(31)],
    ['M2_TIEMPO_BD_MS', '0'],
    ['M2_TIEMPO_BD_MS', '-5'],
    ['M2_TIEMPO_BD_MS', '1.5'],
    ['M2_TIEMPO_BD_MS', 'rápido'],
    ['M2_TIEMPO_BD_MS', '2147483648'],
    ['M2_TIEMPO_MODULOS_MS', '0'],
    ['M2_TIEMPO_MODULOS_MS', '-5'],
    ['M2_TIEMPO_MODULOS_MS', '1.5'],
    ['M2_TIEMPO_MODULOS_MS', 'rápido'],
    ['M2_TIEMPO_MODULOS_MS', '2147483648'],
    ['M2_REINTENTOS_MODULOS', '-1'],
    ['M2_REINTENTOS_MODULOS', '6'],
    ['M2_REINTENTOS_MODULOS', '1.5'],
    ['M2_REINTENTOS_MODULOS', 'uno'],
    ['M2_ENCABEZADO_CORRELACION', 'X Request Id'],
    ['M2_ENCABEZADO_CORRELACION', 'X-Request-Id:'],
    ['M2_ENCABEZADO_CORRELACION', 'X-Correlación'],
    ['M2_ENCABEZADO_CORRELACION', 'X-Id\r\nOtro: 1'],
    ['M2_URL_M6', 'ftp://m6:3006'],
    ['M2_URL_M6', 'm6:3006'],
    ['M2_URL_M6', 'http:/m6/api'],
    ['M2_URL_M6', 'http://m6:99999'],
    ['M2_URL_M6', 'esto no es una url'],
    ['M2_URL_M6', 'http://usuario:clave@m6:3006'],
    ['M2_URL_M6', 'http://usuario@m6:3006'],
    ['M2_AUDIENCIA_M6', ' '],
    ['M2_AUDIENCIA_M6', '\t\n'],
    ['M2_AUDIENCIA_M6', ' m6-viajes'],
    ['M2_AUDIENCIA_M6', 'm6-viajes\n'],
    ['M2_REINTENTAR_DESPUES_S', '0'],
    ['M2_REINTENTAR_DESPUES_S', '3601'],
    ['M2_REINTENTAR_DESPUES_S', '1.5'],
    ['M2_REINTENTAR_DESPUES_S', 'pronto'],
    ['M2_MODO_TOKENS', 'rs256'],
    ['M2_MODO_TOKENS', 'JWKS'],
    ['M2_MODO_TOKENS', 'hs256 '],
    ['M2_MODO_TOKENS', 'basico'],
    ['M2_URL_JWKS', 'ftp://keycloak/certs'],
    ['M2_URL_JWKS', 'keycloak:8080/certs'],
    ['M2_URL_JWKS', 'http://keycloak:99999/certs'],
    ['M2_URL_JWKS', 'esto no es una url'],
    ['M2_URL_JWKS', 'http://usuario:clave@keycloak:8080/certs'],
    ['M2_URL_JWKS', 'http://usuario@keycloak:8080/certs'],
  ])('%s = %j es inválida y se informa sola', (variable, valor) => {
    const errores = erroresDe(cargarConfig({ ...OBLIGATORIAS, [variable]: valor }));
    expect(nombres(errores)).toEqual([variable]);
  });

  // Los dos tiempos tienen la misma regla: un entero entre 1 y 2147483647, el mayor que aceptan los temporizadores de
  // Node. El error trae solo la variable y ese motivo: ni rastro del valor recibido.
  const MOTIVO_TIEMPO = 'no es un entero entre 1 y 2147483647';
  const VALORES_INVALIDOS_DE_TIEMPO = ['0', '-5', '1.5', 'rápido', '2147483648', '99999999999999999999'];
  it.each(
    ['M2_TIEMPO_BD_MS', 'M2_TIEMPO_MODULOS_MS'].flatMap((variable) =>
      VALORES_INVALIDOS_DE_TIEMPO.map((valor): [string, string] => [variable, valor]),
    ),
  )('%s = %j: el error da el motivo del tope', (variable, valor) => {
    expect(erroresDe(cargarConfig({ ...OBLIGATORIAS, [variable]: valor }))).toEqual([
      { variable, motivo: MOTIVO_TIEMPO },
    ]);
  });

  it('informa todas las variables con problemas, no solo la primera', () => {
    const errores = erroresDe(
      cargarConfig({
        ...sin(OBLIGATORIAS, 'M2_CLAVE_TOKENS'),
        M2_PUERTO: 'abc',
        M2_TIEMPO_BD_MS: '0',
        M2_REINTENTOS_MODULOS: '9',
      }),
    );
    expect(nombres(errores)).toEqual(
      ['M2_CLAVE_TOKENS', 'M2_PUERTO', 'M2_REINTENTOS_MODULOS', 'M2_TIEMPO_BD_MS'].sort(),
    );
  });

  // Los valores pueden ser secretos (la clave, la contraseña de la base): el error nombra la variable y nada más.
  const CENTINELA = 'valor-centinela-7f3a';
  it.each<[string, string]>([
    ['M2_URL_BD', `mysql://m2:${CENTINELA}@bd:3306/m2`],
    ['M2_PUERTO', CENTINELA],
    ['M2_CLAVE_TOKENS', CENTINELA],
    ['M2_TIEMPO_BD_MS', CENTINELA],
    ['M2_TIEMPO_MODULOS_MS', CENTINELA],
    ['M2_REINTENTOS_MODULOS', CENTINELA],
    ['M2_ENCABEZADO_CORRELACION', `${CENTINELA} con espacios`],
    ['M2_URL_M6', `ftp://usuario:${CENTINELA}@m6/api`],
    ['M2_URL_M6', `http://usuario:${CENTINELA}@m6/api`],
    ['M2_REINTENTAR_DESPUES_S', CENTINELA],
    ['M2_MODO_TOKENS', CENTINELA],
    ['M2_URL_JWKS', `ftp://usuario:${CENTINELA}@keycloak/certs`],
    ['M2_URL_JWKS', `http://usuario:${CENTINELA}@keycloak/certs`],
  ])('%s inválida: el error no repite el valor recibido', (variable, valor) => {
    const errores = erroresDe(cargarConfig({ ...OBLIGATORIAS, [variable]: valor }));
    expect(nombres(errores)).toEqual([variable]);
    const texto = JSON.stringify(errores);
    expect(texto).not.toContain(CENTINELA);
    expect(texto).not.toContain(CLAVE);
    expect(texto).not.toContain(CONTRASENA_BD);
  });
});

describe('cargarConfig: variables que faltan o están vacías (RNF-06.1, RNF-06.2)', () => {
  it.each(NOMBRES_OBLIGATORIAS)('si falta %s, se informa sola', (variable) => {
    const errores = erroresDe(cargarConfig(sin(OBLIGATORIAS, variable)));
    expect(nombres(errores)).toEqual([variable]);
  });

  it.each(NOMBRES_OBLIGATORIAS)('si %s está vacía, cuenta como no definida', (variable) => {
    const vacia = erroresDe(cargarConfig({ ...OBLIGATORIAS, [variable]: '' }));
    const ausente = erroresDe(cargarConfig(sin(OBLIGATORIAS, variable)));
    expect(vacia).toEqual(ausente);
  });

  it('sin ninguna variable, informa las cinco obligatorias y nada más', () => {
    expect(nombres(erroresDe(cargarConfig({})))).toEqual([...NOMBRES_OBLIGATORIAS].sort());
  });

  it('las opcionales vacías toman su valor por defecto, también el nombre del encabezado', () => {
    const vacias = {
      ...OBLIGATORIAS,
      M2_PUERTO: '',
      M2_CAMPO_ROLES: '',
      M2_TIEMPO_BD_MS: '',
      M2_TIEMPO_MODULOS_MS: '',
      M2_REINTENTOS_MODULOS: '',
      M2_ENCABEZADO_CORRELACION: '',
      M2_AUDIENCIA_M6: '',
      M2_REINTENTAR_DESPUES_S: '',
      M2_MODO_TOKENS: '',
      M2_URL_JWKS: '',
    };
    expect(cargada(vacias)).toEqual(cargada(OBLIGATORIAS));
  });
});

// Dos modos de validar tokens, uno por vez (RNF-06.7). En `jwks` hace falta la URL de las claves (RNF-06.9); la clave de
// `M2_CLAVE_TOKENS` sigue siendo obligatoria en los dos, porque con ella M2 firma el token que presenta ante M6 (ADR 080).
describe('cargarConfig: modo de los tokens (RNF-06.7, RNF-06.9)', () => {
  const URL_JWKS = 'http://keycloak:8080/realms/ds-2026-realm/protocol/openid-connect/certs';

  it('sin M2_MODO_TOKENS, el modo es hs256 y no pide la URL de las claves', () => {
    expect(cargada(OBLIGATORIAS)).toMatchObject({ modoTokens: 'hs256', urlJwks: undefined });
  });

  it.each(['hs256', 'jwks'] as const)('acepta el modo %s', (modo) => {
    expect(cargada({ ...OBLIGATORIAS, M2_MODO_TOKENS: modo, M2_URL_JWKS: URL_JWKS })).toMatchObject({ modoTokens: modo });
  });

  it('en modo hs256 guarda la URL si está, y no la pide si falta', () => {
    expect(cargada({ ...OBLIGATORIAS, M2_MODO_TOKENS: 'hs256', M2_URL_JWKS: URL_JWKS })).toMatchObject({ urlJwks: URL_JWKS });
    expect(cargada({ ...OBLIGATORIAS, M2_MODO_TOKENS: 'hs256' })).toMatchObject({ urlJwks: undefined });
  });

  it('en modo jwks usa la URL de las claves', () => {
    expect(cargada({ ...OBLIGATORIAS, M2_MODO_TOKENS: 'jwks', M2_URL_JWKS: URL_JWKS })).toMatchObject({
      modoTokens: 'jwks',
      urlJwks: URL_JWKS,
    });
  });

  it('en modo jwks, si falta M2_URL_JWKS, el error la nombra y es el único', () => {
    expect(erroresDe(cargarConfig({ ...OBLIGATORIAS, M2_MODO_TOKENS: 'jwks' }))).toEqual([
      { variable: 'M2_URL_JWKS', motivo: 'es obligatoria y no tiene valor' },
    ]);
  });

  it('en modo jwks, una M2_URL_JWKS vacía cuenta como no definida', () => {
    const vacia = erroresDe(cargarConfig({ ...OBLIGATORIAS, M2_MODO_TOKENS: 'jwks', M2_URL_JWKS: '' }));
    const ausente = erroresDe(cargarConfig({ ...OBLIGATORIAS, M2_MODO_TOKENS: 'jwks' }));
    expect(vacia).toEqual(ausente);
  });

  it('un modo que no es uno de los dos nombra M2_MODO_TOKENS, sin repetir el valor, y no pide la URL', () => {
    const errores = erroresDe(cargarConfig({ ...OBLIGATORIAS, M2_MODO_TOKENS: 'rs256-secreto-7f3a' }));
    expect(nombres(errores)).toEqual(['M2_MODO_TOKENS']);
    expect(JSON.stringify(errores)).not.toContain('rs256-secreto-7f3a');
  });

  it.each(['hs256', 'jwks'])('en modo %s, M2_CLAVE_TOKENS sigue siendo obligatoria', (modo) => {
    const env = { ...sin(OBLIGATORIAS, 'M2_CLAVE_TOKENS'), M2_MODO_TOKENS: modo, M2_URL_JWKS: URL_JWKS };
    expect(nombres(erroresDe(cargarConfig(env)))).toEqual(['M2_CLAVE_TOKENS']);
  });

  it('una URL con usuario y contraseña se rechaza en los dos modos', () => {
    for (const modo of ['hs256', 'jwks']) {
      const env = { ...OBLIGATORIAS, M2_MODO_TOKENS: modo, M2_URL_JWKS: 'http://usuario:clave@keycloak/certs' };
      expect(nombres(erroresDe(cargarConfig(env)))).toEqual(['M2_URL_JWKS']);
    }
  });

  it('el comando de tokens no mira el modo ni la URL', () => {
    const resultado = cargarConfigTokens({
      M2_CLAVE_TOKENS: CLAVE,
      M2_EMISOR_TOKENS: 'm1-identidad',
      M2_AUDIENCIA_TOKENS: 'm2-clientes',
      M2_MODO_TOKENS: 'no-existe',
      M2_URL_JWKS: 'no-es-una-url',
    });
    expect(resultado.errores).toBeUndefined();
  });
});

describe('cargarConfigTokens (RNF-06.1, RNF-06.2)', () => {
  const SOLO_TOKENS = {
    M2_CLAVE_TOKENS: CLAVE,
    M2_EMISOR_TOKENS: 'm1-identidad',
    M2_AUDIENCIA_TOKENS: 'm2-clientes',
  };
  const NOMBRES_TOKENS = Object.keys(SOLO_TOKENS);

  it('pide solo las variables de los tokens: no necesita la base ni lo demás', () => {
    expect(cargarConfigTokens(SOLO_TOKENS)).toEqual({
      config: { claveTokens: CLAVE, emisorTokens: 'm1-identidad', audienciaTokens: 'm2-clientes', campoRoles: 'roles' },
    });
  });

  it('usa M2_CAMPO_ROLES si está definida', () => {
    const resultado = cargarConfigTokens({ ...SOLO_TOKENS, M2_CAMPO_ROLES: 'permisos' });
    expect(resultado.config?.campoRoles).toBe('permisos');
  });

  it('no mira las variables que no son de los tokens, aunque sean inválidas', () => {
    const resultado = cargarConfigTokens({
      ...SOLO_TOKENS,
      M2_URL_BD: 'no-es-una-url',
      M2_PUERTO: 'abc',
      M2_ENCABEZADO_CORRELACION: 'con espacios',
    });
    expect(resultado.errores).toBeUndefined();
    expect(resultado.config).toBeDefined();
  });

  it.each(NOMBRES_TOKENS)('si falta %s, se informa sola', (variable) => {
    expect(nombres(erroresDe(cargarConfigTokens(sin(SOLO_TOKENS, variable))))).toEqual([variable]);
  });

  it.each(NOMBRES_TOKENS)('si %s está vacía, cuenta como no definida', (variable) => {
    expect(nombres(erroresDe(cargarConfigTokens({ ...SOLO_TOKENS, [variable]: '' })))).toEqual([variable]);
  });

  it('sin ninguna variable, informa solo las tres de los tokens', () => {
    expect(nombres(erroresDe(cargarConfigTokens({})))).toEqual([...NOMBRES_TOKENS].sort());
  });

  it('rechaza una clave de menos de 32 caracteres sin repetirla', () => {
    const corta = 'clave-corta-centinela';
    const errores = erroresDe(cargarConfigTokens({ ...SOLO_TOKENS, M2_CLAVE_TOKENS: corta }));
    expect(nombres(errores)).toEqual(['M2_CLAVE_TOKENS']);
    expect(JSON.stringify(errores)).not.toContain(corta);
  });
});

// El token con el que M2 se presenta ante M6 (spec 125): con las tres variables, M2 lo pide a Keycloak por client_credentials
// (RF-2.4.11.1); sin ninguna, firma el HS256 de siempre (RF-2.4.11.2); con una parte, no arranca (RF-2.4.11.3).
describe('cargarConfig: token de servicio de Keycloak (spec 125, RF-2.4.11.1 a RF-2.4.11.3, RNF-06)', () => {
  const SECRETO = 'secreto-de-grupo-17-que-no-se-muestra';
  const URL_TOKENS = 'http://keycloak:8080/realms/ds-2026-realm/protocol/openid-connect/token';
  const TRES = {
    M2_URL_TOKENS_SERVICIO: URL_TOKENS,
    M2_CLIENTE_SERVICIO: 'grupo-17',
    M2_SECRETO_SERVICIO: SECRETO,
  };

  it('sin ninguna de las tres, no hay token de Keycloak', () => {
    expect(cargada(OBLIGATORIAS).tokenServicio).toBeUndefined();
  });

  it('las tres vacías cuentan como no definidas', () => {
    const vacias = { M2_URL_TOKENS_SERVICIO: '', M2_CLIENTE_SERVICIO: '', M2_SECRETO_SERVICIO: '' };
    expect(cargada({ ...OBLIGATORIAS, ...vacias }).tokenServicio).toBeUndefined();
  });

  it('con las tres, guarda la URL sin barra final, el cliente y el secreto', () => {
    expect(cargada({ ...OBLIGATORIAS, ...TRES, M2_URL_TOKENS_SERVICIO: `${URL_TOKENS}/` }).tokenServicio).toEqual({
      urlTokens: URL_TOKENS,
      cliente: 'grupo-17',
      secreto: SECRETO,
    });
  });

  it('no depende del modo de los tokens que recibe M2', () => {
    const env = { ...OBLIGATORIAS, ...TRES, M2_MODO_TOKENS: 'jwks', M2_URL_JWKS: 'http://keycloak:8080/certs' };
    expect(cargada(env).tokenServicio?.cliente).toBe('grupo-17');
  });

  it.each([
    [['M2_URL_TOKENS_SERVICIO']],
    [['M2_CLIENTE_SERVICIO']],
    [['M2_SECRETO_SERVICIO']],
    [['M2_URL_TOKENS_SERVICIO', 'M2_CLIENTE_SERVICIO']],
    [['M2_CLIENTE_SERVICIO', 'M2_SECRETO_SERVICIO']],
    [['M2_URL_TOKENS_SERVICIO', 'M2_SECRETO_SERVICIO']],
  ])('si faltan %j, informa cada una que falta y no repite el secreto', (faltan) => {
    const env = faltan.reduce<Entorno>((acumulado, variable) => sin(acumulado, variable), { ...OBLIGATORIAS, ...TRES });
    const errores = erroresDe(cargarConfig(env));
    expect([...errores].sort((a, b) => a.variable.localeCompare(b.variable))).toEqual(
      [...faltan].sort().map((variable) => ({
        variable,
        motivo: 'es obligatoria si se configura el token de servicio de Keycloak',
      })),
    );
    expect(JSON.stringify(errores)).not.toContain(SECRETO);
  });

  it.each(['ftp://keycloak/token', 'keycloak:8080/token', 'http://usuario:clave@keycloak/token', 'no es una url'])(
    'rechaza la URL de tokens %j sin repetirla',
    (url) => {
      const errores = erroresDe(cargarConfig({ ...OBLIGATORIAS, ...TRES, M2_URL_TOKENS_SERVICIO: url }));
      expect(errores).toEqual([
        { variable: 'M2_URL_TOKENS_SERVICIO', motivo: 'no es una URL http:// o https:// sin usuario ni contraseña' },
      ]);
      expect(JSON.stringify(errores)).not.toContain(url);
    },
  );

  it('una URL inválida se informa también sin las otras dos', () => {
    const errores = erroresDe(cargarConfig({ ...OBLIGATORIAS, M2_URL_TOKENS_SERVICIO: 'ftp://keycloak/token' }));
    expect(nombres(errores)).toEqual(['M2_CLIENTE_SERVICIO', 'M2_SECRETO_SERVICIO', 'M2_URL_TOKENS_SERVICIO']);
  });

  it('rechaza un cliente con espacios al borde', () => {
    const errores = erroresDe(cargarConfig({ ...OBLIGATORIAS, ...TRES, M2_CLIENTE_SERVICIO: ' grupo-17' }));
    expect(nombres(errores)).toEqual(['M2_CLIENTE_SERVICIO']);
  });
});

describe('cargarConfig: telemetría OTLP (spec 133, RNF-06)', () => {
  it('sin variables OTLP queda desactivada y usa m2-clientes por defecto', () => {
    const config = cargada(OBLIGATORIAS);
    expect(config.otelEndpoint).toBeUndefined();
    expect(config.otelHeaders).toBeUndefined();
    expect(config.otelServicio).toBe('m2-clientes');
  });

  it('acepta endpoint https válido sin barra final, headers y nombre de servicio', () => {
    const config = cargada({
      ...OBLIGATORIAS,
      OTEL_EXPORTER_OTLP_ENDPOINT: 'https://otlp-gateway-prod.grafana.net/otlp/',
      OTEL_EXPORTER_OTLP_HEADERS: 'Authorization=Basic abc12345',
      OTEL_SERVICE_NAME: 'm2-prod',
    });
    expect(config.otelEndpoint).toBe('https://otlp-gateway-prod.grafana.net/otlp');
    expect(config.otelHeaders).toBe('Authorization=Basic abc12345');
    expect(config.otelServicio).toBe('m2-prod');
  });

  it.each(['ftp://otlp.local', 'no-es-url', 'https://user:pass@otlp.local/otlp'])(
    'rechaza endpoint OTLP inválido %j sin repetir su valor',
    (endpoint) => {
      const errores = erroresDe(cargarConfig({ ...OBLIGATORIAS, OTEL_EXPORTER_OTLP_ENDPOINT: endpoint }));
      expect(errores).toEqual([
        { variable: 'OTEL_EXPORTER_OTLP_ENDPOINT', motivo: 'no es una URL http:// o https:// sin usuario ni contraseña' },
      ]);
      expect(JSON.stringify(errores)).not.toContain(endpoint);
    },
  );
});

// Spec 176 (RNF-06.176.1): la mensajería. Sin URL no se conecta a ningún broker; los tiempos tienen sus rangos.
describe('cargarConfig: mensajería con RabbitMQ (spec 176)', () => {
  it.each([
    ['amqp://m2:clave@rabbitmq:5672', 'amqp://m2:clave@rabbitmq:5672'],
    ['amqps://rabbitmq.interno', 'amqps://rabbitmq.interno'],
    ['AMQP://localhost', 'AMQP://localhost'],
    // Un @ de la contraseña, escapado: amqplib lo decodifica bien.
    ['amqp://m2:a%40b@rabbitmq', 'amqp://m2:a%40b@rabbitmq'],
  ])('acepta %s', (valor, esperado) => {
    expect(cargada({ ...OBLIGATORIAS, M2_RABBITMQ_URL: valor }).mensajeria.url).toBe(esperado);
  });

  it('una M2_RABBITMQ_URL vacía es como no tenerla', () => {
    expect(cargada({ ...OBLIGATORIAS, M2_RABBITMQ_URL: '' }).mensajeria.url).toBeUndefined();
  });

  it.each([
    ['M2_TIEMPO_RABBITMQ_MS', '100', 'tiempoMs', 100],
    ['M2_TIEMPO_RABBITMQ_MS', '60000', 'tiempoMs', 60000],
    ['M2_RABBITMQ_ESPERA_MAX_S', '1', 'esperaMaxS', 1],
    ['M2_RABBITMQ_ESPERA_MAX_S', '3600', 'esperaMaxS', 3600],
  ] as const)('%s=%s es válido', (variable, valor, campo, esperado) => {
    expect(cargada({ ...OBLIGATORIAS, [variable]: valor }).mensajeria[campo]).toBe(esperado);
  });

  it.each([
    ['M2_RABBITMQ_URL', 'http://rabbitmq:15672', 'no es una URL amqp:// o amqps:// válida con host'],
    ['M2_RABBITMQ_URL', 'amqp://', 'no es una URL amqp:// o amqps:// válida con host'],
    ['M2_RABBITMQ_URL', 'rabbitmq:5672', 'no es una URL amqp:// o amqps:// válida con host'],
    // amqplib decodifica usuario y contraseña con unescape(): un escape inválido o un carácter fuera de ASCII no llegaría como se
    // escribió, y la conexión fallaría siempre sin decir por qué (revisión de #188).
    ['M2_RABBITMQ_URL', 'amqp://m2:%zz@rabbitmq', 'no es una URL amqp:// o amqps:// válida con host'],
    ['M2_RABBITMQ_URL', 'amqp://m2:100%@rabbitmq', 'no es una URL amqp:// o amqps:// válida con host'],
    ['M2_RABBITMQ_URL', 'amqp://m%C3%B1:clave@rabbitmq', 'no es una URL amqp:// o amqps:// válida con host'],
    ['M2_RABBITMQ_URL', 'amqp://m2:contraseña@rabbitmq', 'no es una URL amqp:// o amqps:// válida con host'],
    ['M2_TIEMPO_RABBITMQ_MS', '99', 'no es un entero entre 100 y 60000'],
    ['M2_TIEMPO_RABBITMQ_MS', '60001', 'no es un entero entre 100 y 60000'],
    ['M2_RABBITMQ_ESPERA_MAX_S', '0', 'no es un entero entre 1 y 3600'],
    ['M2_RABBITMQ_ESPERA_MAX_S', '3601', 'no es un entero entre 1 y 3600'],
  ])('rechaza %s=%s', (variable, valor, motivo) => {
    expect(cargarConfig({ ...OBLIGATORIAS, [variable]: valor }).errores).toEqual([{ variable, motivo }]);
  });

  it('el error de una URL inválida no repite el valor, que puede traer la contraseña (RNF-19)', () => {
    const { errores } = cargarConfig({ ...OBLIGATORIAS, M2_RABBITMQ_URL: 'http://m2:contrasena-centinela@rabbitmq' });
    expect(JSON.stringify(errores)).not.toContain('contrasena-centinela');
  });
});
