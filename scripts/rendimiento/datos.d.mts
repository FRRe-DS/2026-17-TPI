// Tipos de datos.mjs, para las pruebas en TypeScript (spec 189).
export declare const CANTIDAD_CLIENTES: number;
export declare const BLOQUEADOS: number;
export declare const MOTIVO_BLOQUEO: string;
export declare const CREADO_POR: string;

export interface DatosMedicion {
  /** Los clienteId, mezclados: la lista que consulta k6. */
  clientes: string[];
  /** Los clienteId con un bloqueo vigente (los primeros de `clientes`). */
  bloqueados: string[];
  /** La carga en una sola transacción. */
  sql: string;
}

export declare function generarDatos(): DatosMedicion;
