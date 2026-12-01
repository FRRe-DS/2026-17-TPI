// Del resumen de k6 al veredicto y al informe de la medición del estado de cuenta (spec 189). Funciones puras: el orquestador
// (scripts/rendimiento-estado-cuenta.mjs) lee el resumen, decide con `veredicto` y escribe lo que arman estas funciones.

// La parte de M2 en los 2 s de solicitud a oferta del consorcio (RNF-16.189.1).
export const META_P95_MS = 200;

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
