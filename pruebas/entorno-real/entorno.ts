import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

// Un entorno real del frontend: Keycloak, M2 en modo `jwks`, el M6 simulado precargado y el panel en su imagen, levantados con
// `docker-compose.front.yml` en un proyecto de compose propio y con puertos propios (spec 120, RNF-07.120.3). Lo usan `front-keycloak`
// (spec 083) y la entrega, con valores distintos, sin chocar entre sí ni con el proyecto por defecto.
// `rabbitmq` es el AMQP del broker de la spec 176; su consola va en el puerto siguiente.
export type Puertos = { panel: number; keycloak: number; m2: number; rabbitmq: number };
export type OpcionesEntorno = {
  proyecto: string;
  puertos: Puertos;
  // `propio`: el Keycloak del compose, con el realm de `keycloak/`. `compartido`: la imagen del consorcio (spec 120, RNF-07.120.5).
  keycloak: 'propio' | 'compartido';
  // La vida del token de acceso del realm propio, en segundos. Sin ella queda la del realm.
  vidaDelAccesoS?: number;
};
export type Entorno = OpcionesEntorno & {
  origen: string;
  realm: string;
  env: () => NodeJS.ProcessEnv;
  docker: (args: string[]) => Promise<string>;
  compose: (args: string[], override?: string) => Promise<string>;
  describirFalla: (error: unknown) => string;
};

const cwd = fileURLToPath(new URL('../../', import.meta.url));
const ejecutar = promisify(execFile);

export class FalloEntornoReal extends Error {
  constructor(mensaje: string) { super(mensaje); this.name = 'FalloEntornoReal'; }
}

export function crearEntorno(opciones: OpcionesEntorno): Entorno {
  const { proyecto, puertos } = opciones;
  const origen = `http://localhost:${puertos.panel}`;
  const realm = `http://localhost:${puertos.keycloak}/realms/ds-2026-realm`;
  const env = (): NodeJS.ProcessEnv => ({ ...process.env, COMPOSE_PROFILES: 'front,keycloak', PANEL_PUERTO: String(puertos.panel),
    KEYCLOAK_PUERTO: String(puertos.keycloak), M2_PUERTO: String(puertos.m2), M2_MODO_TOKENS: 'jwks', M2_EMISOR_TOKENS: realm,
    RABBITMQ_PUERTO: String(puertos.rabbitmq), RABBITMQ_PUERTO_CONSOLA: String(puertos.rabbitmq + 1),
    PANEL_URL_BD: 'centinela-base-no-heredar', PANEL_URL_M6_CONTROL: 'centinela-control-no-heredar',
  });
  const describirFalla = (error: unknown) => describirFallaDocker(error, env(), proyecto);
  const docker = async (args: string[]) => {
    try { return (await ejecutar('docker', args, { cwd, env: env(), maxBuffer: 32 * 1024 * 1024, timeout: 600_000 })).stdout; }
    catch (error) { throw new FalloEntornoReal(describirFalla(error)); }
  };
  const compose = (args: string[], override?: string) => docker(['compose', '-p', proyecto, '-f', 'docker-compose.yml',
    '-f', 'docker-compose.front.yml', ...(override ? ['-f', override] : []), '--env-file', 'ejemplo-front-keycloak.env', ...args]);
  return { ...opciones, origen, realm, env, docker, compose, describirFalla };
}

// El error de Docker sin secretos (RNF-19.120.1): los valores de las variables sensibles del entorno, credenciales en URL, tokens
// Bearer, JWT y asignaciones `password=…`. Se queda con el final, que es donde Docker dice qué falló. Un `FalloEntornoReal` ya
// trae el diagnóstico limpio y no tiene `stderr`: se devuelve tal cual, para no perderlo al describirlo otra vez.
export function describirFallaDocker(error: unknown, env: NodeJS.ProcessEnv, proyecto: string): string {
  if (error instanceof FalloEntornoReal) return error.message;
  const stderr = (error as { stderr?: unknown })?.stderr;
  let detalle = typeof stderr === 'string' ? stderr : 'Sin salida de error de Docker.';
  for (const [nombre, valor] of Object.entries(env)) {
    if (valor && /PASSWORD|SECRET|TOKEN|CLAVE|URL_BD|URL_M6_CONTROL/i.test(nombre)) detalle = detalle.replaceAll(valor, '[oculto]');
  }
  detalle = detalle.replace(/(https?:\/\/|postgres(?:ql)?:\/\/)[^\s/@]+:[^\s/@]+@/gi, '$1[oculto]@')
    .replace(/Bearer\s+\S+/gi, 'Bearer [oculto]')
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '[oculto]')
    .replace(/((?:password|secret|token|clave)[\w-]*["']?\s*[:=]\s*)[^\s,}]+/gi, '$1[oculto]');
  return `Falló Docker en el entorno aislado ${proyecto}:\n${detalle.slice(-6000)}`;
}
