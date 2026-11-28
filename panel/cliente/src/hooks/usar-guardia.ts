import { useEffect, useId } from 'react';
import { guardia } from '../logica/guardia.js';

// Anota el formulario en la guardia de cambios sin guardar (spec 119, RNF-15.119.4): marcado mientras `sucio` (lo escrito difiere
// de lo cargado), y desmarcado cuando deja de estarlo, al guardar bien, o cuando el formulario se desmonta.
export function usarGuardia(sucio: boolean): void {
  const id = useId();
  useEffect(() => {
    guardia.marcar(id, sucio);
    return () => guardia.marcar(id, false);
  }, [id, sucio]);
}
