// Medición del estado de cuenta (spec 189, RNF-16): un solo comando levanta M2 con Keycloak y Redis en un proyecto de compose
// aparte, carga 1000 clientes en su base, mide `obtenerEstadoCuenta` con k6 con Redis y sin él, escribe el informe y borra el
// proyecto con sus volúmenes, también si falla o se interrumpe (RNF-16.189.8).
//   npm run rendimiento:estado-cuenta                 informe en docs/rendimiento-estado-cuenta.md y .json
//   npm run rendimiento:estado-cuenta -- --salida <dir>   el informe en otro directorio
// Códigos de salida: 0 meta cumplida · 1 meta no cumplida · 2 no se pudo medir (sin informe) · 130 interrumpida.
// Puertos propios, que se cambian con RENDIMIENTO_PUERTO_M2, _KEYCLOAK, _CONTROL_M6, _RABBITMQ y _RABBITMQ_CONSOLA. El secreto de
// grupo-13 sale del realm de keycloak/ (RENDIMIENTO_SECRETO_SERVICIO lo reemplaza) y nunca se muestra (RNF-19.189.1).
import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { generarDatos } from './rendimiento/datos.mjs';
import { CLIENTE_SERVICIO, DURACION_S, IMAGEN_K6, META_P95_MS, informeMarkdown, leerCorrida, ocultar, redondear, totalDeErrores, veredicto } from './rendimiento/informe.mjs';

const RAIZ = fileURLToPath(new URL('../', import.meta.url));
const PROYECTO = 'm2-rendimiento';
const CONTENEDOR_K6 = `${PROYECTO}-k6`;
// Ni los del entorno de desarrollo (8082, 8080, 3007, 5672, 15672) ni los de las pruebas `keycloak` y `distribuida`.
const PUERTOS = {
  M2_PUERTO: Number(process.env.RENDIMIENTO_PUERTO_M2 || 18092),
  KEYCLOAK_PUERTO: Number(process.env.RENDIMIENTO_PUERTO_KEYCLOAK || 18090),
  M6_PUERTO_CONTROL: Number(process.env.RENDIMIENTO_PUERTO_CONTROL_M6 || 13017),
  RABBITMQ_PUERTO: Number(process.env.RENDIMIENTO_PUERTO_RABBITMQ || 18676),
  RABBITMQ_PUERTO_CONSOLA: Number(process.env.RENDIMIENTO_PUERTO_RABBITMQ_CONSOLA || 18677),
};
const ARCHIVOS_COMPOSE = ['--env-file', 'ejemplo-keycloak.env', '-f', 'docker-compose.yml', '-f', 'pruebas/rendimiento/compose.yml'];
const SALIDA_POR_DEFECTO = path.join(RAIZ, 'docs');
const NOMBRE_INFORME = 'rendimiento-estado-cuenta';

// El primer build y el primer arranque de Keycloak (importa el realm) pueden tardar minutos.
const TIEMPO_COMPOSE_MS = 8 * 60_000;
const TIEMPO_K6_MS = (DURACION_S + 120) * 1000;
const TIEMPO_CORTO_MS = 60_000;

// Lo que define ejemplo-keycloak.env no se hereda de la terminal de quien mide: compose le daría prioridad (RNF-16.189.1). Tampoco
// las variables de compose que cambiarían el proyecto o los archivos.
const NO_HEREDAR = [
  'COMPOSE_PROFILES', 'COMPOSE_FILE', 'COMPOSE_PROJECT_NAME', 'COMPOSE_ENV_FILES',
  'M2_MODO_TOKENS', 'M2_EMISOR_TOKENS', 'M2_URL_TOKENS_SERVICIO', 'M2_CLIENTE_SERVICIO', 'M2_SECRETO_SERVICIO',
  'M6_EMISOR_KEYCLOAK', 'M6_URL_JWKS_KEYCLOAK', 'M2_URL_REDIS', 'RENDIMIENTO_URL_REDIS', 'K6_SECRETO_SERVICIO',
];

// Un error que impide medir: se informa qué faltó, sin informe, y se sale con 2.
class ErrorDePreparacion extends Error {}

// --- Secretos (RNF-19.189.1) ---

async function secretoDeServicio() {
  if (process.env.RENDIMIENTO_SECRETO_SERVICIO) return process.env.RENDIMIENTO_SECRETO_SERVICIO;
  const realm = JSON.parse(await readFile(path.join(RAIZ, 'keycloak/ds-2026-realm-realm.json'), 'utf8'));
  const secreto = realm.clients?.find((c) => c.clientId === CLIENTE_SERVICIO)?.secret;
  if (!secreto) throw new ErrorDePreparacion(`El realm de keycloak/ no tiene el secreto de ${CLIENTE_SERVICIO}`);
  return secreto;
}

// Las contraseñas de desarrollo que pueden aparecer en la salida de compose: los valores por defecto de las variables de clave de
// docker-compose.yml y de los ejemplos, y los que tenga la terminal.
async function contrasenasConocidas() {
  const valores = new Set();
  for (const archivo of ['docker-compose.yml', 'ejemplo.env', 'ejemplo-keycloak.env']) {
    const texto = await readFile(path.join(RAIZ, archivo), 'utf8');
    for (const [, valor] of texto.matchAll(/(?:CLAVE|PASSWORD|SECRETO)\w*(?::-|=)([^${}\s"']+)/g)) valores.add(valor);
  }
  for (const [nombre, valor] of Object.entries(process.env)) if (/CLAVE|PASSWORD|SECRET/.test(nombre) && valor) valores.add(valor);
  return [...valores];
}

let secretos = [];
const mostrar = (texto) => ocultar(texto, secretos);
const decir = (texto) => console.log(mostrar(texto));

// --- Procesos hijos ---

function entornoBase() {
  const entorno = { ...process.env };
  for (const variable of NO_HEREDAR) delete entorno[variable];
  for (const [variable, puerto] of Object.entries(PUERTOS)) entorno[variable] = String(puerto);
  return entorno;
}

let hijoActual;

// Corre un comando sin mostrar su salida; la devuelve junto con el código de salida. `entrada` es un archivo para stdin.
function correr(comando, argumentos, { entorno = {}, entrada, tiempoMs = TIEMPO_COMPOSE_MS } = {}) {
  return new Promise((resolver, rechazar) => {
    const hijo = spawn(comando, argumentos, { cwd: RAIZ, env: { ...entornoBase(), ...entorno }, stdio: [entrada ? 'pipe' : 'ignore', 'pipe', 'pipe'] });
    hijoActual = hijo;
    let salida = '';
    hijo.stdout.on('data', (trozo) => (salida += trozo));
    hijo.stderr.on('data', (trozo) => (salida += trozo));
    if (entrada) createReadStream(entrada).pipe(hijo.stdin);
    const reloj = setTimeout(() => hijo.kill('SIGTERM'), tiempoMs);
    hijo.on('error', (error) => {
      clearTimeout(reloj);
      rechazar(error);
    });
    hijo.on('close', (codigo, senal) => {
      clearTimeout(reloj);
      if (hijoActual === hijo) hijoActual = undefined;
      resolver({ codigo: codigo ?? (senal ? 128 : 1), salida });
    });
  });
}

const compose = (argumentos, opciones) => correr('docker', ['compose', '-p', PROYECTO, ...ARCHIVOS_COMPOSE, ...argumentos], opciones);

// Las últimas líneas útiles de una salida, filtradas. Los avisos de k6 por cada consulta fallida se resumen en una sola línea.
function cola(salida, lineas = 25) {
  const todas = salida.split('\n').filter((linea) => linea.trim() !== '');
  const fallidas = todas.filter((linea) => linea.includes('Request Failed')).length;
  const resto = todas.filter((linea) => !linea.includes('Request Failed')).slice(-lineas);
  if (fallidas > 0) resto.push(`(${fallidas} avisos de k6 «Request Failed» omitidos)`);
  return mostrar(resto.map((linea) => `    ${linea}`).join('\n'));
}

async function exigir(paso, resultado) {
  const { codigo, salida } = await resultado;
  if (codigo !== 0) throw new ErrorDePreparacion(`${paso} (código ${codigo}):\n${cola(salida)}`);
  return salida;
}

// --- Comprobaciones previas: si fallan, no se toca nada ---

async function comprobarDocker() {
  let resultado;
  try {
    resultado = await correr('docker', ['version', '--format', '{{.Server.Version}}'], { tiempoMs: TIEMPO_CORTO_MS });
  } catch (error) {
    throw new ErrorDePreparacion(`No se encontró Docker (${error.code ?? error.message})`);
  }
  if (resultado.codigo !== 0) throw new ErrorDePreparacion(`Docker no responde. ¿Está corriendo y tu usuario está en el grupo docker?\n${cola(resultado.salida, 5)}`);
  return resultado.salida.trim();
}

async function comprobarProyectoLibre() {
  const contenedores = await exigir('No se pudo listar el proyecto', compose(['ps', '-a', '-q'], { tiempoMs: TIEMPO_CORTO_MS }));
  const volumenes = await exigir(
    'No se pudieron listar los volúmenes',
    correr('docker', ['volume', 'ls', '-q', '--filter', `label=com.docker.compose.project=${PROYECTO}`], { tiempoMs: TIEMPO_CORTO_MS }),
  );
  const k6 = await exigir('No se pudieron listar los contenedores', correr('docker', ['ps', '-a', '-q', '--filter', `name=^${CONTENEDOR_K6}$`], { tiempoMs: TIEMPO_CORTO_MS }));
  if (contenedores.trim() || volumenes.trim() || k6.trim()) {
    throw new ErrorDePreparacion(
      `Ya hay un proyecto ${PROYECTO} (otra medición en curso o restos de una cortada). No se tocó nada.\n` +
        `    Si no hay otra medición corriendo, bórralo con: docker compose -p ${PROYECTO} down -v` +
        (k6.trim() ? ` && docker rm -f ${CONTENEDOR_K6}` : ''),
    );
  }
}

const puertoLibre = (puerto) =>
  new Promise((resolver) => {
    const servidor = net.createServer();
    servidor.once('error', () => resolver(false));
    servidor.listen(puerto, () => servidor.close(() => resolver(true)));
  });

async function comprobarPuertos() {
  for (const [variable, puerto] of Object.entries(PUERTOS)) {
    if (!Number.isInteger(puerto) || puerto < 1 || puerto > 65535) throw new ErrorDePreparacion(`Puerto inválido para ${variable}: ${puerto}`);
  }
  const ocupados = [];
  for (const [variable, puerto] of Object.entries(PUERTOS)) if (!(await puertoLibre(puerto))) ocupados.push(`${puerto} (${variable})`);
  if (ocupados.length > 0) {
    throw new ErrorDePreparacion(
      `Puertos ocupados: ${ocupados.join(', ')}. No se tocó nada.\n` +
        '    Se cambian con RENDIMIENTO_PUERTO_M2, RENDIMIENTO_PUERTO_KEYCLOAK, RENDIMIENTO_PUERTO_CONTROL_M6, RENDIMIENTO_PUERTO_RABBITMQ y RENDIMIENTO_PUERTO_RABBITMQ_CONSOLA.',
    );
  }
}

// --- Medición ---

async function correrK6(directorio, secreto, etiqueta) {
  const archivo = path.join(directorio, 'resumen.json');
  await rm(archivo, { force: true });
  const argumentos = [
    'run', '--rm', '--name', CONTENEDOR_K6, '--network', `${PROYECTO}_default`,
    '-v', `${directorio}:/datos`, '-v', `${path.join(RAIZ, 'pruebas/rendimiento')}:/scripts:ro`,
    // Solo el nombre: el valor va por el entorno del proceso hijo, no por la línea de comando (RNF-19.189.1).
    '-e', 'K6_SECRETO_SERVICIO', '-e', `M2_URL=http://m2:${PUERTOS.M2_PUERTO}`,
    IMAGEN_K6, 'run', '--quiet', '/scripts/estado-cuenta.js',
  ];
  decir(`· Midiendo ${etiqueta}: ${DURACION_S} s…`);
  const { codigo, salida } = await correr('docker', argumentos, { entorno: { K6_SECRETO_SERVICIO: secreto }, tiempoMs: TIEMPO_K6_MS });
  if (codigo !== 0) {
    const abortado = /test aborted: (.*?)"?$/m.exec(salida)?.[1];
    throw new ErrorDePreparacion(abortado ? mostrar(abortado) : `k6 terminó con el código ${codigo}:\n${cola(salida)}`);
  }
  let resumen;
  try {
    resumen = JSON.parse(await readFile(archivo, 'utf8'));
  } catch (error) {
    throw new ErrorDePreparacion(`k6 no dejó un resumen legible (${error.message})`);
  }
  try {
    return { resumen, corrida: leerCorrida(resumen) };
  } catch (error) {
    throw new ErrorDePreparacion(error.message);
  }
}

async function texto(comando, argumentos) {
  const { codigo, salida } = await correr(comando, argumentos, { tiempoMs: TIEMPO_CORTO_MS });
  return codigo === 0 ? salida.trim() : 'desconocido';
}

async function condiciones(versionDocker) {
  const procesadores = os.cpus();
  return {
    fecha: new Date().toISOString(),
    commit: await texto('git', ['rev-parse', '--short', 'HEAD']),
    cambiosSinCommitear: (await texto('git', ['status', '--porcelain'])) !== '',
    procesador: procesadores[0]?.model?.trim() ?? 'desconocido',
    nucleos: procesadores.length,
    memoriaBytes: os.totalmem(),
    sistema: `${os.type()} ${os.release()}`,
    node: process.version,
    docker: versionDocker,
    k6: await texto('docker', ['run', '--rm', IMAGEN_K6, 'version']),
  };
}

// --- Limpieza (RNF-16.189.8): solo si este comando levantó el proyecto ---

let levantado = false;
let directorio;
let limpieza;

function limpiar() {
  limpieza ??= (async () => {
    if (hijoActual) hijoActual.kill('SIGTERM');
    if (levantado) {
      decir(`· Borrando el proyecto ${PROYECTO} y sus volúmenes…`);
      await correr('docker', ['rm', '-f', CONTENEDOR_K6], { tiempoMs: TIEMPO_CORTO_MS }).catch(() => undefined);
      const { codigo, salida } = await compose(['down', '-v', '--remove-orphans'], { tiempoMs: TIEMPO_COMPOSE_MS }).catch((error) => ({ codigo: 1, salida: error.message }));
      if (codigo !== 0) console.error(mostrar(`✘ No se pudo borrar ${PROYECTO}: docker compose -p ${PROYECTO} down -v\n${cola(salida, 10)}`));
    }
    if (directorio) await rm(directorio, { recursive: true, force: true });
  })();
  return limpieza;
}

let interrumpida = false;
for (const senal of ['SIGINT', 'SIGTERM']) {
  process.on(senal, () => {
    if (interrumpida) return;
    interrumpida = true;
    console.error(`\n✘ Medición interrumpida (${senal}): no se escribe informe.`);
    limpiar().finally(() => process.exit(130));
  });
}

async function medir({ salida }) {
  const versionDocker = await comprobarDocker();
  await comprobarProyectoLibre();
  await comprobarPuertos();
  const secreto = await secretoDeServicio();
  secretos = [secreto, ...(await contrasenasConocidas())];

  directorio = await mkdtemp(path.join(os.tmpdir(), `${PROYECTO}-`));
  // k6 corre con otro usuario dentro del contenedor y escribe ahí su resumen.
  await chmod(directorio, 0o777);
  const datos = generarDatos();
  await writeFile(path.join(directorio, 'carga.sql'), datos.sql);
  await writeFile(path.join(directorio, 'clientes.json'), JSON.stringify(datos.clientes));

  levantado = true;
  decir(`· Levantando ${PROYECTO} (M2 :${PUERTOS.M2_PUERTO}, Keycloak :${PUERTOS.KEYCLOAK_PUERTO}); la primera vez construye las imágenes…`);
  await exigir('M2 no quedó sano', compose(['up', '-d', '--build', '--wait']));
  decir(`· Cargando ${datos.clientes.length} clientes (${datos.bloqueados.length} bloqueados) en la base…`);
  await exigir(
    'No se pudieron cargar los clientes',
    compose(['exec', '-T', 'bd', 'sh', '-c', 'psql -v ON_ERROR_STOP=1 -q -U "$POSTGRES_USER" -d "$POSTGRES_DB"'], { entrada: path.join(directorio, 'carga.sql'), tiempoMs: TIEMPO_CORTO_MS }),
  );

  const conCache = await correrK6(directorio, secreto, 'con caché');
  decir('· Recreando M2 sin Redis…');
  await exigir('M2 sin caché no quedó sano', compose(['up', '-d', '--no-deps', '--wait', 'm2'], { entorno: { RENDIMIENTO_URL_REDIS: '' } }));
  const sinCache = await correrK6(directorio, secreto, 'sin caché (solo para comparar)');

  const resultado = veredicto({ conCache: conCache.corrida, sinCache: sinCache.corrida });
  const informe = informeMarkdown({ conCache: conCache.corrida, sinCache: sinCache.corrida, condiciones: await condiciones(versionDocker), veredicto: resultado });
  const completo = JSON.stringify({ conCache: conCache.resumen, sinCache: sinCache.resumen }, null, 2);
  await mkdir(salida, { recursive: true });
  const rutaInforme = path.join(salida, `${NOMBRE_INFORME}.md`);
  await writeFile(rutaInforme, mostrar(informe));
  await writeFile(path.join(salida, `${NOMBRE_INFORME}.json`), `${mostrar(completo)}\n`);

  const linea = (nombre, c) => `  ${nombre}: p95 ${redondear(c.p95)} ms, p99 ${redondear(c.p99)} ms, ${redondear(c.porSegundo)} consultas/s, ${totalDeErrores(c)} errores`;
  decir(`\n${resultado.cumple ? '✔ Meta cumplida' : `✘ Meta no cumplida: ${resultado.motivos.join('; ')}`} (p95 ≤ ${META_P95_MS} ms, sin errores, con caché)`);
  decir(linea('Con caché', conCache.corrida));
  decir(linea('Sin caché', sinCache.corrida));
  const relativa = path.relative(process.cwd(), rutaInforme);
  decir(`  Informe: ${relativa.startsWith('..') || path.isAbsolute(relativa) ? rutaInforme : relativa}`);
  return resultado.cumple ? 0 : 1;
}

async function main() {
  let opciones;
  try {
    opciones = parseArgs({ options: { salida: { type: 'string' } } }).values;
  } catch (error) {
    console.error(`✘ ${error.message}\n  Uso: npm run rendimiento:estado-cuenta [-- --salida <dir>]`);
    return 2;
  }
  const salida = path.resolve(opciones.salida ?? SALIDA_POR_DEFECTO);
  let codigo;
  try {
    codigo = await medir({ salida });
  } catch (error) {
    if (interrumpida) return new Promise(() => {});
    console.error(mostrar(error instanceof ErrorDePreparacion ? `✘ No se pudo medir: ${error.message}` : `✘ Falla inesperada: ${error.stack ?? error}`));
    codigo = 2;
  }
  if (interrumpida) return new Promise(() => {});
  await limpiar();
  return codigo;
}

process.exitCode = await main();
