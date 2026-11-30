import { TITULOS, type Pantalla, type Rol, type Ruta } from '../rutas.js';

// El menú lateral según el rol (T17). Cada rol ve sus pantallas de la app; las herramientas de quien evalúa van aparte, en el
// espacio de evaluación (spec 155, RNF-15.155.2). «Calificar» no está en ningún menú porque se llega desde un viaje del
// historial. La cuenta del cliente empieza por Inicio, su entrada (spec 119, RF-2.1.119.2), y sus etiquetas son las de la maqueta
// de #119; los títulos de las pantallas siguen siendo los de `TITULOS` (plan de la 119, Decisiones).
export type ElementoDeMenu = { pantalla: Pantalla; etiqueta: string };
export type GrupoDeMenu = { titulo: string; elementos: ElementoDeMenu[] };

const elemento = (pantalla: Pantalla, etiqueta = TITULOS[pantalla]): ElementoDeMenu => ({ pantalla, etiqueta });

// Las herramientas de todos los roles. El SERVICIO suma la suya, Otro módulo, delante: es su única pantalla (spec 155).
const GENERALES: ElementoDeMenu[] = [elemento('detalle-tecnico'), elemento('m6-simulado'), elemento('demostracion')];
const OTRO_MODULO = elemento('otro-modulo', 'Consultar estado de cuenta');
const DE_EVALUACION: ReadonlySet<Pantalla> = new Set([OTRO_MODULO, ...GENERALES].map(e => e.pantalla));

// El SERVICIO no tiene grupo: no tiene pantallas de app, y por eso tampoco ve «Volver a la app» (spec 155, plan).
const PROPIO: Record<Exclude<Rol, 'SERVICIO'>, GrupoDeMenu> = {
  CLIENTE: {
    titulo: 'Mi cuenta',
    elementos: [
      elemento('inicio'),
      elemento('perfil'),
      elemento('direcciones', 'Direcciones'),
      elemento('preferencias'),
      elemento('historial', 'Mis viajes'),
      elemento('calificaciones', 'Calificaciones'),
      elemento('estado-cuenta'),
    ],
  },
  OPERADOR: { titulo: 'Operación', elementos: [elemento('operador', 'Bloqueos de clientes')] },
  // El CONDUCTOR no tiene pantallas en M2: entra al perfil para ver el 403.
  CONDUCTOR: { titulo: 'Conductor', elementos: [elemento('perfil', 'Perfil de un cliente')] },
};

export function menuDe(rol: Rol | undefined): GrupoDeMenu[] {
  if (rol === undefined) return [{ titulo: 'Panel', elementos: [elemento('ingresar')] }];
  return rol === 'SERVICIO' ? [] : [PROPIO[rol]];
}

// Las herramientas del espacio de evaluación según la identidad simulada (spec 155, RNF-15.155.2). Sin sesión no hay ninguna.
export function herramientasDe(rol: Rol | undefined): ElementoDeMenu[] {
  if (rol === undefined) return [];
  return rol === 'SERVICIO' ? [OTRO_MODULO, ...GENERALES] : [...GENERALES];
}

// Si la pantalla es una de las herramientas: la barra lateral se dibuja en su variante grafito (spec 155, T2).
export const esEvaluacion = (pantalla: Ruta['pantalla']): boolean => DE_EVALUACION.has(pantalla as Pantalla);

// Adónde lleva «Evaluación»: la primera herramienta del rol. No hay pantalla índice (spec 155, plan, Decisiones).
export const entradaDeEvaluacion = (rol: Rol): Pantalla => herramientasDe(rol)[0]!.pantalla;

// El elemento del menú que se marca como actual: la pantalla misma, salvo «Calificar», que pertenece al historial.
export function marcadaEn(ruta: Ruta): Pantalla | undefined {
  if (ruta.pantalla === 'raiz' || ruta.pantalla === 'no-encontrada') return undefined;
  return ruta.pantalla === 'calificar' ? 'historial' : ruta.pantalla;
}
