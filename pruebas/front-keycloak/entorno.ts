import { crearEntorno } from '../entorno-real/entorno.js';

// El entorno de las pruebas de modo real de la spec 083, sobre el entorno parametrizable de la spec 120. Sus valores no cambian
// (RNF-07.120.4): proyecto `m2-front-keycloak`, puertos 28083/28080/28082 y 40 s de vida del acceso para probar la renovación.
export const ENTORNO = crearEntorno({ proyecto: 'm2-front-keycloak', puertos: { panel: 28083, keycloak: 28080, m2: 28082, rabbitmq: 28672 },
  keycloak: 'propio', vidaDelAccesoS: 40 });
export const PROYECTO = ENTORNO.proyecto;
export const ORIGEN = ENTORNO.origen;
export const REALM = ENTORNO.realm;
export const envFront = ENTORNO.env;
export const docker = ENTORNO.docker;
export const compose = ENTORNO.compose;
export const describirFallaDocker = ENTORNO.describirFalla;
