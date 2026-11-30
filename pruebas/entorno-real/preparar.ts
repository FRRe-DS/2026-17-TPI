import { mkdtemp, readFile, writeFile, rm, chmod } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import type { Entorno } from './entorno.js';

// Levanta `entorno` desde cero y devuelve cómo cerrarlo (spec 120, RNF-07.120.3). Con el Keycloak propio, copia el realm de
// `keycloak/` a una carpeta temporal, ajusta `m2-front` al origen del entorno y, si se pidió, la vida del acceso. Hace
// `docker compose -p <proyecto> down -v` antes de levantar, así las bases de M2 y de Keycloak arrancan vacías, y lo mismo al cerrar.
export async function preparar(entorno: Entorno): Promise<() => Promise<void>> {
  const carpeta = await mkdtemp(join(tmpdir(), `${entorno.proyecto}-`));
  const override = join(carpeta, 'compose.yml');
  const cerrar = async () => {
    try { await entorno.compose(['down', '-v', '--remove-orphans'], override); } finally { await rm(carpeta, { recursive: true, force: true }); }
  };
  try {
    // El runner y Keycloak pueden tener UID distintos: el realm no contiene secretos de producción.
    await chmod(carpeta, 0o755);
    await writeFile(override, await overrideDe(entorno, carpeta));
    await entorno.compose(['down', '-v', '--remove-orphans'], override);
    await entorno.compose(['up', '-d', '--build', '--wait'], override);
    return cerrar;
  } catch (error) { await cerrar().catch(() => undefined); throw error; }
}

// La imagen del Keycloak del consorcio (spec 120, RNF-07.120.5): Keycloak 23.0.6, con su realm adentro y `start-dev --import-realm`.
export const IMAGEN_KEYCLOAK_COMPARTIDO = 'ghcr.io/lucasbarbagallo/2026-tpi-m1/keycloak:latest';

// Con el Keycloak compartido no se monta ningún realm: se usa el de la imagen, cuyo `m2-front` solo vuelve a 8083. Se vacían el
// comando, los volúmenes y la dependencia de su base (la 23 en `start-dev` usa la suya), y el entorno se reemplaza entero con el
// emisor fijo `localhost:<puerto>` (opciones de nombre de la 23: `KC_HOSTNAME` y `KC_HOSTNAME_PORT`). El healthcheck mira
// `/health/ready` en el 8080, porque la 23 no tiene el puerto de administración 9000.
export function overrideCompartido(entorno: Entorno): string {
  const salud = "exec 3<>/dev/tcp/127.0.0.1/8080 && printf 'GET /health/ready HTTP/1.1\\r\\nHost: localhost\\r\\nConnection: close\\r\\n\\r\\n' >&3 && read -r estado <&3 && [[ $$estado == 'HTTP/1.1 200'* ]]";
  return [
    'services:',
    '  keycloak:',
    `    image: ${IMAGEN_KEYCLOAK_COMPARTIDO}`,
    '    command: !reset []',
    '    volumes: !reset []',
    '    depends_on: !reset {}',
    '    environment: !override',
    '      KC_HOSTNAME: localhost',
    `      KC_HOSTNAME_PORT: "${entorno.puertos.keycloak}"`,
    '      KC_HOSTNAME_STRICT_HTTPS: "false"',
    '      KC_HTTP_ENABLED: "true"',
    '      KC_HEALTH_ENABLED: "true"',
    '      KEYCLOAK_ADMIN: admin',
    '      KEYCLOAK_ADMIN_PASSWORD: admin-contrasena-de-desarrollo',
    '    healthcheck:',
    `      test: [CMD, bash, -c, ${JSON.stringify(salud)}]`,
    '',
  ].join('\n');
}

async function overrideDe(entorno: Entorno, carpeta: string): Promise<string> {
  if (entorno.keycloak === 'compartido') return overrideCompartido(entorno);
  const realm = JSON.parse(await readFile(new URL('../../keycloak/ds-2026-realm-realm.json', import.meta.url), 'utf8'));
  const cliente = realm.clients.find((c: { clientId: string }) => c.clientId === 'm2-front');
  cliente.redirectUris = [`${entorno.origen}/auth/retorno`]; cliente.webOrigins = [entorno.origen];
  cliente.attributes['post.logout.redirect.uris'] = `${entorno.origen}/auth/salida`;
  // Un acceso corto permite probar la renovación sin relajar claims. No se cambian permisos ni PKCE.
  if (entorno.vidaDelAccesoS !== undefined) realm.accessTokenLifespan = entorno.vidaDelAccesoS;
  const archivoRealm = join(carpeta, 'ds-2026-realm-realm.json');
  await writeFile(archivoRealm, JSON.stringify(realm));
  await chmod(archivoRealm, 0o644);
  return `services:\n  keycloak:\n    volumes: !override\n      - ${JSON.stringify(carpeta.replaceAll('\\', '/') + ':/opt/keycloak/data/import:ro')}\n`;
}
