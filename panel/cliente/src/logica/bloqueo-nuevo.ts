import type { ErrorDeApi } from '../api/errores.js';
import {
  AVISO_CLAVE_REUTILIZADA,
  BLOQUEO_NUEVO,
  falloDeBloqueo,
  validarBloqueo,
  type CamposBloqueo,
  type ErroresDeBloqueo,
  type TrasElError,
} from './bloqueos.js';
import type { ClaveDeIdempotencia } from './clave-idempotencia.js';
import { comoErrorDeApi, esCancelacion, type EstadoAccion } from './estados.js';

// El alta de un bloqueo con confirmación (spec 155, plan, Alta de un bloqueo), sin React. El operador escribe, pide la confirmación
// y elige en el diálogo; solo `confirmar` y `reintentar` llaman a M2, con la `Idempotency-Key` del formulario. La clave sigue la regla
// de toda alta: se conserva ante un error y se descarta tras un éxito. Lo propio de esta alta es la fase `incierto`: M2 pudo haber
// guardado el bloqueo (un `5xx`, sin respuesta, un `2xx` ilegible), así que los campos quedan trabados y solo se reintenta lo mismo
// con la misma clave (RF-2.6.155.9, RNF-08). Termina con un reintento que recibe un éxito o un `4xx` que no sea `401` ni `403`
// (RF-2.6.155.13), o al salir de la pantalla, que descarta la clave (`usarClaveDeIdempotencia`).

export const AVISO_BLOQUEO_REGISTRADO = 'Bloqueo registrado.';
// El aviso de RF-2.6.155.11, en el formulario (y en el diálogo) mientras los campos están trabados.
export const AVISO_ALTA_INCIERTA = 'El bloqueo pudo haberse registrado: reintentá con los mismos datos.';

// `editando`: el formulario. `confirmando`: el diálogo abierto, sin pedido. `esperando`: el pedido en curso. `rechazado`: un `4xx`, con
// el diálogo abierto y solo «Cancelar». `incierto`: el diálogo abierto o cerrado, con los campos trabados. `hecho`: el aviso del éxito.
export type FaseBloqueoNuevo = 'editando' | 'confirmando' | 'esperando' | 'rechazado' | 'incierto' | 'hecho';

export type EstadoBloqueoNuevo = {
  fase: FaseBloqueoNuevo;
  campos: CamposBloqueo;
  // Junto a cada campo, desde el primer `pedir` y hasta un éxito: se recalculan al escribir.
  erroresDeCampo: ErroresDeBloqueo;
  dialogoAbierto: boolean;
  // Los campos no se pueden cambiar: M2 pudo haber guardado lo escrito con esta clave (RF-2.6.155.9).
  camposTrabados: boolean;
  // El error de M2, en `rechazado` e `incierto`.
  error?: ErrorDeApi;
  // Lo que se lee en la región `aria-live` del formulario: «Bloqueo registrado.» o el aviso de RF-2.6.155.12.
  aviso?: string;
};

export type OpcionesBloqueoNuevo = {
  // El pedido a M2 con los campos, la clave y la señal para cancelarlo al salir de la pantalla.
  crear: (campos: CamposBloqueo, clave: string, senal: AbortSignal) => Promise<unknown>;
  // Vuelve a pedir la cuenta y el historial: tras un éxito y tras el `422` de clave reutilizada (RF-2.6.83.2, RF-2.6.155.12).
  alCrear: () => void;
  clave: ClaveDeIdempotencia;
  // El reloj con el que se valida la fecha de fin. La prueba de integración lo atrasa para mandar una fecha que M2 ya considera vencida.
  ahora?: () => Date;
};

const hayErrores = (errores: ErroresDeBloqueo) => Object.keys(errores).length > 0;
const esClaveReutilizada = (error: ErrorDeApi) => error.estado === 422 && error.type === '/errores/idempotencia-reutilizada';
// Un `401` o un `403` en un reintento no dice nada del primer intento: M2 mira la sesión antes que la clave (RF-2.6.155.13).
const esDeSesion = (error: ErrorDeApi) => !error.sinRespuesta && (error.estado === 401 || error.estado === 403);

type Partes = { campos?: CamposBloqueo; erroresDeCampo?: ErroresDeBloqueo; dialogoAbierto?: boolean; trabados?: boolean; error?: ErrorDeApi; aviso?: string };

export function crearBloqueoNuevo({ crear, alCrear, clave, ahora = () => new Date() }: OpcionesBloqueoNuevo) {
  let estado: EstadoBloqueoNuevo = { fase: 'editando', campos: BLOQUEO_NUEVO, erroresDeCampo: {}, dialogoAbierto: false, camposTrabados: false };
  // Si ya se pidió la confirmación una vez: desde ahí, los errores se muestran y se recalculan al escribir, como en toda pantalla.
  let intentado = false;
  let control: AbortController | undefined;
  let detenido = false;
  const oyentes = new Set<() => void>();

  // Lo que no se nombra se conserva (los campos y sus errores) o se borra (el error de M2 y el aviso).
  function pasar(fase: FaseBloqueoNuevo, partes: Partes = {}) {
    const { campos = estado.campos, erroresDeCampo = estado.erroresDeCampo, trabados = false, error, aviso } = partes;
    const dialogoAbierto = partes.dialogoAbierto ?? (fase === 'confirmando' || fase === 'esperando' || fase === 'rechazado');
    estado = {
      fase,
      campos,
      erroresDeCampo,
      dialogoAbierto,
      camposTrabados: trabados,
      ...(error === undefined ? {} : { error }),
      ...(aviso === undefined ? {} : { aviso }),
    };
    oyentes.forEach((oyente) => oyente());
  }

  const sePuedeEscribir = () => estado.fase === 'editando' || estado.fase === 'hecho';

  async function enviar(reintento: boolean): Promise<void> {
    detenido = false;
    const mio = new AbortController();
    control = mio;
    const { campos } = estado;
    pasar('esperando', { trabados: reintento });
    try {
      await crear(campos, clave.obtener(), mio.signal);
      clave.descartar();
      intentado = false;
      if (detenido) return;
      pasar('hecho', { campos: BLOQUEO_NUEVO, erroresDeCampo: {}, aviso: AVISO_BLOQUEO_REGISTRADO });
      alCrear();
    } catch (fallo) {
      if (detenido || esCancelacion(fallo, mio.signal)) return;
      const error = comoErrorDeApi(fallo);
      // Se mira antes que las demás ramas, también en un reintento: M2 ya tiene un bloqueo con esta clave (RF-2.6.155.12).
      if (esClaveReutilizada(error)) {
        clave.descartar();
        pasar('editando', { aviso: AVISO_CLAVE_REUTILIZADA });
        alCrear();
      } else if (falloDeBloqueo(error) === 'corregible' && !(reintento && esDeSesion(error))) {
        pasar('rechazado', { error });
      } else {
        pasar('incierto', { error, dialogoAbierto: true, trabados: true });
      }
    }
  }

  return {
    estado: () => estado,
    suscribir(oyente: () => void): () => void {
      oyentes.add(oyente);
      return () => void oyentes.delete(oyente);
    },
    // Escribir en el formulario. Con el diálogo abierto o los campos trabados no tiene efecto. Borra el aviso que hubiera.
    cambiar(nuevos: Partial<CamposBloqueo>) {
      if (!sePuedeEscribir()) return;
      const campos = { ...estado.campos, ...nuevos };
      pasar('editando', { campos, erroresDeCampo: intentado ? validarBloqueo(campos, ahora()) : {} });
    },
    // «Bloquear cliente»: valida y, si está bien, abre el diálogo sin llamar a M2 (RF-2.6.155.3). Devuelve los errores, para que la
    // pantalla lleve el foco al primer campo que lo tenga.
    pedir(): ErroresDeBloqueo {
      if (!sePuedeEscribir()) return {};
      intentado = true;
      const errores = validarBloqueo(estado.campos, ahora());
      if (hayErrores(errores)) pasar('editando', { erroresDeCampo: errores });
      else pasar('confirmando', { erroresDeCampo: {} });
      return errores;
    },
    // «Cancelar» o Escape: vuelve al formulario con lo escrito y la misma clave, sin llamar a M2 (RF-2.6.155.5); en `incierto`, cierra
    // el diálogo y los campos siguen trabados (RF-2.6.155.11). Mientras espera no hace nada.
    cancelar() {
      if (estado.fase === 'confirmando' || estado.fase === 'rechazado') pasar('editando');
      else if (estado.fase === 'incierto' && estado.dialogoAbierto) pasar('incierto', { error: estado.error!, dialogoAbierto: false, trabados: true });
    },
    // El «Reintentar» del formulario en `incierto`: vuelve a abrir el diálogo, sin llamar a M2.
    reabrir() {
      if (estado.fase === 'incierto' && !estado.dialogoAbierto) pasar('incierto', { error: estado.error!, dialogoAbierto: true, trabados: true });
    },
    // «Bloquear» en el diálogo. Solo desde `confirmando`, así un segundo toque no manda otro pedido. Vuelve a validar, porque la
    // fecha pudo vencer con el diálogo abierto: si falla, cierra con el error junto al campo y no llama a M2.
    async confirmar(): Promise<void> {
      if (estado.fase !== 'confirmando') return;
      const errores = validarBloqueo(estado.campos, ahora());
      if (hayErrores(errores)) return pasar('editando', { erroresDeCampo: errores });
      await enviar(false);
    },
    // «Reintentar» en el diálogo de `incierto`: los mismos campos con la misma clave, sin volver a validar. Si validara, una fecha
    // vencida destrabaría los campos con una clave que M2 pudo haber guardado.
    reintentar(): Promise<void> {
      if (estado.fase !== 'incierto' || !estado.dialogoAbierto) return Promise.resolve();
      return enviar(true);
    },
    // Al salir de la pantalla: cancela el pedido en curso y no avisa más.
    detener() {
      detenido = true;
      control?.abort();
    },
  };
}

export type BloqueoNuevo = ReturnType<typeof crearBloqueoNuevo>;

// El estado que recibe `DialogoConfirmar` según la fase (plan, En la pantalla). Fuera del diálogo da lo mismo: está cerrado.
export function accionDelDialogo(estado: EstadoBloqueoNuevo): EstadoAccion<never> {
  if (estado.fase === 'esperando') return { fase: 'esperando' };
  if ((estado.fase === 'rechazado' || estado.fase === 'incierto') && estado.error !== undefined) return { fase: 'fallida', error: estado.error };
  return { fase: 'inactiva' };
}

// Qué ofrece el diálogo después de un error: «Reintentar» mientras siga incierto (también tras el `401` o `403` de un reintento) y
// solo «Cancelar» ante un `4xx`, que vuelve al formulario para corregir (RF-2.6.155.8).
export const trasElErrorDelAlta = (estado: EstadoBloqueoNuevo): TrasElError => (estado.fase === 'incierto' ? 'reintentar' : 'cancelar');
