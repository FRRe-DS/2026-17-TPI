import { BLOQUEADOS, CANTIDAD_CLIENTES } from './datos.mjs';

// Del resumen de k6 al veredicto y al informe de la medición del estado de cuenta (spec 189). Funciones puras: el orquestador
// (scripts/rendimiento-estado-cuenta.mjs) lee el resumen, decide con `veredicto` y escribe lo que arman estas funciones.

// La parte de M2 en los 2 s de solicitud a oferta del consorcio (RNF-16.189.1).
export const META_P95_MS = 200;

// La carga (RNF-16.189.1, RNF-16.189.3, RNF-16.189.4). El script de k6 repite estos valores (no puede importar este módulo): la
// prueba de consistencia comprueba que coincidan.
export const USUARIOS_VIRTUALES = 50;
export const DURACION_S = 60;
export const CORTE_S = 10;
export const CLIENTE_SERVICIO = 'grupo-13';
export const SCOPE_SERVICIO = 'clientes.estado:read';
export const COMANDO = 'npm run rendimiento:estado-cuenta';
// La herramienta de carga, con versión exacta: va en el informe (RNF-16.189.5).
export const IMAGEN_K6 = 'grafana/k6:2.4.0';

// Las submétricas que expone el script de k6 (pruebas/rendimiento/estado-cuenta.js) con umbrales que siempre pasan.
export const METRICA_DURACION = 'http_req_duration{consulta:estado-cuenta}';
export const METRICA_CONSULTAS = 'http_reqs{consulta:estado-cuenta}';
export const METRICA_ERRORES = 'errores';
const METRICA_ERRORES_POR_CODIGO = /^errores\{codigo:(\d+)\}$/;

function valoresDe(resumen, nombre) {
  const valores = resumen?.metrics?.[nombre]?.values;
  if (!valores) throw new Error(`El resumen de k6 no trae la métrica ${nombre}: está incompleto`);
  return valores;
}

function numero(valores, clave, nombre) {
  const valor = valores[clave];
  if (typeof valor !== 'number' || !Number.isFinite(valor)) throw new Error(`El resumen de k6 no trae ${clave} de ${nombre}: está incompleto`);
  return valor;
}

// Los números de una corrida (RNF-16.189.5) y sus errores por código (RNF-16.189.4): solo los códigos con cantidad mayor que 0,
// ordenados. Falla si los códigos no suman el total, porque entonces hubo un código sin submétrica y el conteo no es confiable.
export function leerCorrida(resumen) {
  const duracion = valoresDe(resumen, METRICA_DURACION);
  const consultas = valoresDe(resumen, METRICA_CONSULTAS);
  const totalErrores = numero(valoresDe(resumen, METRICA_ERRORES), 'count', METRICA_ERRORES);

  const errores = {};
  const codigos = Object.keys(resumen.metrics)
    .map((nombre) => [nombre, METRICA_ERRORES_POR_CODIGO.exec(nombre)])
    .filter(([, coincidencia]) => coincidencia)
    .map(([nombre, coincidencia]) => [Number(coincidencia[1]), numero(resumen.metrics[nombre].values, 'count', nombre)])
    .filter(([, cantidad]) => cantidad > 0)
    .sort(([a], [b]) => a - b);
  for (const [codigo, cantidad] of codigos) errores[codigo] = cantidad;
  const suma = codigos.reduce((total, [, cantidad]) => total + cantidad, 0);
  if (suma !== totalErrores) {
    throw new Error(`Los errores por código (${suma}) no suman el total de errores (${totalErrores}): el resumen de k6 está incompleto`);
  }

  const cantidad = numero(consultas, 'count', METRICA_CONSULTAS);
  if (cantidad === 0) throw new Error('k6 no hizo ninguna consulta medida');

  return {
    consultas: cantidad,
    porSegundo: numero(consultas, 'rate', METRICA_CONSULTAS),
    p50: numero(duracion, 'med', METRICA_DURACION),
    p95: numero(duracion, 'p(95)', METRICA_DURACION),
    p99: numero(duracion, 'p(99)', METRICA_DURACION),
    max: numero(duracion, 'max', METRICA_DURACION),
    errores,
  };
}

export const totalDeErrores = (corrida) => Object.values(corrida.errores).reduce((total, cantidad) => total + cantidad, 0);

// La meta se juzga solo con la corrida con caché, que es la configuración normal; la sin caché es para comparar (RNF-16.189.6).
export function veredicto({ conCache }) {
  const motivos = [];
  if (conCache.p95 > META_P95_MS) motivos.push(`p95 de ${redondear(conCache.p95)} ms, por encima de ${META_P95_MS} ms`);
  const errores = totalDeErrores(conCache);
  if (errores > 0) motivos.push(`${errores} ${errores === 1 ? 'error' : 'errores'}`);
  return { cumple: motivos.length === 0, motivos };
}

// Hasta un decimal, sin ceros de más: 201 queda 201 y 48.66 queda 48.7.
export const redondear = (valor) => Math.round(valor * 10) / 10;

// --- Informe (RNF-16.189.5, RNF-20.189.1) ---

const GIB = 1024 ** 3;

const listaDeErrores = (corrida) => {
  const partes = Object.entries(corrida.errores).map(([codigo, cantidad]) =>
    codigo === '0' ? `${cantidad} sin respuesta (0)` : `${cantidad} con ${codigo}`,
  );
  return partes.length === 0 ? 'ninguno' : partes.join(', ');
};

// El informe recibe solo números y condiciones: ni el token ni el secreto pasan por acá (RNF-19.189.1).
export function informeMarkdown({ conCache, sinCache, condiciones: c, veredicto: v }) {
  const fila = (titulo, valor) => `| ${titulo} | ${valor(conCache)} | ${valor(sinCache)} |`;
  const commit = c.cambiosSinCommitear ? `${c.commit} con cambios sin commitear` : c.commit;
  const resultado = v.cumple
    ? `**Meta cumplida**: p95 de ${redondear(conCache.p95)} ms con caché, sin errores.`
    : `**Meta no cumplida**: ${v.motivos.join('; ')}.`;

  return `# Rendimiento de obtenerEstadoCuenta (RNF-16)

Informe generado por \`${COMANDO}\` (spec 189) el ${c.fecha}, sobre el commit ${commit}.

## Meta

\`GET /api/v1/clientes/{clienteId}/estado-cuenta\` (\`obtenerEstadoCuenta\`), consultada con un token de SERVICIO, responde con un
percentil 95 de ${META_P95_MS} ms o menos y sin errores, con ${USUARIOS_VIRTUALES} usuarios virtuales que consultan sin pausa durante ${DURACION_S} s.

De dónde sale: el consorcio fijó para el recorrido crítico «desde la solicitud hasta la oferta, p95 por debajo de 2 s» (informe del
equipo DevOps sobre M5, \`FRRe-DS/2026-13-TPI\`, \`devops/informe-final.md\`, 2026-11-30). Antes de ofertar, M5 consulta a M2 si el
cliente puede operar. Los ${META_P95_MS} ms son la parte de M2: un 10 % de los 2 s, porque M5 hace unas cinco llamadas antes de ofertar. Los
${USUARIOS_VIRTUALES} usuarios son el escenario A de ese informe. La cifra de M2 es un supuesto del grupo (spec 189, Decisiones).

## Resultado

${resultado}

| | Con caché (Redis) | Sin caché (solo para comparar) |
|---|---|---|
${fila('Consultas', (x) => x.consultas)}
${fila('Consultas por segundo', (x) => redondear(x.porSegundo))}
${fila('p50 (ms)', (x) => redondear(x.p50))}
${fila('p95 (ms)', (x) => redondear(x.p95))}
${fila('p99 (ms)', (x) => redondear(x.p99))}
${fila('Máximo (ms)', (x) => redondear(x.max))}
${fila('Errores', (x) => totalDeErrores(x))}

La meta se juzga solo con caché, que es la configuración normal de M2; la corrida sin Redis muestra cuánto aporta la caché.

Errores por código (todo código distinto de 200; 0 es una consulta sin respuesta en ${CORTE_S} s):
- Con caché: ${listaDeErrores(conCache)}.
- Sin caché: ${listaDeErrores(sinCache)}.

## Condiciones

- Carga: ${USUARIOS_VIRTUALES} usuarios virtuales sin pausa durante ${DURACION_S} s en cada corrida, con k6 en un contenedor dentro de la red de compose.
  Cada consulta elige al azar uno de ${CANTIDAD_CLIENTES} clientes con perfil (${BLOQUEADOS} con un bloqueo vigente), sin precargar la caché; cada
  consulta se corta a los ${CORTE_S} s.
- Token: uno de SERVICIO de Keycloak para \`${CLIENTE_SERVICIO}\` (el M5 del consorcio) con el scope \`${SCOPE_SERVICIO}\`, pedido una vez
  antes del período medido.
- Configuración: \`ejemplo-keycloak.env\` (tokens RS256 de Keycloak, caché de Redis), contenedores sin límites de CPU ni memoria,
  proyecto de compose \`m2-rendimiento\` en local.
- Máquina: ${c.procesador} (${c.nucleos} núcleos), ${redondear(c.memoriaBytes / GIB)} GiB de memoria, ${c.sistema}.
- Versiones: Node ${c.node}, Docker ${c.docker}, ${c.k6}.
- Commit: ${commit}. Fecha: ${c.fecha}.

El resultado depende de la máquina. Una corrida que no cumple se repite con la máquina sin otra carga antes de sacar conclusiones.

## Cómo repetirla

\`\`\`
${COMANDO}
\`\`\`

Levanta su propio entorno, carga los clientes, mide con y sin caché, reescribe este informe y el resumen completo de k6
(\`docs/rendimiento-estado-cuenta.json\`) y borra el entorno. Detalle, códigos de salida y puertos: \`docs/probar-m2.md\`.
`;
}

// --- Filtro de salida (RNF-19.189.1) ---

// Un JWT empieza con la cabecera en base64url, que siempre arranca con «eyJ» ({"…). Basta un trozo para ocultar la línea.
const FORMA_JWT = /eyJ[A-Za-z0-9_-]{10,}/;

// Reemplaza por [oculto] cada línea que contenga alguno de los secretos o algo con forma de JWT. Línea entera y no solo el valor:
// así no queda ningún pedazo del secreto aunque venga partido o codificado alrededor.
export function ocultar(texto, secretos) {
  const aOcultar = secretos.filter((secreto) => typeof secreto === 'string' && secreto !== '');
  return texto
    .split('\n')
    .map((linea) => (FORMA_JWT.test(linea) || aOcultar.some((secreto) => linea.includes(secreto)) ? '[oculto]' : linea))
    .join('\n');
}
