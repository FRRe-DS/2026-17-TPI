import { useEffect, useId } from 'react';
import type { ErrorDeApi } from '../api/errores.js';
import type { ApiM2 } from '../api/m2.js';
import { DependenciaNoDisponible } from '../componentes/dependencia-no-disponible.js';
import { ErrorDeM2 } from '../componentes/error-de-m2.js';
import { EstadoPantalla } from '../componentes/estado-pantalla.js';
import { MarcaDeIcono } from '../componentes/marca-de-icono.js';
import { Titulo } from '../componentes/titulo.js';
import type { Sesion } from '../fuentes/fuente-de-sesion.js';
import type { components } from '../generado/contrato.js';
import { usarCarga } from '../hooks/usar-carga.js';
import type { EstadoCarga } from '../logica/estados.js';
import { cargasDeInicio, franjaDeEstado, saludo, viajesDeInicio } from '../logica/inicio.js';
import { perfilActual } from '../logica/perfil-actual.js';
import { enlace, TITULOS, type Pantalla } from '../rutas.js';
import { FilaDeViaje } from './historial.js';
import estilos from './inicio.module.css';

type Cliente = components['schemas']['Cliente'];
type EstadoCuenta = components['schemas']['EstadoCuenta'];
type PaginaViajes = components['schemas']['PaginaViajes'];

type Props = {
  api: ApiM2;
  sesion: Sesion;
  // Lo que dice el encabezado de la fuente de los viajes («simulado, pendiente de M6», «M6 simulado»); sin valor, M6 es el real.
  etiquetaDeViajes?: string | undefined;
};

const BAJADA = 'Gestioná tu cuenta y tus viajes.';

// Inicio (spec 119, RF-2.1.83.4): el saludo, la franja del estado de cuenta, los últimos viajes y los accesos de la cuenta, como la
// maqueta de #119 sin lo que M2 no entrega (guía de T5). Primero el perfil; si no existe, solo el aviso (RF-2.1.119.3). Si existe, el
// estado de cuenta y los viajes cargan a la vez y cada uno con su estado: M6 caído solo afecta a los viajes (RF-2.4.83.2).
export function Inicio({ api, sesion, etiquetaDeViajes }: Props) {
  const { estado, reintentar } = usarCarga(cargasDeInicio(api, sesion.sub).perfil.cargar, [api, sesion.sub]);
  const perfil = estado.fase === 'listo' && estado.datos.tipo === 'existente' ? estado.datos.perfil : undefined;

  // Inicio también pone el nombre en el encabezado (RNF-15.119.7), como Mi perfil.
  useEffect(() => {
    if (perfil !== undefined) perfilActual.publicar(perfil);
  }, [perfil]);

  return (
    <>
      {/* El `h1` es el mismo desde el primer momento, así conserva el foco que le da el marco: dice «Inicio» y, con el perfil, saluda.
          Un nombre largo se recorta a la vista y se lee entero. */}
      <Titulo bajada={BAJADA}>{perfil === undefined ? TITULOS.inicio : <span className={estilos.saludo}>{saludo(perfil.nombre)}</span>}</Titulo>
      <EstadoPantalla estado={estado} vacio="No hay perfil para mostrar." alReintentar={reintentar}>
        {(resultado) =>
          resultado.tipo === 'sin-perfil' ? (
            <SinPerfil error={resultado.error} alReintentar={reintentar} />
          ) : (
            <CargasDeInicio api={api} sesion={sesion} perfil={resultado.perfil} etiquetaDeViajes={etiquetaDeViajes} />
          )
        }
      </EstadoPantalla>
    </>
  );
}

// Lo que se pide con el perfil ya cargado. Es un componente aparte para que sus dos cargas existan solo si hay perfil.
function CargasDeInicio({ api, sesion, perfil, etiquetaDeViajes }: Props & { perfil: Cliente }) {
  const cargas = cargasDeInicio(api, sesion.sub);
  const cuenta = usarCarga(cargas.cuenta.cargar, [api, sesion.sub]);
  const viajes = usarCarga(cargas.viajes.cargar, [api, sesion.sub], cargas.viajes.esVacio);
  return (
    <SeccionesDeInicio
      perfil={perfil}
      cuenta={cuenta.estado}
      alReintentarCuenta={cuenta.reintentar}
      viajes={viajes.estado}
      alReintentarViajes={viajes.reintentar}
      etiquetaDeViajes={etiquetaDeViajes}
    />
  );
}

// Una identidad simulada sin perfil (RF-2.1.119.3): una frase que dice dónde se crea y el `404` de M2, como lo muestra Mi perfil.
// Decidido por Lautaro el 2026-11-28 (guía de T5): el modo de desarrollo crea clientes desde Ingresar, no desde acá.
export function SinPerfil({ error, alReintentar }: { error: ErrorDeApi; alReintentar: () => void }) {
  return (
    <div className={estilos.sinPerfil} role="alert">
      <p className={estilos.invitacion}>Esta identidad todavía no tiene perfil en M2. Para crear uno, cerrá sesión y entrá como cliente nuevo.</p>
      <ErrorDeM2 error={error} alReintentar={alReintentar} />
    </div>
  );
}

type PropsSecciones = {
  perfil: Cliente;
  cuenta: EstadoCarga<EstadoCuenta>;
  alReintentarCuenta: () => void;
  viajes: EstadoCarga<PaginaViajes>;
  alReintentarViajes: () => void;
  etiquetaDeViajes?: string | undefined;
};

// Las secciones de Inicio con lo que trajo cada carga: se dibujan sin pedir nada, y así las prueba la de integración.
export function SeccionesDeInicio({ perfil, cuenta, alReintentarCuenta, viajes, alReintentarViajes, etiquetaDeViajes }: PropsSecciones) {
  const id = useId();
  return (
    <div className={estilos.inicio}>
      <section className={estilos.franja} aria-label="Estado de cuenta">
        <div className={estilos.estadoDeCuenta}>
          <EstadoPantalla estado={cuenta} vacio="No hay estado de cuenta para mostrar." alReintentar={alReintentarCuenta}>
            {(datos) => <EstadoDeLaFranja cuenta={datos} />}
          </EstadoPantalla>
        </div>
        {/* El enlace está siempre: si el estado no llegó, la pantalla de Estado de cuenta lo vuelve a pedir. */}
        <a className={estilos.verEstado} href={enlace('estado-cuenta')}>
          Ver estado de cuenta
        </a>
      </section>

      <div className={estilos.columnas}>
        <section className={estilos.hoja} aria-labelledby={`${id}-viajes`}>
          <div className={estilos.cabecera}>
            <h2 id={`${id}-viajes`}>Últimos viajes</h2>
          </div>
          <div className={estilos.cuerpo}>
            <EstadoPantalla
              estado={viajes}
              vacio="Todavía no tenés viajes."
              alReintentar={alReintentarViajes}
              errorPropio={(error, alReintentar) =>
                error.estado === 503 ? <DependenciaNoDisponible error={error} que="La lista de viajes" alReintentar={alReintentar} /> : undefined
              }
            >
              {(pagina) => (
                // La fila de Mis viajes: «Calificar» con la regla de hoy y «Calificado» con el enlace a Calificaciones, sin puntaje ni
                // fechas que M2 no informe (RF-2.4.83.1, RF-2.5.83.3).
                <ul className={estilos.lista} data-escalonar>
                  {viajesDeInicio(pagina).map((viaje) => (
                    <FilaDeViaje key={viaje.viajeId} viaje={viaje} />
                  ))}
                </ul>
              )}
            </EstadoPantalla>
          </div>
        </section>

        <section className={estilos.hoja} aria-labelledby={`${id}-cuenta`}>
          <div className={estilos.cabecera}>
            <h2 id={`${id}-cuenta`}>Tu cuenta</h2>
          </div>
          <ul className={estilos.accesos} data-escalonar>
            <Acceso pantalla="perfil" titulo="Perfil" detalle={`${perfil.nombre} ${perfil.apellido}`} />
            <Acceso pantalla="direcciones" titulo="Direcciones" detalle="Ver mis direcciones" />
            <Acceso pantalla="preferencias" titulo="Preferencias" detalle="Configurar" />
          </ul>
        </section>
      </div>

      {etiquetaDeViajes !== undefined && (
        // Los viajes de M6 simulado se identifican (RF-2.4.83.1), como en el pie de la maqueta.
        <p className={estilos.simulados}>
          <svg className={estilos.info} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 11v5.5M12 7.75v.1" />
          </svg>
          Viajes de prueba · {etiquetaDeViajes}
        </p>
      )}
    </div>
  );
}

// El estado con palabras y un punto de color, y al lado cuántos bloqueos vigentes hay (RF-2.6.83.1): el color solo no alcanza.
function EstadoDeLaFranja({ cuenta }: { cuenta: EstadoCuenta }) {
  const { bloqueada, estado, detalle } = franjaDeEstado(cuenta);
  return (
    <p className={estilos.estado}>
      <span className={bloqueada ? estilos.bloqueada : estilos.activa}>{estado}</span>
      <span className={estilos.detalle}>{detalle}</span>
    </p>
  );
}

// Una fila de «Tu cuenta»: todo el renglón es el enlace, con el trazo de la sección, su nombre, una línea de ayuda y la flecha.
function Acceso({ pantalla, titulo, detalle }: { pantalla: Pantalla; titulo: string; detalle: string }) {
  return (
    <li>
      <a className={estilos.acceso} href={enlace(pantalla)}>
        <MarcaDeIcono pantalla={pantalla} />
        <span className={estilos.textoDeAcceso}>
          <span className={estilos.tituloDeAcceso}>{titulo}</span>
          <span className={estilos.detalleDeAcceso}>{detalle}</span>
        </span>
        <svg className={estilos.flecha} viewBox="0 0 20 20" aria-hidden="true" focusable="false">
          <path d="M8 5l5 5-5 5" />
        </svg>
      </a>
    </li>
  );
}
