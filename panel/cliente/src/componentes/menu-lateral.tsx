import { useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { entradaDeEvaluacion, esEvaluacion, herramientasDe, marcadaEn, menuDe, type GrupoDeMenu } from '../logica/menu.js';
import { claveDeRuta, enlace, inicioDe, type Pantalla, type Rol, type Ruta } from '../rutas.js';
import { IconoDeMenu } from './iconos-menu.js';
import estilos from './menu-lateral.module.css';
import { SelectorTema } from './selector-tema.js';

type Props = { rol: Rol | undefined; ruta: Ruta; modoReal?: boolean };

// Desde este ancho el menú es la barra lateral y no hay botón «Menú» (el mismo corte que `menu-lateral.module.css`).
const ESCRITORIO = '(min-width: 960px)';

// La barra lateral bordó (spec 119, RNF-15.83.1, RNF-15.119.1): las secciones del rol con su ícono, la actual marcada y el
// selector de tema al pie. Debajo de 960 px queda arriba, plegada detrás de «Menú».
//
// Tiene dos variantes (spec 155, RNF-15.155.2). En la app muestra el menú del rol y, solo en el modo de desarrollo, el acceso
// «Evaluación» al pie. En una herramienta muestra el espacio de evaluación: la barra en grafito, la etiqueta «Evaluación», las
// herramientas del rol y «Volver a la app», que no aparece si el rol no tiene pantallas de app (el SERVICIO). El menú del teléfono,
// Escape, el foco y el selector de tema son los mismos en las dos (RNF-15.155.3). En el modo real no hay espacio de evaluación ni
// herramientas en la barra (RNF-12.155.1): Detalle técnico se abre solo por su dirección, con la barra de la app.

type Cambio = { pantalla: Pantalla; etiqueta: string; trazo: 'evaluacion' | 'volver' };
export function MenuLateral({ rol, ruta, modoReal = false }: Props) {
  const idMenu = useId();
  const boton = useRef<HTMLButtonElement>(null);
  const [abiertoEn, setAbiertoEn] = useState<string | undefined>(undefined);
  // El menú abierto en el teléfono se cierra solo al cambiar de ruta, también con «atrás».
  const abierto = abiertoEn === claveDeRuta(ruta);
  const marcada = marcadaEn(ruta);
  const herramientas = modoReal ? [] : herramientasDe(rol);
  const enEvaluacion = rol !== undefined && herramientas.length > 0 && esEvaluacion(ruta.pantalla);
  const grupos: GrupoDeMenu[] = enEvaluacion ? [{ titulo: 'Herramientas', elementos: herramientas }] : menuDe(rol);
  // El enlace al pie que cambia de espacio: a la primera herramienta desde la app, o al inicio del rol desde la evaluación.
  let cambio: Cambio | undefined;
  if (rol !== undefined && !enEvaluacion && herramientas.length > 0) {
    cambio = { pantalla: entradaDeEvaluacion(rol), etiqueta: 'Evaluación', trazo: 'evaluacion' };
  } else if (rol !== undefined && enEvaluacion && menuDe(rol).length > 0) {
    cambio = { pantalla: inicioDe(rol), etiqueta: 'Volver a la app', trazo: 'volver' };
  }

  // Al pasar a 960 px o más (rotar el teléfono, agrandar la ventana) el menú desplegable se cierra: queda la barra lateral.
  useEffect(() => {
    const escritorio = window.matchMedia?.(ESCRITORIO);
    if (escritorio === undefined) return;
    const alCambiar = () => {
      if (escritorio.matches) setAbiertoEn(undefined);
    };
    escritorio.addEventListener('change', alCambiar);
    return () => escritorio.removeEventListener('change', alCambiar);
  }, []);

  const cerrarYVolverAlBoton = () => {
    setAbiertoEn(undefined);
    boton.current?.focus();
  };

  const cerrarConEscape = (evento: KeyboardEvent) => {
    if (evento.key !== 'Escape' || !abierto) return;
    cerrarYVolverAlBoton();
  };

  // Elegir una sección cierra el menú. Si lleva a otra pantalla, el marco pone el foco en su título (RNF-15.3); si es la misma,
  // no hay pantalla nueva y el foco vuelve a «Menú» (RNF-15.119.1). Si la guardia de cambios sin guardar frenó el clic, el menú
  // queda abierto: al cancelar, el foco vuelve al enlace elegido, que sigue a la vista; al confirmar, lo cierra el cambio de ruta.
  const alElegir = (evento: MouseEvent, pantalla: Pantalla) => {
    if (!abierto || evento.defaultPrevented) return;
    if (claveDeRuta(ruta) === claveDeRuta({ pantalla })) cerrarYVolverAlBoton();
    else setAbiertoEn(undefined);
  };

  return (
    // Escape se escucha en todo el `aside`: el foco puede seguir en «Menú», que está fuera del `nav`, justo después de abrirlo.
    <aside
      className={enEvaluacion ? `${estilos.lateral} ${estilos.evaluacion}` : estilos.lateral}
      data-espacio={enEvaluacion ? 'evaluacion' : 'app'}
      onKeyDown={cerrarConEscape}
    >
      <div className={estilos.barra}>
        <p className={estilos.marca}>
          <span className={estilos.modulo}>M2</span> <span className={estilos.nombre}>Clientes</span>
        </p>
        {enEvaluacion && <p className={estilos.espacio}>Evaluación</p>}
        <button
          ref={boton}
          type="button"
          className={estilos.alternar}
          aria-expanded={abierto}
          aria-controls={idMenu}
          onClick={() => setAbiertoEn(abierto ? undefined : claveDeRuta(ruta))}
        >
          <svg className={estilos.icono} viewBox="0 0 20 20" aria-hidden="true" focusable="false">
            {abierto ? <path d="M5 5l10 10M15 5L5 15" /> : <path d="M3 6h14M3 10h14M3 14h14" />}
          </svg>
          Menú
        </button>
      </div>
      <nav id={idMenu} aria-label="Pantallas" className={abierto ? `${estilos.menu} ${estilos.abierto}` : estilos.menu}>
        {grupos.map((grupo, indice) => (
          <section key={grupo.titulo} className={estilos.seccion} aria-labelledby={`${idMenu}-${indice}`}>
            <h2 id={`${idMenu}-${indice}`} className={estilos.titulo}>
              {grupo.titulo}
            </h2>
            <ul>
              {grupo.elementos.map(({ pantalla, etiqueta }) => (
                <li key={pantalla}>
                  <a
                    href={enlace(pantalla)}
                    className={estilos.elemento}
                    aria-current={marcada === pantalla ? 'page' : undefined}
                    onClick={evento => alElegir(evento, pantalla)}
                  >
                    <IconoDeMenu pantalla={pantalla} className={estilos.iconoSeccion} />
                    {etiqueta}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ))}
        <div className={estilos.pie}>
          {cambio && (
            <a href={enlace(cambio.pantalla)} className={estilos.cambio} onClick={evento => alElegir(evento, cambio.pantalla)}>
              <svg className={estilos.iconoSeccion} viewBox="0 0 20 20" aria-hidden="true" focusable="false">
                {cambio.trazo === 'evaluacion' ? (
                  <path d="M3.5 3.5h5v5h-5zM11.5 3.5h5v5h-5zM3.5 11.5h5v5h-5zM11.5 11.5h5v5h-5z" />
                ) : (
                  <path d="M8.5 5L3.5 10l5 5M4 10h12.5" />
                )}
              </svg>
              {cambio.etiqueta}
            </a>
          )}
          <SelectorTema />
          <p className={estilos.firma}>TPI 2026 · Grupo 17</p>
        </div>
      </nav>
    </aside>
  );
}
