import { useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { herramientasDe, marcadaEn, menuDe, type GrupoDeMenu } from '../logica/menu.js';
import { claveDeRuta, enlace, type Pantalla, type Rol, type Ruta } from '../rutas.js';
import { IconoDeMenu } from './iconos-menu.js';
import estilos from './menu-lateral.module.css';
import { SelectorTema } from './selector-tema.js';

type Props = { rol: Rol | undefined; ruta: Ruta; modoReal?: boolean };

// Desde este ancho el menú es la barra lateral y no hay botón «Menú» (el mismo corte que `menu-lateral.module.css`).
const ESCRITORIO = '(min-width: 960px)';

// La barra lateral bordó (spec 119, RNF-15.83.1, RNF-15.119.1): las secciones del rol con su ícono, la actual marcada y el
// selector de tema al pie. Debajo de 960 px queda arriba, plegada detrás de «Menú».
export function MenuLateral({ rol, ruta, modoReal = false }: Props) {
  const idMenu = useId();
  const boton = useRef<HTMLButtonElement>(null);
  const [abiertoEn, setAbiertoEn] = useState<string | undefined>(undefined);
  // El menú abierto en el teléfono se cierra solo al cambiar de ruta, también con «atrás».
  const abierto = abiertoEn === claveDeRuta(ruta);
  const marcada = marcadaEn(ruta);
  // Hasta que la T2 de la spec 155 arme el espacio de evaluación, en el modo de desarrollo las herramientas siguen al final de la
  // barra, así ninguna pantalla queda sin enlace. En el modo real no aparecen (RNF-12.155.1).
  const herramientas = modoReal ? [] : herramientasDe(rol);
  const grupos: GrupoDeMenu[] = herramientas.length === 0 ? menuDe(rol) : [...menuDe(rol), { titulo: 'Herramientas', elementos: herramientas }];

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
    <aside className={estilos.lateral} onKeyDown={cerrarConEscape}>
      <div className={estilos.barra}>
        <p className={estilos.marca}>
          <span className={estilos.modulo}>M2</span> <span className={estilos.nombre}>Clientes</span>
        </p>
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
          <SelectorTema />
          <p className={estilos.firma}>TPI 2026 · Grupo 17</p>
        </div>
      </nav>
    </aside>
  );
}
