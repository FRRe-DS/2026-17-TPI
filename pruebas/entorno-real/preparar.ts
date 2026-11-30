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

async function overrideDe(entorno: Entorno, carpeta: string): Promise<string> {
  if (entorno.keycloak === 'compartido') throw new Error('El Keycloak compartido todavía no está soportado (spec 120, T7).');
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
