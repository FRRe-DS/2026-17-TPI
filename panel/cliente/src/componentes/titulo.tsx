import type { ReactNode } from 'react';
import estilos from './titulo.module.css';

// El título de cada pantalla: un solo `<h1>` por vista, que puede recibir el foco (lo lleva `Marco` al cambiar de ruta). La bajada es
// la frase corta debajo del título, como «Gestioná tu cuenta y tus viajes.» en la maqueta de #119 (spec 119, RNF-15.119.5).
export function Titulo({ children, bajada }: { children: ReactNode; bajada?: string | undefined }) {
  return (
    <>
      <h1 tabIndex={-1}>{children}</h1>
      {bajada !== undefined && <p className={estilos.bajada}>{bajada}</p>}
    </>
  );
}
