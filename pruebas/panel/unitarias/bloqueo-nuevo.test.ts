import { describe, expect, it, vi } from 'vitest';
import { ErrorDeApi, m2NoResponde } from '../../../panel/cliente/src/api/errores.js';
import {
  accionDelDialogo,
  AVISO_BLOQUEO_REGISTRADO,
  crearBloqueoNuevo,
  trasElErrorDelAlta,
  type EstadoBloqueoNuevo,
} from '../../../panel/cliente/src/logica/bloqueo-nuevo.js';
import { AVISO_CLAVE_REUTILIZADA, BLOQUEO_NUEVO, type CamposBloqueo } from '../../../panel/cliente/src/logica/bloqueos.js';
import { crearClaveDeIdempotencia } from '../../../panel/cliente/src/logica/clave-idempotencia.js';

// El alta de un bloqueo con confirmación (spec 155, T5): las fases del plan con un `crear` simulado. La clave se conserva ante un
// error y se descarta tras un éxito; ante una respuesta incierta los campos quedan trabados y solo se reintenta lo mismo.

const AHORA = new Date('2026-11-29T12:00:00.000Z');
const FRAUDE: CamposBloqueo = { motivo: 'Fraude', hasta: '' };
// Una hora local que vale con `AHORA` y ya pasó con `DESPUES` (con cualquier huso horario de quien corre la prueba).
const MANANA = '2026-11-30T12:00';
const DESPUES = new Date('2026-12-02T12:00:00.000Z');

const fallo = (estado: number, type = 'about:blank') => new ErrorDeApi({ sinRespuesta: false, estado, type, title: `Error ${estado}` });
const REUTILIZADA = fallo(422, '/errores/idempotencia-reutilizada');

// Una promesa que se resuelve o rechaza cuando se lo indica: para ver la fase «esperando».
function abierta<T = unknown>() {
  let resolver!: (valor: T) => void;
  let rechazar!: (error: unknown) => void;
  const promesa = new Promise<T>((a, b) => ((resolver = a), (rechazar = b)));
  return { promesa, resolver, rechazar };
}

function alta(crear = vi.fn().mockResolvedValue({ bloqueoId: 'b-1' })) {
  let numero = 0;
  const clave = crearClaveDeIdempotencia(() => `clave-${++numero}`);
  clave.abrir();
  let reloj = AHORA;
  const alCrear = vi.fn();
  const controlador = crearBloqueoNuevo({ crear, alCrear, clave, ahora: () => reloj });
  const adelantar = (hasta: Date) => (reloj = hasta);
  // Con los campos escritos y el diálogo abierto.
  const confirmando = (campos: CamposBloqueo = FRAUDE) => {
    controlador.cambiar(campos);
    controlador.pedir();
    expect(controlador.estado().fase).toBe('confirmando');
  };
  const claves = () => crear.mock.calls.map((llamada) => llamada[1] as string);
  return { controlador, crear, alCrear, clave, adelantar, confirmando, claves };
}

// Lleva el alta a `incierto` con un primer intento que no tuvo respuesta.
async function incierta() {
  const crear = vi.fn().mockRejectedValueOnce(m2NoResponde());
  const prueba = alta(crear);
  prueba.confirmando();
  await prueba.controlador.confirmar();
  expect(prueba.controlador.estado()).toMatchObject({ fase: 'incierto', dialogoAbierto: true });
  return prueba;
}

describe('editar y pedir la confirmación (RF-2.6.155.3)', () => {
  it('empieza editando, vacío y sin errores, con el diálogo cerrado', () => {
    const { controlador } = alta();

    expect(controlador.estado()).toEqual({ fase: 'editando', campos: BLOQUEO_NUEVO, erroresDeCampo: {}, dialogoAbierto: false, camposTrabados: false });
  });

  it('pedir con errores sigue editando, con el error junto al campo y sin llamar a M2', () => {
    const { controlador, crear } = alta();

    controlador.pedir();

    expect(controlador.estado()).toMatchObject({ fase: 'editando', erroresDeCampo: { motivo: 'Escribí el motivo.' }, dialogoAbierto: false });
    expect(crear).not.toHaveBeenCalled();
  });

  it('pedir devuelve los errores, para llevar el foco al campo: ninguno si abrió el diálogo o no podía pedir', async () => {
    const { controlador } = await incierta();
    const otro = alta();

    expect(otro.controlador.pedir()).toEqual({ motivo: 'Escribí el motivo.' });
    otro.controlador.cambiar(FRAUDE);
    expect(otro.controlador.pedir()).toEqual({});
    expect(controlador.pedir()).toEqual({});
  });

  it('después de pedir, los errores se recalculan al escribir', () => {
    const { controlador } = alta();
    controlador.pedir();

    controlador.cambiar({ motivo: 'Fraude' });

    expect(controlador.estado().erroresDeCampo).toEqual({});
  });

  it('pedir con datos válidos abre el diálogo sin llamar a M2', () => {
    const { controlador, crear, confirmando } = alta();

    confirmando();

    expect(controlador.estado()).toMatchObject({ fase: 'confirmando', campos: FRAUDE, dialogoAbierto: true });
    expect(crear).not.toHaveBeenCalled();
  });
});

describe('cancelar no llama a M2 y deja lo escrito (RF-2.6.155.5)', () => {
  it('desde el diálogo vuelve a editando con los mismos campos', () => {
    const { controlador, crear, clave, confirmando } = alta();
    confirmando({ motivo: 'Revisión', hasta: MANANA });

    controlador.cancelar();

    expect(controlador.estado()).toMatchObject({ fase: 'editando', campos: { motivo: 'Revisión', hasta: MANANA }, dialogoAbierto: false });
    expect(crear).not.toHaveBeenCalled();
    expect(clave.actual()).toBe('clave-1');
  });

  it('mientras espera la respuesta no se cancela', async () => {
    const pendiente = abierta();
    const { controlador, confirmando } = alta(vi.fn().mockReturnValue(pendiente.promesa));
    confirmando();
    const enCurso = controlador.confirmar();

    controlador.cancelar();

    expect(controlador.estado()).toMatchObject({ fase: 'esperando', dialogoAbierto: true });
    pendiente.resolver({});
    await enCurso;
  });
});

describe('confirmar (RF-2.6.155.3, RNF-08)', () => {
  it('manda los campos con la clave del formulario', async () => {
    const { controlador, crear, confirmando } = alta();
    confirmando();

    await controlador.confirmar();

    expect(crear).toHaveBeenCalledTimes(1);
    expect(crear.mock.calls[0]!.slice(0, 2)).toEqual([FRAUDE, 'clave-1']);
  });

  it('un segundo confirmar mientras espera no manda otro pedido', async () => {
    const pendiente = abierta();
    const { controlador, crear, confirmando } = alta(vi.fn().mockReturnValue(pendiente.promesa));
    confirmando();

    const primero = controlador.confirmar();
    const segundo = controlador.confirmar();
    expect(controlador.estado()).toMatchObject({ fase: 'esperando', dialogoAbierto: true, camposTrabados: false });
    pendiente.resolver({});
    await Promise.all([primero, segundo]);

    expect(crear).toHaveBeenCalledTimes(1);
  });

  it('vuelve a validar: si la fecha venció con el diálogo abierto, cierra con el error junto al campo y no llama a M2', async () => {
    const { controlador, crear, adelantar, confirmando } = alta();
    confirmando({ motivo: 'Revisión', hasta: MANANA });
    adelantar(DESPUES);

    await controlador.confirmar();

    expect(controlador.estado()).toMatchObject({ fase: 'editando', dialogoAbierto: false, erroresDeCampo: { hasta: 'El fin tiene que ser posterior a ahora.' } });
    expect(crear).not.toHaveBeenCalled();
  });

  it('fuera del diálogo no hace nada', async () => {
    const { controlador, crear } = alta();
    controlador.cambiar(FRAUDE);

    await controlador.confirmar();

    expect(controlador.estado().fase).toBe('editando');
    expect(crear).not.toHaveBeenCalled();
  });
});

describe('un éxito (RF-2.6.83.2)', () => {
  it('descarta la clave, vacía los campos, avisa «Bloqueo registrado.» y recarga', async () => {
    const { controlador, clave, alCrear, confirmando } = alta();
    confirmando();

    await controlador.confirmar();

    expect(controlador.estado()).toEqual({
      fase: 'hecho',
      campos: BLOQUEO_NUEVO,
      erroresDeCampo: {},
      dialogoAbierto: false,
      camposTrabados: false,
      aviso: AVISO_BLOQUEO_REGISTRADO,
    });
    expect(AVISO_BLOQUEO_REGISTRADO).toBe('Bloqueo registrado.');
    expect(clave.actual()).toBeUndefined();
    expect(alCrear).toHaveBeenCalledTimes(1);
  });

  it('el siguiente bloqueo va con otra clave, y escribir borra el aviso', async () => {
    const { controlador, claves, confirmando } = alta();
    confirmando();
    await controlador.confirmar();

    controlador.cambiar({ motivo: 'Otro' });
    expect(controlador.estado()).toMatchObject({ fase: 'editando', campos: { motivo: 'Otro', hasta: '' } });
    expect(controlador.estado()).not.toHaveProperty('aviso');
    controlador.pedir();
    await controlador.confirmar();

    expect(claves()).toEqual(['clave-1', 'clave-2']);
  });
});

describe('un 4xx: M2 no guardó nada (RF-2.6.155.6, RF-2.6.155.8)', () => {
  it.each([400, 401, 403, 404, 422])('un %i deja el diálogo abierto con el error, sin recargar', async (codigo) => {
    const { controlador, alCrear, confirmando } = alta(vi.fn().mockRejectedValue(fallo(codigo)));
    confirmando();

    await controlador.confirmar();

    expect(controlador.estado()).toMatchObject({ fase: 'rechazado', dialogoAbierto: true, camposTrabados: false, error: { estado: codigo } });
    expect(alCrear).not.toHaveBeenCalled();
  });

  it('cancelar vuelve a editando con lo escrito, y el próximo envío lleva la misma clave', async () => {
    const crear = vi.fn().mockRejectedValueOnce(fallo(422, '/errores/bloqueo-vencido')).mockResolvedValueOnce({});
    const { controlador, clave, claves, confirmando } = alta(crear);
    confirmando({ motivo: 'Revisión', hasta: MANANA });
    await controlador.confirmar();

    controlador.cancelar();
    expect(controlador.estado()).toMatchObject({ fase: 'editando', campos: { motivo: 'Revisión', hasta: MANANA }, dialogoAbierto: false });
    expect(controlador.estado()).not.toHaveProperty('error');
    expect(clave.actual()).toBe('clave-1');
    controlador.cambiar({ hasta: '' });
    controlador.pedir();
    await controlador.confirmar();

    expect(claves()).toEqual(['clave-1', 'clave-1']);
    expect(controlador.estado().fase).toBe('hecho');
  });

  it('con el diálogo abierto en rechazado no se puede escribir', async () => {
    const { controlador, confirmando } = alta(vi.fn().mockRejectedValue(fallo(400)));
    confirmando();
    await controlador.confirmar();

    controlador.cambiar({ motivo: 'Otro' });

    expect(controlador.estado().campos).toEqual(FRAUDE);
  });
});

describe('el 422 de clave reutilizada (RF-2.6.155.12)', () => {
  it('descarta la clave, recarga y vuelve a editando con el aviso y el diálogo cerrado', async () => {
    const { controlador, clave, alCrear, confirmando } = alta(vi.fn().mockRejectedValue(REUTILIZADA));
    confirmando();

    await controlador.confirmar();

    expect(controlador.estado()).toMatchObject({ fase: 'editando', campos: FRAUDE, dialogoAbierto: false, camposTrabados: false, aviso: AVISO_CLAVE_REUTILIZADA });
    expect(controlador.estado()).not.toHaveProperty('error');
    expect(clave.actual()).toBeUndefined();
    expect(alCrear).toHaveBeenCalledTimes(1);
  });

  it('también si llega en un reintento', async () => {
    const { controlador, crear, clave, alCrear } = await incierta();
    crear.mockRejectedValueOnce(REUTILIZADA);

    await controlador.reintentar();

    expect(controlador.estado()).toMatchObject({ fase: 'editando', dialogoAbierto: false, camposTrabados: false, aviso: AVISO_CLAVE_REUTILIZADA });
    expect(clave.actual()).toBeUndefined();
    expect(alCrear).toHaveBeenCalledTimes(1);
  });

  it('el envío siguiente va con una clave nueva', async () => {
    const crear = vi.fn().mockRejectedValueOnce(REUTILIZADA).mockResolvedValueOnce({});
    const { controlador, claves, confirmando } = alta(crear);
    confirmando();
    await controlador.confirmar();

    controlador.pedir();
    await controlador.confirmar();

    expect(claves()).toEqual(['clave-1', 'clave-2']);
  });
});

describe('una respuesta incierta: M2 pudo haber guardado (RF-2.6.155.9, RF-2.6.155.11)', () => {
  it.each<[string, ErrorDeApi]>([
    ['un 500', fallo(500)],
    ['un 503', fallo(503)],
    ['sin respuesta', m2NoResponde()],
    ['un 201 ilegible', fallo(201)],
  ])('%s deja el diálogo abierto con el error, los campos trabados y la clave', async (_, error) => {
    const { controlador, clave, alCrear, confirmando } = alta(vi.fn().mockRejectedValue(error));
    confirmando();

    await controlador.confirmar();

    expect(controlador.estado()).toMatchObject({ fase: 'incierto', dialogoAbierto: true, camposTrabados: true, error: { estado: error.estado } });
    expect(clave.actual()).toBe('clave-1');
    expect(alCrear).not.toHaveBeenCalled();
  });

  it('un error que no es de M2 también es incierto', async () => {
    const { controlador, confirmando } = alta(vi.fn().mockRejectedValue(new TypeError('falló el panel')));
    confirmando();

    await controlador.confirmar();

    expect(controlador.estado()).toMatchObject({ fase: 'incierto', error: { estado: 0 } });
  });

  it('cambiar no tiene efecto, ni pedir', async () => {
    const { controlador } = await incierta();

    controlador.cambiar({ motivo: 'Otro' });
    controlador.cancelar();
    controlador.pedir();

    expect(controlador.estado()).toMatchObject({ fase: 'incierto', campos: FRAUDE, dialogoAbierto: false });
  });

  it('cancelar cierra el diálogo y reabrir lo vuelve a abrir, sin llamar a M2', async () => {
    const { controlador, crear } = await incierta();

    controlador.cancelar();
    expect(controlador.estado()).toMatchObject({ fase: 'incierto', dialogoAbierto: false, camposTrabados: true });
    controlador.reabrir();

    expect(controlador.estado()).toMatchObject({ fase: 'incierto', dialogoAbierto: true, camposTrabados: true });
    expect(crear).toHaveBeenCalledTimes(1);
  });

  it('con el diálogo cerrado no se reintenta: primero se reabre', async () => {
    const { controlador, crear } = await incierta();
    controlador.cancelar();

    await controlador.reintentar();

    expect(crear).toHaveBeenCalledTimes(1);
  });
});

describe('reintentar después de una respuesta incierta (RF-2.6.155.9, RF-2.6.155.13)', () => {
  it('manda los mismos campos con la misma clave', async () => {
    const { controlador, crear, claves } = await incierta();

    await controlador.reintentar();

    expect(crear.mock.calls.map((llamada) => llamada[0])).toEqual([FRAUDE, FRAUDE]);
    expect(claves()).toEqual(['clave-1', 'clave-1']);
    expect(controlador.estado()).toMatchObject({ fase: 'hecho', camposTrabados: false });
  });

  it('mientras espera, sigue trabado y no se puede cancelar', async () => {
    const pendiente = abierta();
    const { controlador, crear } = await incierta();
    crear.mockReturnValueOnce(pendiente.promesa);

    const enCurso = controlador.reintentar();
    controlador.cancelar();
    const segundo = controlador.reintentar();

    expect(controlador.estado()).toMatchObject({ fase: 'esperando', dialogoAbierto: true, camposTrabados: true });
    pendiente.resolver({});
    await Promise.all([enCurso, segundo]);
    expect(crear).toHaveBeenCalledTimes(2);
  });

  it('no vuelve a validar: con la fecha ya vencida, manda lo mismo', async () => {
    const crear = vi.fn().mockRejectedValueOnce(fallo(503)).mockResolvedValueOnce({});
    const { controlador, adelantar, confirmando } = alta(crear);
    confirmando({ motivo: 'Revisión', hasta: MANANA });
    await controlador.confirmar();
    adelantar(DESPUES);

    await controlador.reintentar();

    expect(crear).toHaveBeenCalledTimes(2);
    expect(crear.mock.calls[1]![0]).toEqual({ motivo: 'Revisión', hasta: MANANA });
  });

  it.each([401, 403])('un %i deja incierto y trabado: M2 mira la sesión antes que la clave', async (codigo) => {
    const { controlador, crear, clave } = await incierta();
    crear.mockRejectedValueOnce(fallo(codigo));

    await controlador.reintentar();

    expect(controlador.estado()).toMatchObject({ fase: 'incierto', dialogoAbierto: true, camposTrabados: true, error: { estado: codigo } });
    expect(clave.actual()).toBe('clave-1');
  });

  it.each([fallo(503), m2NoResponde(), fallo(201)])('otra respuesta incierta ($estado) deja incierto', async (error) => {
    const { controlador, crear } = await incierta();
    crear.mockRejectedValueOnce(error);

    await controlador.reintentar();

    expect(controlador.estado()).toMatchObject({ fase: 'incierto', dialogoAbierto: true, camposTrabados: true });
  });

  it('otro 4xx lleva a rechazado y destraba: cancelar deja editar con la misma clave', async () => {
    const { controlador, crear, clave } = await incierta();
    crear.mockRejectedValueOnce(fallo(422, '/errores/bloqueo-vencido'));

    await controlador.reintentar();
    expect(controlador.estado()).toMatchObject({ fase: 'rechazado', dialogoAbierto: true, camposTrabados: false });
    controlador.cancelar();
    controlador.cambiar({ motivo: 'Corregido' });

    expect(controlador.estado()).toMatchObject({ fase: 'editando', campos: { motivo: 'Corregido', hasta: '' }, camposTrabados: false });
    expect(clave.actual()).toBe('clave-1');
  });
});

describe('detener al salir de la pantalla', () => {
  it('cancela el pedido en curso y no avisa más', async () => {
    const pendiente = abierta();
    const crear = vi.fn((_campos: CamposBloqueo, _clave: string, senal: AbortSignal) => {
      senal.addEventListener('abort', () => pendiente.rechazar(new DOMException('abortado', 'AbortError')));
      return pendiente.promesa;
    });
    const { controlador, confirmando } = alta(crear);
    const oyente = vi.fn();
    confirmando();
    controlador.suscribir(oyente);
    const enCurso = controlador.confirmar();
    oyente.mockClear();

    controlador.detener();
    await enCurso;

    expect(crear.mock.calls[0]![2].aborted).toBe(true);
    expect(oyente).not.toHaveBeenCalled();
  });
});

describe('suscribir: un estado nuevo solo si cambió algo', () => {
  it('avisa en cada cambio y conserva el mismo objeto si no cambió nada', () => {
    const { controlador } = alta();
    const oyente = vi.fn();
    controlador.suscribir(oyente);
    const antes = controlador.estado();

    controlador.cancelar();
    controlador.reabrir();
    expect(controlador.estado()).toBe(antes);
    expect(oyente).not.toHaveBeenCalled();
    controlador.cambiar({ motivo: 'F' });

    expect(oyente).toHaveBeenCalledTimes(1);
    expect(controlador.estado()).not.toBe(antes);
  });
});

describe('lo que recibe el diálogo según la fase (plan, Alta de un bloqueo)', () => {
  const base: EstadoBloqueoNuevo = { fase: 'editando', campos: FRAUDE, erroresDeCampo: {}, dialogoAbierto: false, camposTrabados: false };
  const error = fallo(503);

  it('accionDelDialogo: confirmando inactiva, esperando, y fallida con el error en rechazado e incierto', () => {
    expect(accionDelDialogo({ ...base, fase: 'confirmando', dialogoAbierto: true })).toEqual({ fase: 'inactiva' });
    expect(accionDelDialogo({ ...base, fase: 'esperando', dialogoAbierto: true })).toEqual({ fase: 'esperando' });
    expect(accionDelDialogo({ ...base, fase: 'rechazado', dialogoAbierto: true, error })).toEqual({ fase: 'fallida', error });
    expect(accionDelDialogo({ ...base, fase: 'incierto', dialogoAbierto: true, camposTrabados: true, error })).toEqual({ fase: 'fallida', error });
    expect(accionDelDialogo(base)).toEqual({ fase: 'inactiva' });
  });

  it('trasElErrorDelAlta: «Reintentar» en incierto (también con el 401 de un reintento) y solo «Cancelar» en rechazado', () => {
    expect(trasElErrorDelAlta({ ...base, fase: 'incierto', dialogoAbierto: true, camposTrabados: true, error })).toBe('reintentar');
    expect(trasElErrorDelAlta({ ...base, fase: 'incierto', dialogoAbierto: true, camposTrabados: true, error: fallo(401) })).toBe('reintentar');
    expect(trasElErrorDelAlta({ ...base, fase: 'rechazado', dialogoAbierto: true, error: fallo(400) })).toBe('cancelar');
  });
});
