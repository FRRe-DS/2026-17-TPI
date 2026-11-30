import { useId } from 'react';
import type { NombreDelCliente } from '../logica/bloqueos.js';
import type { EstadoCarga } from '../logica/estados.js';
import { ErrorDeM2 } from './error-de-m2.js';
import estilos from './identidad-del-cliente.module.css';

type Props = {
  clienteId: string;
  estado: EstadoCarga<NombreDelCliente>;
  alReintentar: () => void;
};

// A quién consulta el operador, arriba de la ficha (spec 155, RF-2.6.155.1). Dibuja solo el nombre y el apellido, aunque le llegue
// el perfil entero (RNF-19.155.1). Un nombre largo se recorta con «…» por CSS y queda completo en el DOM para los lectores; el
// diálogo de bloqueo lo muestra sin recortar. Si el perfil falló, el UUID en su lugar, con el error de M2 y «Reintentar»: la cuenta
// y los bloqueos se siguen operando (RF-2.6.155.2).
export function IdentidadDelCliente({ clienteId, estado, alReintentar }: Props) {
  const id = useId();
  return (
    <section className={estilos.identidad} aria-labelledby={`${id}-etiqueta`}>
      <p id={`${id}-etiqueta`} className={estilos.etiqueta}>
        Cliente consultado
      </p>
      {estado.fase === 'listo' ? (
        <p className={estilos.nombre}>{`${estado.datos.nombre} ${estado.datos.apellido}`}</p>
      ) : estado.fase === 'error' ? (
        <>
          <p className={estilos.uuid}>{clienteId}</p>
          <div role="alert" className={estilos.error}>
            <ErrorDeM2 error={estado.error} mensaje="No se pudo obtener el nombre del cliente." alReintentar={alReintentar} />
          </div>
        </>
      ) : (
        <p className={estilos.cargando} aria-busy="true">
          Cargando…
        </p>
      )}
    </section>
  );
}
