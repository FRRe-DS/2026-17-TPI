import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cargarConfigM6 } from '../../panel/servidor/config.js';
import { cargarConfig } from '../../src/config.js';

// ejemplo.env es el archivo que docker compose carga por defecto (RNF-06.3). Cada línea es VARIABLE=${VARIABLE:-valor}: compose
// interpola los env_file con el entorno de quien lo corre, así que una variable definida en el entorno manda sobre el ejemplo.
const texto = readFileSync(new URL('../../ejemplo.env', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const lineas = texto.split('\n');

type Entrada = { variable: string; porDefecto: string; comentario: boolean };

const FORMA = /^([A-Z][A-Z0-9_]*)=\$\{\1:-([^}]*)\}$/;

// Una entrada por línea de variable, con si la línea anterior es un comentario.
const entradas: Entrada[] = lineas.flatMap((linea, i): Entrada[] => {
  const coincide = FORMA.exec(linea);
  return coincide ? [{ variable: coincide[1] ?? '', porDefecto: coincide[2] ?? '', comentario: (lineas[i - 1] ?? '').startsWith('#') }] : [];
});
const porDefecto = Object.fromEntries(entradas.map((entrada) => [entrada.variable, entrada.porDefecto]));

const DEL_SERVICIO = [
  'M2_URL_BD',
  'M2_PUERTO',
  'M2_CLAVE_TOKENS',
  'M2_EMISOR_TOKENS',
  'M2_AUDIENCIA_TOKENS',
  'M2_CAMPO_ROLES',
  'M2_TIEMPO_BD_MS',
  'M2_TIEMPO_MODULOS_MS',
  'M2_REINTENTOS_MODULOS',
  'M2_ENCABEZADO_CORRELACION',
  'M2_URL_M6',
  'M2_AUDIENCIA_M6',
  'M2_REINTENTAR_DESPUES_S',
  'M2_MODO_TOKENS',
  'M2_URL_JWKS',
  'M2_URL_REDIS',
  'M2_CACHE_TTL_S',
  'M2_TIEMPO_REDIS_MS',
  'M2_RABBITMQ_URL',
  'M2_TIEMPO_RABBITMQ_MS',
  'M2_RABBITMQ_ESPERA_MAX_S',
  'M2_URL_TOKENS_SERVICIO',
  'M2_CLIENTE_SERVICIO',
  'M2_SECRETO_SERVICIO',
];
// Spec 125: el token de servicio de Keycloak. Vacías por defecto: sin ellas M2 firma el HS256 de siempre, y con valor van solo en
// los archivos de ejemplo de Keycloak (RNF-20). Son las únicas sin valor por defecto.
const SIN_VALOR_POR_DEFECTO = ['M2_URL_TOKENS_SERVICIO', 'M2_CLIENTE_SERVICIO', 'M2_SECRETO_SERVICIO'];
const DE_LA_BASE = ['POSTGRES_USER', 'POSTGRES_PASSWORD', 'POSTGRES_DB'];
// Specs 071 y 072: las del panel y las del M6 simulado. Las lee panel/servidor/config.ts, no el servicio (PANEL_PUERTO_BD, solo compose).
const DEL_PANEL = [
  'PANEL_PUERTO',
  'PANEL_ESCUCHA',
  'PANEL_URL_M2',
  'PANEL_URL_M2_PUBLICA',
  'PANEL_URL_M6_CONTROL',
  'PANEL_URL_BD',
  'PANEL_PUERTO_BD',
  'PANEL_DOCKER',
  'PANEL_SERVICIO_BD',
  'M6_PUERTO',
  'M6_PUERTO_CONTROL',
  'M6_RETARDO_LENTO_MS',
];
// Spec 081: las del perfil m6-real. Solo las lee compose, como PANEL_PUERTO_BD.
const DEL_M6_REAL = ['M6_REAL_PUERTO', 'M6_REAL_BD_USUARIO', 'M6_REAL_BD_CLAVE', 'M6_REAL_BD_NOMBRE'];

describe('ejemplo.env (RNF-06.3)', () => {
  it('trae todas las variables del servicio, de la base, del panel y del M6 real, y ninguna más', () => {
    expect(entradas.map((entrada) => entrada.variable).sort()).toEqual(
      [...DEL_SERVICIO, ...DE_LA_BASE, ...DEL_PANEL, ...DEL_M6_REAL].sort(),
    );
  });

  it('toda línea que no es comentario ni está vacía tiene la forma VARIABLE=${VARIABLE:-valor}', () => {
    const otras = lineas.filter((linea) => linea.trim() !== '' && !linea.startsWith('#') && !FORMA.test(linea));
    expect(otras).toEqual([]);
  });

  it('cada variable tiene un valor por defecto y un comentario justo arriba', () => {
    expect(entradas.filter((entrada) => entrada.porDefecto === '').map((entrada) => entrada.variable)).toEqual(
      SIN_VALOR_POR_DEFECTO,
    );
    expect(entradas.filter((entrada) => !entrada.comentario).map((entrada) => entrada.variable)).toEqual([]);
  });

  it('ninguna variable se repite', () => {
    const nombres = entradas.map((entrada) => entrada.variable);
    expect(nombres.filter((nombre, i) => nombres.indexOf(nombre) !== i)).toEqual([]);
  });

  it('sus valores pasan la validación del servicio', () => {
    const resultado = cargarConfig(porDefecto);
    expect(resultado.errores).toBeUndefined();
  });

  // Los valores por defecto de RNF-06.1: el ejemplo no los cambia, así que compose y el servicio sin variables coinciden.
  it('repite los valores por defecto de las variables opcionales', () => {
    expect(resultadoDe(porDefecto)).toMatchObject({
      puerto: 8082,
      campoRoles: 'roles',
      tiempoBdMs: 2000,
      tiempoModulosMs: 2000,
      reintentosModulos: 1,
      encabezadoCorrelacion: 'X-Request-Id',
      audienciaM6: 'm6-viajes',
      reintentarDespuesS: 5,
      modoTokens: 'hs256',
      urlRedis: 'redis://redis:6379',
      cacheTtlS: 60,
      tiempoRedisMs: 200,
      tokenServicio: undefined,
    });
  });

  // M2_URL_BD repite el usuario, la contraseña y la base de POSTGRES_*: se cambian juntos (plan, Configuración).
  it('M2_URL_BD usa el usuario, la contraseña y la base de POSTGRES_*, en el servicio bd', () => {
    const url = new URL(porDefecto['M2_URL_BD'] ?? '');
    expect(decodeURIComponent(url.username)).toBe(porDefecto['POSTGRES_USER']);
    expect(decodeURIComponent(url.password)).toBe(porDefecto['POSTGRES_PASSWORD']);
    expect(url.pathname).toBe(`/${porDefecto['POSTGRES_DB']}`);
    expect(url.hostname).toBe('bd');
    expect(url.port).toBe('5432');
  });
});

// ejemplo-keycloak.env (spec 080, RNF-06.7, RNF-06.8): lo que cambia para levantar M2 en modo jwks con un solo comando,
// `docker compose --env-file ejemplo-keycloak.env up -d --build --wait`. Compose lo carga como su propio entorno, así que activa el
// perfil y sus valores llegan a ejemplo.env por la interpolación.
const URL_KEYCLOAK = new URL('../../ejemplo-keycloak.env', import.meta.url);
const textoKeycloak = existsSync(URL_KEYCLOAK) ? readFileSync(URL_KEYCLOAK, 'utf8').replaceAll('\r\n', '\n') : '';
const lineasKeycloak = textoKeycloak.split('\n');
const DE_KEYCLOAK = /^([A-Z][A-Z0-9_]*)=(.*)$/;
const valoresKeycloak = Object.fromEntries(
  lineasKeycloak.flatMap((linea) => {
    const coincide = DE_KEYCLOAK.exec(linea);
    return coincide ? [[coincide[1] ?? '', coincide[2] ?? '']] : [];
  }),
);
const textoComposeKeycloak = readFileSync(new URL('../../docker-compose.yml', import.meta.url), 'utf8');

// Lo que haría compose con el puerto por defecto: resuelve ${KEYCLOAK_PUERTO:-8080}.
function conPuerto(valor: string, puerto = '8080'): string {
  return valor.replaceAll('${KEYCLOAK_PUERTO:-8080}', puerto);
}

// Spec 125, RNF-20: lo que suman los dos archivos de Keycloak. M2 pide su token por la red de compose (keycloak:8080) con el cliente
// grupo-17 y el secreto de desarrollo del realm; el M6 simulado valida el emisor que ve la máquina y baja las claves por la red de
// compose. Son las mismas URL que usa M2 para validar los tokens que recibe.
const TOKEN_SERVICIO_KEYCLOAK = {
  M2_URL_TOKENS_SERVICIO: 'http://keycloak:8080/realms/ds-2026-realm/protocol/openid-connect/token',
  M2_CLIENTE_SERVICIO: 'grupo-17',
  M2_SECRETO_SERVICIO: 'd51a8e72-6c94-4f30-b217-9e5d3a608142',
  M6_EMISOR_KEYCLOAK: 'http://localhost:${KEYCLOAK_PUERTO:-8080}/realms/ds-2026-realm',
  M6_URL_JWKS_KEYCLOAK: 'http://keycloak:8080/realms/ds-2026-realm/protocol/openid-connect/certs',
};

describe('ejemplo-keycloak.env (spec 080, RNF-06.7, RNF-06.8)', () => {
  it('existe y trae el perfil, el modo, el emisor, el token de servicio de M2 y el Keycloak del M6 simulado', () => {
    expect(existsSync(URL_KEYCLOAK)).toBe(true);
    expect(valoresKeycloak).toEqual({
      COMPOSE_PROFILES: 'keycloak',
      M2_MODO_TOKENS: 'jwks',
      M2_EMISOR_TOKENS: 'http://localhost:${KEYCLOAK_PUERTO:-8080}/realms/ds-2026-realm',
      ...TOKEN_SERVICIO_KEYCLOAK,
    });
  });

  it('toda línea es un comentario, está vacía o es VARIABLE=valor, y cada variable tiene un comentario justo arriba', () => {
    expect(lineasKeycloak.filter((linea) => linea.trim() !== '' && !linea.startsWith('#') && !DE_KEYCLOAK.test(linea))).toEqual([]);
    const sinComentario = lineasKeycloak.filter((linea, i) => DE_KEYCLOAK.test(linea) && !(lineasKeycloak[i - 1] ?? '').startsWith('#'));
    expect(sinComentario).toEqual([]);
  });

  it('las variables de M2 que cambia están en ejemplo.env, para que la interpolación las lleve al servicio', () => {
    for (const variable of Object.keys(valoresKeycloak).filter((nombre) => nombre.startsWith('M2_'))) {
      expect(porDefecto, variable).toHaveProperty(variable);
    }
  });

  // Un emisor distinto del KC_HOSTNAME daría 401 en todos los tokens (plan, Decisiones): los dos salen de KEYCLOAK_PUERTO.
  it('el emisor es KC_HOSTNAME del compose más el realm, con el mismo KEYCLOAK_PUERTO', () => {
    const hostname = /KC_HOSTNAME: (\S+)/.exec(textoComposeKeycloak)?.[1] ?? '';
    expect(hostname).toBe('http://localhost:${KEYCLOAK_PUERTO:-8080}');
    expect(valoresKeycloak['M2_EMISOR_TOKENS']).toBe(`${hostname}/realms/ds-2026-realm`);
  });

  it('el emisor y las claves de ejemplo.env nombran el mismo realm, el que se importa', () => {
    const realm = (JSON.parse(readFileSync(new URL('../../keycloak/ds-2026-realm-realm.json', import.meta.url), 'utf8')) as { realm: string }).realm;
    expect(new URL(conPuerto(valoresKeycloak['M2_EMISOR_TOKENS'] ?? '')).pathname).toBe(`/realms/${realm}`);
    expect(new URL(porDefecto['M2_URL_JWKS'] ?? '').pathname).toBe(`/realms/${realm}/protocol/openid-connect/certs`);
  });

  it('con sus valores sobre los de ejemplo.env, el servicio arranca en modo jwks con el emisor de Keycloak', () => {
    const env = { ...porDefecto, M2_MODO_TOKENS: valoresKeycloak['M2_MODO_TOKENS'] ?? '', M2_EMISOR_TOKENS: conPuerto(valoresKeycloak['M2_EMISOR_TOKENS'] ?? '') };
    const { config, errores } = cargarConfig(env);
    expect(errores).toBeUndefined();
    expect(config).toMatchObject({ modoTokens: 'jwks', emisorTokens: 'http://localhost:8080/realms/ds-2026-realm', audienciaTokens: 'm2-clientes' });
  });
});

// Spec 125, RNF-20: el token de servicio de Keycloak en los dos archivos, con los mismos valores, y que coinciden con el realm y con
// lo que M2 ya usa para validar los tokens que recibe.
describe('token de servicio de Keycloak en los archivos de ejemplo (spec 125, RNF-06, RNF-20)', () => {
  const URL_FRONT_KEYCLOAK = new URL('../../ejemplo-front-keycloak.env', import.meta.url);
  const valoresFront = Object.fromEntries(
    readFileSync(URL_FRONT_KEYCLOAK, 'utf8')
      .replaceAll('\r\n', '\n')
      .split('\n')
      .flatMap((linea) => {
        const coincide = DE_KEYCLOAK.exec(linea);
        return coincide ? [[coincide[1] ?? '', coincide[2] ?? '']] : [];
      }),
  );
  type ClienteRealm = { clientId: string; secret?: string };
  const realm = JSON.parse(readFileSync(new URL('../../keycloak/ds-2026-realm-realm.json', import.meta.url), 'utf8')) as {
    realm: string;
    clients: ClienteRealm[];
  };

  it('ejemplo-front-keycloak.env trae las mismas variables con los mismos valores', () => {
    expect(valoresFront).toMatchObject(TOKEN_SERVICIO_KEYCLOAK);
  });

  it('el secreto es el que el realm importado le da a grupo-17, y la URL es la de tokens de ese realm', () => {
    expect(realm.clients.find((c) => c.clientId === TOKEN_SERVICIO_KEYCLOAK.M2_CLIENTE_SERVICIO)?.secret).toBe(
      TOKEN_SERVICIO_KEYCLOAK.M2_SECRETO_SERVICIO,
    );
    expect(new URL(TOKEN_SERVICIO_KEYCLOAK.M2_URL_TOKENS_SERVICIO).pathname).toBe(`/realms/${realm.realm}/protocol/openid-connect/token`);
  });

  it('el M6 simulado valida el mismo emisor y las mismas claves que M2', () => {
    expect(TOKEN_SERVICIO_KEYCLOAK.M6_EMISOR_KEYCLOAK).toBe(valoresKeycloak['M2_EMISOR_TOKENS']);
    expect(TOKEN_SERVICIO_KEYCLOAK.M6_URL_JWKS_KEYCLOAK).toBe(porDefecto['M2_URL_JWKS']);
  });

  it('el secreto no tiene valor en ejemplo.env: el entorno por defecto sigue con HS256', () => {
    expect(porDefecto['M2_SECRETO_SERVICIO']).toBe('');
    expect(cargarConfig(porDefecto).config?.tokenServicio).toBeUndefined();
  });

  it('con sus valores sobre los de ejemplo.env, M2 arranca con el token de Keycloak y el M6 simulado con su emisor', () => {
    const conKeycloak = Object.fromEntries(Object.entries(valoresKeycloak).map(([variable, valor]) => [variable, conPuerto(valor)]));
    const env = { ...porDefecto, ...conKeycloak };

    const m2 = cargarConfig(env);
    const m6 = cargarConfigM6(env);

    expect(m2.errores).toBeUndefined();
    expect(m2.config?.tokenServicio).toEqual({
      urlTokens: TOKEN_SERVICIO_KEYCLOAK.M2_URL_TOKENS_SERVICIO,
      cliente: 'grupo-17',
      secreto: TOKEN_SERVICIO_KEYCLOAK.M2_SECRETO_SERVICIO,
    });
    expect(m6.errores).toBeUndefined();
    expect(m6.config?.keycloak).toEqual({
      emisor: 'http://localhost:8080/realms/ds-2026-realm',
      urlJwks: TOKEN_SERVICIO_KEYCLOAK.M6_URL_JWKS_KEYCLOAK,
    });
  });
});

function resultadoDe(env: Record<string, string>) {
  const { config } = cargarConfig(env);
  return config;
}
