import { useContext, useEffect, useId, useRef, type ReactNode, type SyntheticEvent } from 'react';
import type { TrasElError } from '../logica/bloqueos.js';
import type { EstadoAccion } from '../logica/estados.js';
import { modeloDialogo } from '../logica/presentacion.js';
import { BotonAccion } from './boton-accion.js';
import { ErrorDeM2 } from './error-de-m2.js';
import { ContextoSesionEditable } from './sesion-editable.js';
import estilos from './dialogo-confirmar.module.css';

type Props = {
  abierto: boolean;
  titulo: string;
  // El texto del botón que confirma, con el verbo de la acción: «Eliminar», «Bloquear».
  confirmar: string;
  estado: EstadoAccion<unknown>;
  alConfirmar: () => void;
  alCancelar: () => void;
  // La frase de la pantalla para el error, encima del error de M2 (spec 155, RF-2.6.155.6).
  mensajeDelError?: string | undefined;
  // El texto del botón mientras espera: «Bloqueando…». Sin él, el de todo botón.
  textoEsperando?: string | undefined;
  // Qué ofrece después de un error (spec 155): «Reintentar» (lo de siempre), el verbo de la acción para volver a mandar lo corregido,
  // o ningún botón de confirmar, y entonces el foco pasa a «Cancelar» (RNF-15.155.4).
  trasElError?: TrasElError | undefined;
  // Deshabilita el botón de confirmar mientras falta un dato previo (por ejemplo, la identidad del cliente en #171).
  confirmarDeshabilitado?: boolean | undefined;
  // Un campo que el diálogo pide completar (spec 155, T7: el motivo del levantamiento). Con él, el foco entra al campo y no a «Cancelar».
  campo?: ReactNode;
  // El mensaje: qué se va a hacer y sobre qué.
  children: ReactNode;
};

function etiquetaConfirmar(fallida: boolean, trasElError: TrasElError, confirmar: string): string {
  return fallida && trasElError === 'reintentar' ? 'Reintentar' : confirmar;
}

// La confirmación de lo que no se deshace (RF-2.2.7), en un `<dialog>` modal: el foco queda adentro y empieza en «Cancelar», que
// cierra sin llamar a M2. Mientras espera no se confirma dos veces ni se cierra; si falla, muestra el error y la acción pasa a
// «Reintentar» (RNF-15.2, RNF-15.4).
export function DialogoConfirmar({ abierto, titulo, confirmar, estado, alConfirmar, alCancelar, mensajeDelError, textoEsperando, trasElError = 'reintentar', confirmarDeshabilitado = false, campo, children }: Props) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const lugarDelCampo = useRef<HTMLDivElement>(null);
  const cancelar = useRef<HTMLButtonElement>(null);
  const id = useId();
  const modelo = modeloDialogo(estado);
  const fallida = estado.fase === 'fallida';
  const sinConfirmar = fallida && trasElError === 'cancelar';
  // En el modo real, un `401` vence la sesión y `BotonAccion` se deshabilita (`ContextoSesionEditable`): el botón de confirmar sigue
  // dibujado, pero no se puede usar.
  const editable = useContext(ContextoSesionEditable);
  const confirmarInutil = sinConfirmar || (fallida && !editable);

  // Si el error quita o deshabilita el botón de confirmar, el foco no se pierde con él: pasa a «Cancelar» (spec 155, RNF-15.155.4).
  useEffect(() => {
    if (abierto && confirmarInutil) cancelar.current?.focus();
  }, [abierto, confirmarInutil]);

  useEffect(() => {
    const elemento = dialogo.current;
    if (elemento === null) return;
    if (abierto && !elemento.open) {
      elemento.showModal();
      lugarDelCampo.current?.querySelector<HTMLElement>('input, textarea, select')?.focus();
    }
    if (!abierto && elemento.open) elemento.close();
  }, [abierto]);

  // Escape dispara `cancel`: lo maneja el panel para que el estado de React y el del diálogo no se separen.
  const alEscape = (evento: SyntheticEvent) => {
    evento.preventDefault();
    if (modelo.cierraConEscape) alCancelar();
  };

  return (
    <dialog ref={dialogo} className={estilos.dialogo} aria-labelledby={`${id}-titulo`} aria-describedby={`${id}-mensaje`} onCancel={alEscape}>
      <h2 id={`${id}-titulo`} className={estilos.titulo}>
        {titulo}
      </h2>
      <div id={`${id}-mensaje`} className={estilos.mensaje}>
        {children}
      </div>
      {campo !== undefined && (
        <div ref={lugarDelCampo} className={estilos.campo}>
          {campo}
        </div>
      )}
      {estado.fase === 'fallida' && (
        <div role="alert" className={estilos.error}>
          <ErrorDeM2 error={estado.error} mensaje={mensajeDelError} />
        </div>
      )}
      <div className={estilos.acciones}>
        <button ref={cancelar} type="button" className={estilos.cancelar} disabled={modelo.cancelarDeshabilitado} onClick={alCancelar} autoFocus={campo === undefined}>
          Cancelar
        </button>
        {!sinConfirmar && (
          <BotonAccion esperando={modelo.confirmarDeshabilitado} textoEsperando={textoEsperando} deshabilitado={confirmarDeshabilitado} variante="peligro" onClick={alConfirmar}>
            {etiquetaConfirmar(fallida, trasElError, confirmar)}
          </BotonAccion>
        )}
      </div>
    </dialog>
  );
}
