import type { ReactNode } from 'react';
import { usarTema } from '../hooks/usar-tema.js';
import type { Tema } from '../logica/tema.js';
import estilos from './selector-tema.module.css';

// El selector Claro/Oscuro del pie de la barra lateral, que en el teléfono queda dentro del menú (spec 119, RNF-15.119.2). Dos
// botones con `aria-pressed`: queda apretado el tema que se ve, también mientras sigue al sistema. Elegir uno lo guarda.
const OPCIONES: { tema: Tema; etiqueta: string; trazo: ReactNode }[] = [
  {
    tema: 'claro',
    etiqueta: 'Claro',
    trazo: (
      <>
        <circle cx="10" cy="10" r="3.25" />
        <path d="M10 2.5v1.75M10 15.75v1.75M2.5 10h1.75M15.75 10h1.75M4.7 4.7l1.24 1.24M14.06 14.06l1.24 1.24M4.7 15.3l1.24-1.24M14.06 5.94l1.24-1.24" />
      </>
    ),
  },
  { tema: 'oscuro', etiqueta: 'Oscuro', trazo: <path d="M15.75 12.4A6.5 6.5 0 0 1 7.6 4.25a6.5 6.5 0 1 0 8.15 8.15z" /> },
];

export function SelectorTema() {
  const { tema, elegir } = usarTema();
  return (
    <div role="group" aria-label="Tema" className={estilos.selector}>
      {OPCIONES.map((opcion) => (
        <button
          key={opcion.tema}
          type="button"
          className={estilos.opcion}
          aria-pressed={tema === opcion.tema}
          onClick={() => elegir(opcion.tema)}
        >
          <svg className={estilos.icono} viewBox="0 0 20 20" aria-hidden="true" focusable="false">
            {opcion.trazo}
          </svg>
          {opcion.etiqueta}
        </button>
      ))}
    </div>
  );
}
