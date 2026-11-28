import { ErrorDeApi } from '../api/errores.js';
import type { ApiM2 } from '../api/m2.js';
import type { components } from '../generado/contrato.js';
import { estaBloqueado } from './cuenta.js';

// Lo que muestra y lo que pide Inicio (spec 119, RF-2.1.83.4, RF-2.1.119.3, RF-2.6.83.1), sin React. La pantalla conecta las tres
// cargas con `usarCarga`; la prueba de integración las corre igual, con `crearCarga`, contra M2.

type Cliente = components['schemas']['Cliente'];
type EstadoCuenta = components['schemas']['EstadoCuenta'];
type PaginaViajes = components['schemas']['PaginaViajes'];
type Viaje = components['schemas']['ViajeResumen'];

// «Últimos viajes» es la primera página del historial pedida con este tamaño (RF-2.1.83.4); el contrato admite de 1 a 100.
export const VIAJES_DE_INICIO = 5;

// Los viajes que se muestran: los de la página, hasta 5 y en el orden de M2. Si M2 mandara más, sobran.
export const viajesDeInicio = (pagina: Pick<PaginaViajes, 'items'>): Viaje[] => pagina.items.slice(0, VIAJES_DE_INICIO);

// La franja del estado de cuenta: «Cuenta activa · Sin bloqueos vigentes» o «Cuenta bloqueada · N bloqueos vigentes». Si está
// bloqueada lo dice el estado que informa M2, como en Estado de cuenta; la cantidad sale de la lista de vigentes.
export type Franja = { bloqueada: boolean; estado: string; detalle: string };
export function franjaDeEstado(cuenta: Pick<EstadoCuenta, 'estado' | 'bloqueosVigentes'>): Franja {
  const cantidad = cuenta.bloqueosVigentes.length;
  const detalle = cantidad === 0 ? 'Sin bloqueos vigentes' : cantidad === 1 ? '1 bloqueo vigente' : `${cantidad} bloqueos vigentes`;
  const bloqueada = estaBloqueado(cuenta);
  return { bloqueada, estado: bloqueada ? 'Cuenta bloqueada' : 'Cuenta activa', detalle };
}

// «Hola, Ana». El nombre va entero aunque sea largo: lo recorta el CSS con puntos suspensivos y el lector de pantalla lo lee completo.
export function saludo(nombre: string): string {
  const limpio = nombre.trim();
  return limpio === '' ? 'Hola' : `Hola, ${limpio}`;
}

// El perfil de Inicio. Un `404` no es un error de la carga sino una respuesta: la identidad simulada no tiene perfil, y entonces Inicio
// no pide nada más (RF-2.1.119.3), porque el estado de cuenta y los viajes también darían `404`. Se guarda el error para mostrarlo
// como lo muestra Mi perfil.
export type PerfilDeInicio = { tipo: 'existente'; perfil: Cliente } | { tipo: 'sin-perfil'; error: ErrorDeApi };

type ApiDeInicio = Pick<ApiM2, 'obtenerCliente' | 'obtenerEstadoCuenta' | 'listarHistorialViajes'>;

// Las tres cargas de Inicio, cada una con su estado (carga, vacío y error por sección). La pantalla pide el perfil primero y, solo si
// existe, el estado de cuenta y los viajes, en paralelo.
export function cargasDeInicio(api: ApiDeInicio, sub: string) {
  return {
    perfil: {
      cargar: async (senal: AbortSignal): Promise<PerfilDeInicio> => {
        try {
          return { tipo: 'existente', perfil: await api.obtenerCliente(sub, { senal }) };
        } catch (error) {
          if (error instanceof ErrorDeApi && error.estado === 404) return { tipo: 'sin-perfil', error };
          throw error;
        }
      },
    },
    cuenta: {
      cargar: (senal: AbortSignal): Promise<EstadoCuenta> => api.obtenerEstadoCuenta(sub, { senal }),
    },
    viajes: {
      cargar: (senal: AbortSignal): Promise<PaginaViajes> => api.listarHistorialViajes(sub, { page: 0, size: VIAJES_DE_INICIO }, { senal }),
      // Sin viajes en todo el historial, «Todavía no tenés viajes».
      esVacio: (pagina: PaginaViajes): boolean => pagina.totalElementos === 0,
    },
  };
}
