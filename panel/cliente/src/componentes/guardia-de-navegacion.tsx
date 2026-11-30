import { useEffect, useSyncExternalStore } from 'react';
import type { EstadoAccion } from '../logica/estados.js';
import { destinoDelClic, guardia } from '../logica/guardia.js';
import { DialogoConfirmar } from './dialogo-confirmar.js';

// Salir no llama a M2: el diálogo nunca espera ni falla.
const SIN_PEDIDO: EstadoAccion<unknown> = { fase: 'inactiva' };

// El aviso de cambios sin guardar (spec 119, RNF-15.119.4; plan, Guardia de cambios sin guardar). Con algún formulario con cambios:
//  - un clic en un enlace del panel (`#/…`) se detiene antes de cambiar el hash, en fase de captura;
//  - «atrás» y «adelante» ya cambiaron la barra cuando llega el `hashchange`: se vuelve a la dirección anterior con `pushState`, que
//    no dispara otro, y se corta el evento antes de que `usarRuta` lo vea, así el formulario no se desmonta;
//  - «Cerrar sesión» y el cambio de espacio pasan por `guardia.salir` desde la app.
// En los tres casos se abre la confirmación: «Cancelar» deja todo como estaba y «Salir sin guardar» sigue adonde iba la persona.
// Confirmar no desmarca los formularios (un formulario que sigue montado vuelve a preguntar): el cambio de dirección que provoca la
// acción confirmada pasa con el pase de un solo uso de la guardia.
export function GuardiaDeNavegacion() {
  const pendiente = useSyncExternalStore(guardia.suscribir, guardia.pendiente, guardia.pendiente);

  useEffect(() => {
    const alHacerClic = (evento: MouseEvent) => {
      if (!guardia.hayCambios()) return;
      const enlace = evento.target instanceof Element ? evento.target.closest('a') : null;
      if (enlace === null) return;
      const destino = destinoDelClic(
        {
          href: enlace.getAttribute('href'),
          boton: evento.button,
          abreOtraPestana: evento.ctrlKey || evento.metaKey || evento.shiftKey || evento.altKey || (enlace.target !== '' && enlace.target !== '_self'),
          prevenido: evento.defaultPrevented,
        },
        window.location.hash,
      );
      if (destino === undefined) return;
      evento.preventDefault();
      guardia.salir(() => void (window.location.hash = destino));
    };

    const alCambiarHash = (evento: HashChangeEvent) => {
      const destino = new URL(evento.newURL).hash;
      if (!guardia.debePreguntar(destino)) return;
      evento.stopImmediatePropagation();
      window.history.pushState(null, '', evento.oldURL);
      // Después del `pushState`, la entrada anterior es justo la del destino (tanto para «atrás» como para «adelante»): volver a ella
      // no agrega otra al historial.
      guardia.salir(() => {
        guardia.dejarPasar(destino);
        window.history.back();
      });
    };

    // En captura: el clic llega antes que el enlace lo siga, y en `window` el `hashchange` de captura corre antes que el de `usarRuta`.
    document.addEventListener('click', alHacerClic, true);
    window.addEventListener('hashchange', alCambiarHash, true);
    return () => {
      document.removeEventListener('click', alHacerClic, true);
      window.removeEventListener('hashchange', alCambiarHash, true);
    };
  }, []);

  // Si la acción confirmada cambió el hash (un enlace, el cambio de espacio), ese `hashchange`, que llega después, no vuelve a preguntar.
  const confirmar = () => {
    const antes = window.location.hash;
    guardia.confirmar();
    if (window.location.hash !== antes) guardia.dejarPasar(window.location.hash);
  };

  return (
    <DialogoConfirmar
      abierto={pendiente}
      titulo="Hay cambios sin guardar"
      confirmar="Salir sin guardar"
      estado={SIN_PEDIDO}
      alConfirmar={confirmar}
      alCancelar={guardia.cancelar}
    >
      <p>Si salís ahora, se pierde lo que escribiste y todavía no guardaste.</p>
    </DialogoConfirmar>
  );
}
