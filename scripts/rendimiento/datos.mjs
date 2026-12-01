// Datos de la medición del estado de cuenta (spec 189, RNF-16.189.2). Genera los clientes que consulta k6: perfiles con teléfono
// válido para la restricción de la base y un bloqueo vigente para el 20 %. La carga va a la base del proyecto de medición, que se
// borra al terminar; nada pasa por la API, porque haría falta un usuario de Keycloak por cliente (decisión de la spec).
import { randomUUID } from 'node:crypto';

export const CANTIDAD_CLIENTES = 1000;
export const BLOQUEADOS = 200;
export const MOTIVO_BLOQUEO = 'Medición de rendimiento (spec 189)';
export const CREADO_POR = 'rendimiento';

// Fisher-Yates sobre una copia.
function mezclar(lista) {
  const copia = [...lista];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia;
}

// Los valores son generados acá (UUID, números y textos fijos), sin comillas que escapar; se escapan igual por si cambian.
const literal = (texto) => `'${String(texto).replaceAll("'", "''")}'`;

// Devuelve la lista de clienteId para k6, los bloqueados (los primeros de la lista mezclada) y el SQL de la carga, en una sola
// transacción. Teléfono: +549362 y siete dígitos con el número de orden, único y dentro de la restricción E.164 de `clientes`.
export function generarDatos() {
  const perfiles = Array.from({ length: CANTIDAD_CLIENTES }, (_, i) => ({
    clienteId: randomUUID(),
    nombre: `Cliente ${i + 1}`,
    apellido: 'Rendimiento',
    telefono: `+549362${String(i + 1).padStart(7, '0')}`,
  }));
  const clientes = mezclar(perfiles.map((p) => p.clienteId));
  const bloqueados = clientes.slice(0, BLOQUEADOS);

  const filasClientes = perfiles.map((p) => `(${[p.clienteId, p.nombre, p.apellido, p.telefono].map(literal).join(', ')})`);
  const filasBloqueos = bloqueados.map((id) => `(${[randomUUID(), id, MOTIVO_BLOQUEO, CREADO_POR].map(literal).join(', ')})`);
  const sql = [
    'BEGIN;',
    `INSERT INTO clientes (cliente_id, nombre, apellido, telefono) VALUES\n${filasClientes.join(',\n')};`,
    `INSERT INTO bloqueos_cliente (bloqueo_id, cliente_id, motivo, creado_por) VALUES\n${filasBloqueos.join(',\n')};`,
    'COMMIT;',
    '',
  ].join('\n');

  return { clientes, bloqueados, sql };
}
