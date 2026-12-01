// La carga de la medición del estado de cuenta (spec 189, RNF-16.189.1, RNF-16.189.3, RNF-16.189.4). Corre dentro de k6
// (grafana/k6, en un contenedor en la red del proyecto de compose de la medición), no en Node: no puede importar los módulos del
// repositorio. Los valores de la carga repiten las constantes de scripts/rendimiento/informe.mjs; la prueba de consistencia
// comprueba que coincidan. Lo lanza scripts/rendimiento-estado-cuenta.mjs, que monta en /datos la lista de clientes y recoge ahí
// el resumen.
//   M2_URL           M2 por la red de compose (http://m2:<M2_PUERTO>)
//   K6_SECRETO_SERVICIO  secreto de grupo-13, por el entorno del contenedor: nunca en la línea de comando
import exec from 'k6/execution';
import http from 'k6/http';
import { SharedArray } from 'k6/data';
import { Counter } from 'k6/metrics';

const URL_TOKENS = 'http://keycloak:8080/realms/ds-2026-realm/protocol/openid-connect/token';
const CLIENTE_SERVICIO = 'grupo-13';
const SCOPE_SERVICIO = 'clientes.estado:read';
const USUARIOS_VIRTUALES = 50;
const DURACION = '60s';
const CORTE = '10s';
const TAG_CONSULTA = 'estado-cuenta';

const clientes = new SharedArray('clientes', () => JSON.parse(open('/datos/clientes.json')));
const errores = new Counter('errores');

// Umbrales que siempre pasan: solo hacen que el resumen traiga cada submétrica. El veredicto lo decide el orquestador
// (scripts/rendimiento/informe.mjs), no k6. Un umbral por cada código posible (0, sin respuesta, y de 100 a 599): así todo
// código observado tiene su conteo propio.
const umbrales = {
  [`http_req_duration{consulta:${TAG_CONSULTA}}`]: ['max>=0'],
  [`http_reqs{consulta:${TAG_CONSULTA}}`]: ['count>=0'],
  errores: ['count>=0'],
};
for (const codigo of [0, ...Array.from({ length: 500 }, (_, i) => 100 + i)]) umbrales[`errores{codigo:${codigo}}`] = ['count>=0'];

export const options = {
  scenarios: {
    estado_cuenta: { executor: 'constant-vus', vus: USUARIOS_VIRTUALES, duration: DURACION },
  },
  summaryTrendStats: ['med', 'p(95)', 'p(99)', 'max'],
  thresholds: umbrales,
  // Solo se mira el código de estado: guardar los cuerpos sumaría trabajo a k6 dentro del período medido.
  discardResponseBodies: true,
  // Sin seguir redirecciones: una 3xx cuenta como error con su código, en vez de contar el 200 de la página a la que lleva
  // (revisión de Codacy en #195).
  maxRedirects: 0,
};

// El token de SERVICIO de grupo-13 (el M5 del consorcio), una sola vez y antes del período medido (RNF-16.189.3). Sin el tag
// `consulta`: no entra en las submétricas medidas. Si Keycloak no lo entrega, se aborta con el código HTTP y sin el cuerpo.
export function setup() {
  const respuesta = http.post(
    URL_TOKENS,
    { grant_type: 'client_credentials', client_id: CLIENTE_SERVICIO, client_secret: __ENV.K6_SECRETO_SERVICIO, scope: SCOPE_SERVICIO },
    { timeout: CORTE, responseType: 'text' },
  );
  let token;
  try {
    token = respuesta.status === 200 ? JSON.parse(respuesta.body).access_token : undefined;
  } catch {
    token = undefined;
  }
  if (typeof token !== 'string') exec.test.abort(`Keycloak no entregó el token de ${CLIENTE_SERVICIO} (HTTP ${respuesta.status})`);
  return { token };
}

// Sin pausa: cada usuario virtual consulta apenas recibe la respuesta anterior. Toda respuesta distinta de 200, y toda consulta sin
// respuesta en 10 s (estado 0), es un error con su código (RNF-16.189.4).
export default function ({ token }) {
  const clienteId = clientes[Math.floor(Math.random() * clientes.length)];
  const respuesta = http.get(`${__ENV.M2_URL}/api/v1/clientes/${clienteId}/estado-cuenta`, {
    headers: { authorization: `Bearer ${token}` },
    timeout: CORTE,
    // `name` agrupa las 1000 URL en una sola, para que k6 no guarde una serie por cliente.
    tags: { consulta: TAG_CONSULTA, name: TAG_CONSULTA },
  });
  if (respuesta.status !== 200) errores.add(1, { codigo: String(respuesta.status) });
}

// Solo las métricas y el estado de la corrida: nada de lo que devolvió setup(), que es el token (RNF-19.189.1).
export function handleSummary({ metrics, state, options: opciones }) {
  return { '/datos/resumen.json': JSON.stringify({ metrics, state, options: opciones }, null, 2) };
}
