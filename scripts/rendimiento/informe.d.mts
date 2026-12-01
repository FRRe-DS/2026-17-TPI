// Tipos de informe.mjs, para las pruebas en TypeScript (spec 189).
export declare const META_P95_MS: number;
export declare const USUARIOS_VIRTUALES: number;
export declare const DURACION_S: number;
export declare const CORTE_S: number;
export declare const CLIENTE_SERVICIO: string;
export declare const SCOPE_SERVICIO: string;
export declare const COMANDO: string;
export declare const IMAGEN_K6: string;
export declare const METRICA_DURACION: string;
export declare const METRICA_CONSULTAS: string;
export declare const METRICA_ERRORES: string;

/** Los números de una corrida de k6. Latencias en milisegundos. */
export interface Corrida {
  consultas: number;
  porSegundo: number;
  p50: number;
  p95: number;
  p99: number;
  max: number;
  /** Cantidad por código HTTP (0 = sin respuesta), solo los mayores que 0. */
  errores: Record<string, number>;
}

export interface Veredicto {
  cumple: boolean;
  /** Por qué no se cumple; vacío si se cumple. */
  motivos: string[];
}

export declare function leerCorrida(resumen: unknown): Corrida;
export declare function totalDeErrores(corrida: Corrida): number;
export declare function veredicto(corridas: { conCache: Corrida; sinCache?: Corrida }): Veredicto;
export declare function redondear(valor: number): number;

/** Dónde y con qué se midió (RNF-16.189.5). */
export interface Condiciones {
  /** ISO 8601. */
  fecha: string;
  commit: string;
  cambiosSinCommitear: boolean;
  procesador: string;
  nucleos: number;
  memoriaBytes: number;
  sistema: string;
  node: string;
  docker: string;
  k6: string;
}

export declare function informeMarkdown(datos: { conCache: Corrida; sinCache: Corrida; condiciones: Condiciones; veredicto: Veredicto }): string;
export declare function ocultar(texto: string, secretos: readonly (string | undefined)[]): string;
