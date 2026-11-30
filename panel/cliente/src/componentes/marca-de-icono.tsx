import type { Pantalla } from '../rutas.js';
import { IconoDeMenu } from './iconos-menu.js';
import estilos from './marca-de-icono.module.css';

// El trazo de una sección del menú dentro de un círculo del acento tenue, como las filas de «Tu cuenta» en la maqueta de #119 (spec
// 119). Es decorativo: lo que dice la fila lo dice su texto. Lo usa Inicio; Direcciones, Mis viajes y Calificaciones todavía tienen
// su copia en su propio CSS (guía de T9).
export function MarcaDeIcono({ pantalla }: { pantalla: Pantalla }) {
  return (
    <span className={estilos.marca}>
      <IconoDeMenu pantalla={pantalla} className={estilos.icono} />
    </span>
  );
}
