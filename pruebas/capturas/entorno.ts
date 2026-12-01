import { crearEntorno } from '../entorno-real/entorno.js';

// El entorno de las capturas en modo real (spec 120, RNF-15.120.1): proyecto y puertos propios, que no chocan con el recorrido de
// entrega (380xx), `front-keycloak` (28xxx), el panel de desarrollo (8083) ni `big-brain` (8081). Usa la vida del acceso del realm.
export const ENTORNO = crearEntorno({ proyecto: 'm2-capturas', puertos: { panel: 38283, keycloak: 38280, m2: 38282, rabbitmq: 38872 }, keycloak: 'propio' });
