import type { ReactNode } from 'react';
import type { Pantalla } from '../rutas.js';

// Los íconos del menú lateral (spec 119, plan, Decisiones): trazos SVG dibujados acá, sin librería ni archivos de terceros, que
// la política de seguridad no admite. Son decorativos (`aria-hidden`): el nombre de cada sección lo da su texto. Grilla de 20×20,
// con trazo del color del texto.
const TRAZOS: Record<Pantalla, ReactNode> = {
  ingresar: <path d="M11 4h4.5v12H11M3.5 10h8M8.5 7l3 3-3 3" />,
  inicio: <path d="M3.25 9.25 10 3.5l6.75 5.75M5 7.75v8.75h3.75V12.5h2.5v4h3.75V7.75" />,
  perfil: (
    <>
      <circle cx="10" cy="7" r="3.25" />
      <path d="M3.75 16.75c.9-3.1 3.3-4.75 6.25-4.75s5.35 1.65 6.25 4.75" />
    </>
  ),
  direcciones: (
    <>
      <path d="M10 17.5s-5.5-5-5.5-9.25a5.5 5.5 0 0 1 11 0C15.5 12.5 10 17.5 10 17.5z" />
      <circle cx="10" cy="8.25" r="2" />
    </>
  ),
  preferencias: (
    <>
      <path d="M3 6h8M15 6h2M3 14h2M9 14h8" />
      <circle cx="13" cy="6" r="2" />
      <circle cx="7" cy="14" r="2" />
    </>
  ),
  historial: (
    <>
      <circle cx="5" cy="15" r="2" />
      <circle cx="15" cy="5" r="2" />
      <path d="M7 15h5.5a2.5 2.5 0 0 0 0-5h-5a2.5 2.5 0 0 1 0-5H13" />
    </>
  ),
  calificar: <path d="M10 3.25l2.1 4.25 4.65.7-3.37 3.28.8 4.65L10 13.93l-4.18 2.2.8-4.65-3.37-3.28 4.65-.7z" />,
  calificaciones: <path d="M10 3.25l2.1 4.25 4.65.7-3.37 3.28.8 4.65L10 13.93l-4.18 2.2.8-4.65-3.37-3.28 4.65-.7z" />,
  'estado-cuenta': (
    <>
      <path d="M10 2.75l6 2.25v4.5c0 3.9-2.6 6.6-6 7.75-3.4-1.15-6-3.85-6-7.75V5z" />
      <path d="M7.5 10l1.75 1.75 3.5-3.5" />
    </>
  ),
  operador: (
    <>
      <rect x="4.5" y="9" width="11" height="8" rx="1.5" />
      <path d="M7 9V6.5a3 3 0 0 1 6 0V9" />
    </>
  ),
  'otro-modulo': <path d="M4 7h11l-3-3M16 13H5l3 3" />,
  'detalle-tecnico': <path d="M7 6l-4 4 4 4M13 6l4 4-4 4" />,
  'm6-simulado': <path d="M8 3h4M9 3v5l-4.5 7.5a1 1 0 0 0 .9 1.5h9.2a1 1 0 0 0 .9-1.5L11 8V3" />,
  demostracion: (
    <>
      <circle cx="10" cy="10" r="7" />
      <path d="M8.5 7.25l4 2.75-4 2.75z" />
    </>
  ),
};

export function IconoDeMenu({ pantalla, className }: { pantalla: Pantalla; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      {TRAZOS[pantalla]}
    </svg>
  );
}
