// Tipos de informe.mjs, para las pruebas en TypeScript (spec 189).
export declare const META_P95_MS: number;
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
