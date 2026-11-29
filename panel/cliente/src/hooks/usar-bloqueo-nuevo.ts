import { useContext, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ContextoSesionEditable } from '../componentes/sesion-editable.js';
import { crearBloqueoNuevo, type OpcionesBloqueoNuevo } from '../logica/bloqueo-nuevo.js';
import { usarClaveDeIdempotencia } from './usar-clave-idempotencia.js';

// El alta de un bloqueo con confirmación (spec 155, plan, Alta de un bloqueo), conectada con React. La clave es la del formulario:
// se genera al montarlo y se descarta al desmontarlo (salir de la pantalla o consultar otro cliente). Usa siempre las opciones del
// último render, como `usarAccion`, y con la sesión vencida del modo real no llama a M2.
export function usarBloqueoNuevo(opciones: Omit<OpcionesBloqueoNuevo, 'clave'>) {
  const editable = useContext(ContextoSesionEditable);
  const clave = usarClaveDeIdempotencia();
  const ultimas = useRef(opciones);
  useLayoutEffect(() => {
    ultimas.current = opciones;
  });
  const [alta] = useState(() =>
    crearBloqueoNuevo({
      crear: (campos, idempotencia, senal) => ultimas.current.crear(campos, idempotencia, senal),
      alCrear: () => ultimas.current.alCrear(),
      clave,
      ahora: () => (ultimas.current.ahora ?? (() => new Date()))(),
    }),
  );
  useLayoutEffect(() => alta.detener, [alta]);

  const estado = useSyncExternalStore(alta.suscribir, alta.estado, alta.estado);
  return {
    estado,
    cambiar: alta.cambiar,
    pedir: alta.pedir,
    cancelar: alta.cancelar,
    reabrir: alta.reabrir,
    confirmar: () => void (editable ? alta.confirmar() : undefined),
    reintentar: () => void (editable ? alta.reintentar() : undefined),
  };
}
