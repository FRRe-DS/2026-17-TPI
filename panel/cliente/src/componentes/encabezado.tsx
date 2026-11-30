import { useId, useSyncExternalStore } from 'react';
import type { Sesion } from '../fuentes/fuente-de-sesion.js';
import { iniciales } from '../logica/iniciales.js';
import { perfilActual } from '../logica/perfil-actual.js';
import type { Espacio } from '../logica/permisos-reales.js';
import estilos from './encabezado.module.css';

// Cada fuente simulada con su nombre corto: «Sesión: simulado, pendiente de M1» (RNF-12.7).
export type Etiqueta = { de: string; texto: string };

type Props = {
  sesion: Sesion | undefined;
  etiquetas: Etiqueta[];
  alCerrarSesion: () => void;
  modoReal?: boolean;
  // El selector de espacio de la spec 083 (modo real, roles CLIENTE y OPERADOR): solo si la persona tiene los dos.
  espacio?: SelectorDeEspacio | undefined;
};

export type SelectorDeEspacio = { actual: Espacio; elegir: (espacio: Espacio) => void };

const ESPACIOS: { valor: Espacio; etiqueta: string }[] = [
  { valor: 'CLIENTE', etiqueta: 'Mi cuenta' },
  { valor: 'OPERADOR', etiqueta: 'Operación' },
];

// El encabezado de toda vista: la banda de entorno de prueba (RNF-12.7 de la 071) y, con sesión, quién es (spec 119,
// RNF-15.119.7). Con el perfil cargado, el círculo con las iniciales y el nombre; sin él, el identificador de la sesión. En el modo
// de desarrollo, además, el rol y el identificador de la sesión simulada. Sin migas de pan ni menú de usuario.
export function Encabezado({ sesion, etiquetas, alCerrarSesion, modoReal = false, espacio }: Props) {
  const idEspacio = useId();
  const perfil = useSyncExternalStore(perfilActual.suscribir, perfilActual.actual, perfilActual.actual);
  const nombre = perfil === undefined ? '' : `${perfil.nombre} ${perfil.apellido}`.trim();
  return (
    <header className={estilos.encabezado}>
      {/* La banda de entorno de prueba (RNF-12.7): en toda vista, arriba de todo, dice qué fuentes son simuladas. */}
      <div className={estilos.banda}>
        <svg className={estilos.icono} viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 3 2.5 20h19L12 3Z" />
          <path d="M12 10v4M12 17.2v.1" />
        </svg>
        <div className={estilos.texto}>
          <b>Entorno de prueba.</b>{' '}
          <ul className={estilos.etiquetas} aria-label="Fuentes simuladas">
            {etiquetas.map(({ de, texto }) => (
              <li key={de} className={estilos.etiqueta}>
                {de}: {texto}
              </li>
            ))}
          </ul>
        </div>
      </div>
      {sesion !== undefined && (
        <div className={estilos.sesion}>
          {nombre !== '' && (
            <span className={estilos.persona}>
              <span className={estilos.iniciales} aria-hidden="true">
                {iniciales(perfil!.nombre, perfil!.apellido)}
              </span>
              {/* Un nombre de 100 caracteres se corta con puntos suspensivos; el texto completo queda para el lector de pantalla. */}
              <span className={estilos.nombre} title={nombre}>
                {nombre}
              </span>
            </span>
          )}
          {!modoReal && <span className={estilos.rol}>{sesion.rol}</span>}
          {(!modoReal || nombre === '') && (
            <span className={estilos.sub} title={sesion.sub}>
              {sesion.sub}
            </span>
          )}
          {espacio !== undefined && (
            <span className={estilos.espacio}>
              <label htmlFor={idEspacio}>Espacio</label>
              <select id={idEspacio} value={espacio.actual} onChange={(evento) => espacio.elegir(evento.target.value as Espacio)}>
                {ESPACIOS.map(({ valor, etiqueta }) => (
                  <option key={valor} value={valor}>
                    {etiqueta}
                  </option>
                ))}
              </select>
            </span>
          )}
          <button type="button" className={estilos.cerrar} onClick={alCerrarSesion}>
            Cerrar sesión
          </button>
        </div>
      )}
    </header>
  );
}
