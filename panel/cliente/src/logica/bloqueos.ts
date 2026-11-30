import type { DatosDeError } from '../api/errores.js';
import type { components } from '../generado/contrato.js';

// Lo que hace la vista del operador (RF-2.6.6), sin React: buscar un cliente por su UUID, validar y armar el bloqueo y el
// levantamiento, resumirlos para el diálogo de confirmación, decidir qué hacer después de cada falla y dar el texto de cada
// rechazo de M2 (spec 155).

type BloqueoNuevo = components['schemas']['BloqueoNuevo'];
type LevantamientoBloqueo = components['schemas']['LevantamientoBloqueo'];

export const LARGO_MAXIMO_MOTIVO = 500;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// El operador busca al cliente por su UUID: es lo que M2 usa en la ruta.
export function validarBusqueda(texto: string): string | undefined {
  return UUID.test(texto.trim()) ? undefined : 'Escribí el UUID del cliente (por ejemplo, el de su perfil).';
}

// `hasta` es el valor de un campo `datetime-local` (`2026-12-31T23:59`, hora de quien lo escribe), vacío si no hay fin.
export type CamposBloqueo = { motivo: string; hasta: string };
export type ErroresDeBloqueo = Partial<Record<keyof CamposBloqueo, string>>;
export const BLOQUEO_NUEVO: CamposBloqueo = { motivo: '', hasta: '' };

function validarMotivo(motivo: string): string | undefined {
  const largo = motivo.trim().length;
  if (largo === 0) return 'Escribí el motivo.';
  return largo > LARGO_MAXIMO_MOTIVO ? `Hasta ${LARGO_MAXIMO_MOTIVO} caracteres.` : undefined;
}

// Motivo de 1 a 500 y, si hay fin, una fecha válida posterior a ahora. M2 repite estas reglas y responde `422` si no se cumplen;
// acá se avisan antes, junto al campo.
export function validarBloqueo({ motivo, hasta }: CamposBloqueo, ahora: Date = new Date()): ErroresDeBloqueo {
  const errores: ErroresDeBloqueo = {};
  const errorDeMotivo = validarMotivo(motivo);
  if (errorDeMotivo !== undefined) errores.motivo = errorDeMotivo;
  if (hasta.trim() !== '') {
    const fin = new Date(hasta);
    if (Number.isNaN(fin.getTime())) errores.hasta = 'Escribí una fecha y hora válidas (con el año de cuatro cifras).';
    else if (fin.getTime() <= ahora.getTime()) errores.hasta = 'El fin tiene que ser posterior a ahora.';
  }
  return errores;
}

// El fin sale como instante UTC, como lo pide el formato `date-time` del contrato.
export function cuerpoDeBloqueo({ motivo, hasta }: CamposBloqueo): BloqueoNuevo {
  return { motivo: motivo.trim(), ...(hasta.trim() === '' ? {} : { hasta: new Date(hasta).toISOString() }) };
}

export function validarLevantamiento({ motivo }: { motivo: string }): { motivo?: string } {
  const error = validarMotivo(motivo);
  return error === undefined ? {} : { motivo: error };
}

export const cuerpoDeLevantamiento = ({ motivo }: { motivo: string }): LevantamientoBloqueo => ({ motivo: motivo.trim() });

export type NombreDelCliente = { nombre: string; apellido: string };

// Lo único del perfil que ve el operador (RF-2.6.155.1, RNF-19.155.1): la pantalla guarda esto y no el perfil entero, así el
// teléfono y la fecha de nacimiento no llegan ni al estado de React.
export const nombreDelCliente = ({ nombre, apellido }: NombreDelCliente): NombreDelCliente => ({ nombre, apellido });

// A quién se bloquea, para el diálogo (RF-2.6.155.3, RF-2.6.155.10): nombre y apellido completos, sin recortar, porque el diálogo
// existe para confirmar que es la persona correcta. Si no se pudo obtener el perfil, el UUID.
export function nombreParaConfirmar(perfil: NombreDelCliente | undefined, clienteId: string): string {
  return perfil === undefined ? clienteId : `${perfil.nombre.trim()} ${perfil.apellido.trim()}`;
}

// El motivo y hasta cuándo, para el diálogo (RF-2.6.155.3). La fecha va como la escribió el operador en el campo
// `datetime-local`, en su hora: es lo que confirma.
export function resumenDeBloqueo({ motivo, hasta }: CamposBloqueo): { motivo: string; vigencia: string } {
  const fin = hasta.trim();
  return { motivo: motivo.trim(), vigencia: fin === '' ? 'Hasta que se levante' : `Hasta el ${fin.replace('T', ' ')}` };
}

// Si M2 pudo haber guardado el bloqueo que falló (RF-2.6.155.8, RF-2.6.155.9). Un `4xx` es «corregible»: M2 no guardó nada y
// borró la reserva de la clave (`src/bd/idempotencia.ts`). Todo lo demás es «incierto»: sin respuesta (incluido el `504` del
// panel), un `5xx`, que puede llegar con la base ya confirmada (`src/bd/transaccion.ts`), o un `2xx` que no se pudo leer. Decide
// el código y no el `type`, porque casi todos los errores de M2 son `about:blank` (plan, Decisiones).
export type FalloDeBloqueo = 'corregible' | 'incierto';
export function falloDeBloqueo(error: DatosDeError): FalloDeBloqueo {
  return !error.sinRespuesta && error.estado >= 400 && error.estado < 500 ? 'corregible' : 'incierto';
}

// Qué ofrece el diálogo de levantar después de un error (RF-2.6.155.7): «Reintentar» si M2 no contestó o falló por su cuenta,
// corregir el motivo ante un `400` y solo «Cancelar» en el resto, porque volver a mandar lo mismo no cambia nada (un `404` o un
// `409` de bloqueo ya levantado o ya vencido, que además recargan la lista).
export type TrasElError = 'reintentar' | 'corregir' | 'cancelar';
export function trasFalloDeLevantamiento(error: DatosDeError): TrasElError {
  if (error.sinRespuesta || error.estado >= 500) return 'reintentar';
  return error.estado === 400 ? 'corregir' : 'cancelar';
}

// El aviso de RF-2.6.155.12, en el formulario, cuando M2 responde que la clave ya se usó con otros datos.
export const AVISO_CLAVE_REUTILIZADA = 'Ya había un bloqueo registrado con esta clave: revisá el historial antes de registrar otro.';

// Lo que dice el panel de lo que M2 rechaza al bloquear o levantar. El resto no tiene texto propio y se ve el error de M2 completo.
export function mensajeDeBloqueo(error: DatosDeError): string | undefined {
  if (error.estado === 404) return 'No se encontró el cliente o el bloqueo.';
  if (error.estado === 409 && error.type === '/errores/bloqueo-ya-levantado') return 'Ese bloqueo ya estaba levantado.';
  if (error.estado === 409 && error.type === '/errores/bloqueo-no-vigente') return 'Ese bloqueo ya venció por su fecha: no hace falta levantarlo.';
  if (error.estado === 422 && error.type === '/errores/bloqueo-vencido') return 'El fin del bloqueo tiene que ser posterior a ahora.';
  if (error.estado === 422 && error.type === '/errores/bloqueo-hasta-fuera-de-rango') return 'El fin del bloqueo tiene que ser anterior al año 10000.';
  if (error.estado === 422 && error.type === '/errores/idempotencia-reutilizada') return AVISO_CLAVE_REUTILIZADA;
  return undefined;
}
