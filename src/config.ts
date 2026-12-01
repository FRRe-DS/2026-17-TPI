import { validateHeaderName } from 'node:http';

export type Entorno = Readonly<Record<string, string | undefined>>;

// Cada error nombra la variable y dice qué le pasa. Nunca repite el valor recibido, que puede ser un secreto (RNF-06.2).
export type ErrorConfig = { variable: string; motivo: string };

export type ResultadoConfig<T> = { config: T; errores?: undefined } | { config?: undefined; errores: ErrorConfig[] };

// Lo que usan el servicio y el comando de tokens para firmar y validar.
export type ConfigTokens = {
  claveTokens: string;
  emisorTokens: string;
  audienciaTokens: string;
  campoRoles: string;
};

export type Config = ConfigTokens & {
  urlBd: string;
  puerto: number;
  tiempoBdMs: number;
  tiempoModulosMs: number;
  reintentosModulos: number;
  encabezadoCorrelacion: string;
  // M6 (spec 007): su URL base sin barra final, la audiencia (`aud`) del token de servicio con el que M2 se presenta
  // (RF-2.4.11) y los segundos que sugiere el `Retry-After` del 503 cuando M6 no está disponible (RF-2.4.6).
  urlM6: string;
  audienciaM6: string;
  reintentarDespuesS: number;
  // Cómo se validan los tokens que llegan (spec 080, RNF-06.7): `hs256`, con la clave compartida, o `jwks`, con las claves
  // públicas que publica `urlJwks`. Esa URL es obligatoria en `jwks`; en `hs256` puede faltar.
  modoTokens: ModoTokens;
  urlJwks: string | undefined;
  // Caché del estado de cuenta (spec 107, RNF-06): la URL de Redis, que puede faltar (sin ella el servicio funciona sin caché),
  // los segundos que dura una copia como máximo y la espera máxima por operación a Redis.
  urlRedis: string | undefined;
  cacheTtlS: number;
  tiempoRedisMs: number;
  // El token con el que M2 se presenta ante M6 (spec 125). Con las tres variables, M2 lo pide a Keycloak por `client_credentials`
  // (RF-2.4.11.1); sin ninguna queda `undefined` y M2 firma el token HS256 de siempre (RF-2.4.11.2). El secreto es sensible:
  // `secretosDeConfig` lo tacha del log (RNF-19).
  tokenServicio: ConfigTokenServicio | undefined;
  // Telemetría OTLP (spec 133, RNF-06.133.1): sin endpoint no exporta; los encabezados pueden traer credenciales (RNF-19).
  // El arranque general lo valida aquí. El preload lee el entorno antes de cargar la aplicación.
  otelEndpoint: string | undefined;
  otelHeaders: string | undefined;
  otelServicio: string;
  // Mensajería de la spec 176 (RNF-06.176.1): la URL del broker, que puede faltar (sin ella los eventos quedan en la outbox), el
  // tiempo máximo por intento de conexión y confirmación, y el tope de la espera entre reintentos. La URL puede traer la
  // contraseña: `secretosDeConfig` la tacha del log (RNF-19.176.1).
  mensajeria: ConfigMensajeria;
};

export type ConfigMensajeria = { url: string | undefined; tiempoMs: number; esperaMaxS: number };

export type ConfigTokenServicio = { urlTokens: string; cliente: string; secreto: string };

export type ModoTokens = 'hs256' | 'jwks';

// Una regla convierte el texto de una variable en su valor, o devuelve undefined si no la cumple.
type Regla<T> = { motivo: string; convertir: (texto: string) => T | undefined };

const LARGO_MINIMO_CLAVE = 32;

// Para las variables sin condición de validez: no falla nunca, así que no tiene motivo.
const cualquierTexto: Regla<string> = { motivo: '', convertir: (texto) => texto };

// Solo dígitos decimales: nada de signos, espacios, decimales ni notación científica.
function aEntero(texto: string): number | undefined {
  const numero = Number(texto);
  return /^\d+$/.test(texto) && Number.isSafeInteger(numero) ? numero : undefined;
}

const enteroEntre = (minimo: number, maximo: number): Regla<number> => ({
  motivo: `no es un entero entre ${minimo} y ${maximo}`,
  convertir: (texto) => {
    const numero = aEntero(texto);
    return numero !== undefined && numero >= minimo && numero <= maximo ? numero : undefined;
  },
});

// Los tiempos van de 1 ms hasta 2³¹ − 1, el mayor que aceptan los temporizadores de Node: con uno más, `setTimeout` y
// `AbortSignal.timeout` disparan casi al instante y toda consulta daría 503 (RNF-06.2).
const tiempoEnMs = enteroEntre(1, 2147483647);

const urlPostgres: Regla<string> = {
  motivo: 'no es una URL postgres:// o postgresql://',
  convertir: (texto) => (/^postgres(?:ql)?:\/\//i.test(texto) && URL.canParse(texto) ? texto : undefined),
};

const claveDeTokens: Regla<string> = {
  motivo: `tiene menos de ${LARGO_MINIMO_CLAVE} caracteres`,
  convertir: (texto) => (texto.length >= LARGO_MINIMO_CLAVE ? texto : undefined),
};

// La URL de otro módulo: http o https, con una dirección válida y sin usuario ni contraseña, que `fetch` rechaza copiando la
// URL entera en su error, y ese error llegaría al log como causa del 503 (RNF-19). Se guarda sin la barra final, porque el
// cliente le suma rutas que empiezan con una.
export const urlHttp: Regla<string> = {
  motivo: 'no es una URL http:// o https:// sin usuario ni contraseña',
  convertir: (texto) => {
    if (!/^https?:\/\//i.test(texto) || !URL.canParse(texto)) return undefined;
    const url = new URL(texto);
    return url.username === '' && url.password === '' ? texto.replace(/\/+$/, '') : undefined;
  },
};

// La URL de Redis: `redis://` o `rediss://` (con TLS), con hostname y una dirección válida. Puede llevar la contraseña
// (`redis://:clave@host`), como la URL de la base, así que el error nunca repite el valor (RNF-06.2, RNF-19). Se rechaza también
// lo que node-redis rechazaría al crear el cliente, porque ese error sale de `construirApp` sin nombrar la variable: una ruta
// que no sea vacía, `/` o `/<entero>` (el número de base), y un usuario o una contraseña con un `%` mal codificado.
const urlRedis: Regla<string> = {
  motivo: 'no es una URL redis:// o rediss:// válida con host',
  convertir: (texto) => {
    if (!/^rediss?:\/\//i.test(texto) || !URL.canParse(texto)) return undefined;
    const url = new URL(texto);
    if (!url.hostname || !/^\/?(\d+)?$/.test(url.pathname)) return undefined;
    try {
      decodeURIComponent(url.username);
      decodeURIComponent(url.password);
    } catch {
      return undefined;
    }
    return texto;
  },
};

// La URL de RabbitMQ (spec 176): `amqp://` o `amqps://` (con TLS), con host y una dirección válida. Puede llevar la contraseña,
// así que el error nunca repite el valor (RNF-06.2, RNF-19.176.1).
const urlAmqp: Regla<string> = {
  motivo: 'no es una URL amqp:// o amqps:// válida con host',
  convertir: (texto) => {
    if (!/^amqps?:\/\//i.test(texto) || !URL.canParse(texto)) return undefined;
    const url = new URL(texto);
    // amqplib decodifica el usuario y la contraseña con unescape(): solo llegan como se escribieron si cada % es un escape
    // %XX de un carácter ASCII. Uno inválido o un carácter fuera de ASCII haría fallar cada conexión sin decir por qué.
    const escapesAscii = (parte: string) => /^(?:[^%]|%[0-7][0-9A-Fa-f])*$/.test(parte);
    return url.hostname && escapesAscii(url.username) && escapesAscii(url.password) ? texto : undefined;
  },
};

// Una variable vacía cuenta como no definida y toma su valor por defecto. Una con solo espacios, o con espacios al principio o
// al final, se rechaza: una audiencia así haría que el otro módulo rechazara todos los tokens.
const textoSinEspaciosAlBorde: Regla<string> = {
  motivo: 'está en blanco o tiene espacios al principio o al final',
  convertir: (texto) => (texto.trim() === texto && texto !== '' ? texto : undefined),
};

// Exactamente uno de los dos modos, en minúsculas: no se adivina qué quiso decir quien escribió otra cosa.
const modoDeTokens: Regla<ModoTokens> = {
  motivo: 'no es hs256 ni jwks',
  convertir: (texto) => (texto === 'hs256' || texto === 'jwks' ? texto : undefined),
};

// Es la misma regla que aplica Node al escribir el encabezado en una respuesta.
const nombreDeEncabezado: Regla<string> = {
  motivo: 'no es un nombre de encabezado HTTP válido',
  convertir: (texto) => {
    try {
      validateHeaderName(texto);
      return texto;
    } catch {
      return undefined;
    }
  },
};

// Lee las variables de a una y junta los errores, para informar todas juntas. Cuando una falla devuelve un valor de
// relleno (el valor por defecto, o '' si es obligatoria): con errores, la configuración no le llega a quien llama.
function crearLector(env: Entorno) {
  const errores: ErrorConfig[] = [];

  const rechazar = <T>(variable: string, motivo: string, relleno: T): T => {
    errores.push({ variable, motivo });
    return relleno;
  };

  // Una variable definida pero vacía cuenta como no definida.
  const texto = (variable: string): string | undefined => env[variable] || undefined;

  return {
    obligatoria(variable: string, regla: Regla<string> = cualquierTexto): string {
      const valor = texto(variable);
      if (valor === undefined) return rechazar(variable, 'es obligatoria y no tiene valor', '');
      return regla.convertir(valor) ?? rechazar(variable, regla.motivo, '');
    },

    // Una variable que hace falta solo porque otra está definida: se informa con su motivo y devuelve `undefined`.
    faltante(variable: string, motivo: string): undefined {
      return rechazar(variable, motivo, undefined);
    },

    opcional<T>(variable: string, porDefecto: T, regla: Regla<T>): T {
      const valor = texto(variable);
      if (valor === undefined) return porDefecto;
      return regla.convertir(valor) ?? rechazar(variable, regla.motivo, porDefecto);
    },

    resultado<T>(config: T): ResultadoConfig<T> {
      return errores.length > 0 ? { errores } : { config };
    },
  };
}

type Lector = ReturnType<typeof crearLector>;

// Las tres variables del token de servicio de Keycloak van juntas (RF-2.4.11.3): sin ninguna, no hay token de Keycloak; con
// alguna, las que faltan se informan por nombre. La URL se valida siempre que está, como `M2_URL_JWKS`. Ningún error repite un
// valor, tampoco el del secreto (RNF-06.2).
const VARIABLES_TOKEN_SERVICIO = ['M2_URL_TOKENS_SERVICIO', 'M2_CLIENTE_SERVICIO', 'M2_SECRETO_SERVICIO'] as const;
const FALTA_TOKEN_SERVICIO = 'es obligatoria si se configura el token de servicio de Keycloak';

function leerTokenServicio(lector: Lector, env: Entorno): ConfigTokenServicio | undefined {
  if (VARIABLES_TOKEN_SERVICIO.every((variable) => !env[variable])) return undefined;
  const leer = <T>(variable: (typeof VARIABLES_TOKEN_SERVICIO)[number], regla: Regla<T>): T | undefined =>
    env[variable] ? lector.opcional<T | undefined>(variable, undefined, regla) : lector.faltante(variable, FALTA_TOKEN_SERVICIO);
  const urlTokens = leer('M2_URL_TOKENS_SERVICIO', urlHttp);
  const cliente = leer('M2_CLIENTE_SERVICIO', textoSinEspaciosAlBorde);
  const secreto = leer('M2_SECRETO_SERVICIO', cualquierTexto);
  return urlTokens !== undefined && cliente !== undefined && secreto !== undefined ? { urlTokens, cliente, secreto } : undefined;
}

function leerTokens(lector: Lector): ConfigTokens {
  return {
    claveTokens: lector.obligatoria('M2_CLAVE_TOKENS', claveDeTokens),
    emisorTokens: lector.obligatoria('M2_EMISOR_TOKENS'),
    audienciaTokens: lector.obligatoria('M2_AUDIENCIA_TOKENS'),
    campoRoles: lector.opcional('M2_CAMPO_ROLES', 'roles', cualquierTexto),
  };
}

// Valida solo lo que necesita el comando que genera tokens (RNF-12.5): no pide la base ni lo demás.
export function cargarConfigTokens(env: Entorno): ResultadoConfig<ConfigTokens> {
  const lector = crearLector(env);
  return lector.resultado(leerTokens(lector));
}

// Una línea por variable, como la tabla de Lógica 1 del plan (RNF-06.1, RNF-06.2).
export function cargarConfig(env: Entorno): ResultadoConfig<Config> {
  const lector = crearLector(env);
  // Un modo inválido vuelve a `hs256` para seguir leyendo: así el error es uno solo y no pide además la URL de las claves.
  const modoTokens = lector.opcional('M2_MODO_TOKENS', 'hs256', modoDeTokens);
  // La URL se valida siempre que está, también en `hs256`: un error de tipeo no queda dormido hasta que se cambie de modo.
  const urlJwks =
    modoTokens === 'jwks'
      ? lector.obligatoria('M2_URL_JWKS', urlHttp)
      : lector.opcional<string | undefined>('M2_URL_JWKS', undefined, urlHttp);
  return lector.resultado({
    urlBd: lector.obligatoria('M2_URL_BD', urlPostgres),
    puerto: lector.opcional('M2_PUERTO', 8082, enteroEntre(1, 65535)),
    ...leerTokens(lector),
    tiempoBdMs: lector.opcional('M2_TIEMPO_BD_MS', 2000, tiempoEnMs),
    tiempoModulosMs: lector.opcional('M2_TIEMPO_MODULOS_MS', 2000, tiempoEnMs),
    reintentosModulos: lector.opcional('M2_REINTENTOS_MODULOS', 1, enteroEntre(0, 5)),
    encabezadoCorrelacion: lector.opcional('M2_ENCABEZADO_CORRELACION', 'X-Request-Id', nombreDeEncabezado),
    urlM6: lector.obligatoria('M2_URL_M6', urlHttp),
    audienciaM6: lector.opcional('M2_AUDIENCIA_M6', 'm6-viajes', textoSinEspaciosAlBorde),
    reintentarDespuesS: lector.opcional('M2_REINTENTAR_DESPUES_S', 5, enteroEntre(1, 3600)),
    modoTokens,
    urlJwks,
    urlRedis: lector.opcional<string | undefined>('M2_URL_REDIS', undefined, urlRedis),
    cacheTtlS: lector.opcional('M2_CACHE_TTL_S', 60, enteroEntre(1, 3600)),
    tiempoRedisMs: lector.opcional('M2_TIEMPO_REDIS_MS', 200, tiempoEnMs),
    tokenServicio: leerTokenServicio(lector, env),
    otelEndpoint: lector.opcional<string | undefined>('OTEL_EXPORTER_OTLP_ENDPOINT', undefined, urlHttp),
    otelHeaders: lector.opcional<string | undefined>('OTEL_EXPORTER_OTLP_HEADERS', undefined, cualquierTexto),
    otelServicio: lector.opcional('OTEL_SERVICE_NAME', 'm2-clientes', textoSinEspaciosAlBorde),
    mensajeria: {
      url: lector.opcional<string | undefined>('M2_RABBITMQ_URL', undefined, urlAmqp),
      tiempoMs: lector.opcional('M2_TIEMPO_RABBITMQ_MS', 2000, enteroEntre(100, 60_000)),
      esperaMaxS: lector.opcional('M2_RABBITMQ_ESPERA_MAX_S', 60, enteroEntre(1, 3600)),
    },
  });
}
