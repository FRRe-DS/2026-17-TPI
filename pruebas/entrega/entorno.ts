import { crearEntorno } from '../entorno-real/entorno.js';

// El entorno del recorrido de entrega (spec 120, RNF-07.120.3): proyecto y puertos propios, que no chocan con `front-keycloak`
// (28xxx), las capturas (382xx), el panel de desarrollo (8083) ni `big-brain` (8081). Usa la vida del acceso del realm.
// Con `ENTREGA_KEYCLOAK=compartido`, el mismo recorrido corre contra la imagen del Keycloak del consorcio (RNF-07.120.5). Ese
// entorno publica el panel en 8083, porque `m2-front` del realm compartido solo acepta volver ahí.
export const COMPARTIDO = process.env.ENTREGA_KEYCLOAK === 'compartido';

export const ENTORNO = COMPARTIDO
  ? crearEntorno({ proyecto: 'm2-entrega-compartido', puertos: { panel: 8083, keycloak: 38180, m2: 38182, rabbitmq: 38772 }, keycloak: 'compartido' })
  : crearEntorno({ proyecto: 'm2-entrega', puertos: { panel: 38083, keycloak: 38080, m2: 38082, rabbitmq: 38672 }, keycloak: 'propio' });
