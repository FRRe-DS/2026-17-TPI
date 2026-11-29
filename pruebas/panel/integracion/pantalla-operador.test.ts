import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ErrorDeApi } from '../../../panel/cliente/src/api/errores.js';
import type { ApiM2 } from '../../../panel/cliente/src/api/m2.js';
import { crearBloqueoNuevo } from '../../../panel/cliente/src/logica/bloqueo-nuevo.js';
import { cuerpoDeBloqueo, cuerpoDeLevantamiento, mensajeDeBloqueo, nombreDelCliente, type CamposBloqueo } from '../../../panel/cliente/src/logica/bloqueos.js';
import { CLIENTE_DE_EJEMPLO, cuerpoDeAlta } from '../../../panel/cliente/src/logica/campos-cliente.js';
import { crearClaveDeIdempotencia } from '../../../panel/cliente/src/logica/clave-idempotencia.js';
import { estadoDeBloqueo } from '../../../panel/cliente/src/logica/cuenta.js';
import { levantarPanelConM2, type PanelConM2 } from '../ayudas/panel-con-m2.js';

// La vista del operador (T29, RF-2.6.6) contra el panel de verdad: PostgreSQL, M2 y el servidor del panel, con el cliente de M2 que
// usa la pantalla pidiendo como OPERADOR.

let panel: PanelConM2;
beforeAll(async () => {
  panel = await levantarPanelConM2();
});
afterAll(async () => {
  await panel?.cerrar();
});

const SUB_OPERADOR = 'operador-1';
const operador = () => panel.api(() => ({ rol: 'OPERADOR', sub: SUB_OPERADOR }));

async function clienteNuevo(): Promise<{ clienteId: string; api: ApiM2 }> {
  const clienteId = randomUUID();
  const api = panel.api(() => ({ rol: 'CLIENTE', sub: clienteId }));
  await api.crearCliente(cuerpoDeAlta(CLIENTE_DE_EJEMPLO), randomUUID());
  return { clienteId, api };
}

const rechazo = async (promesa: Promise<unknown>): Promise<ErrorDeApi> => {
  const error = await promesa.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(ErrorDeApi);
  return error as ErrorDeApi;
};

describe('buscar un cliente y ver su cuenta (RF-2.6.6)', () => {
  it('por su UUID: el estado de cuenta y el historial de bloqueos, vacío al principio', async () => {
    const { clienteId } = await clienteNuevo();
    const op = operador();

    expect(await op.obtenerEstadoCuenta(clienteId)).toEqual({ clienteId, estado: 'ACTIVO', bloqueosVigentes: [] });
    expect(await op.listarBloqueos(clienteId)).toMatchObject({ items: [], totalElementos: 0 });
  });

  it('un UUID que no existe da 404', async () => {
    const error = await rechazo(operador().obtenerEstadoCuenta(randomUUID()));

    expect(error.estado).toBe(404);
  });

  it('la identidad: el OPERADOR lee el perfil ajeno y la pantalla se queda solo con nombre y apellido (spec 155, RF-2.6.155.1)', async () => {
    const { clienteId } = await clienteNuevo();

    const perfil = await operador().obtenerCliente(clienteId);

    expect(perfil.telefono).toBe(CLIENTE_DE_EJEMPLO.telefono);
    expect(nombreDelCliente(perfil)).toStrictEqual({ nombre: CLIENTE_DE_EJEMPLO.nombre, apellido: CLIENTE_DE_EJEMPLO.apellido });
  });

  it('el perfil de un UUID que no existe también da 404, como la cuenta', async () => {
    const error = await rechazo(operador().obtenerCliente(randomUUID()));

    expect(error.estado).toBe(404);
  });

  it('un cliente no puede listar bloqueos (403): es del operador', async () => {
    const { clienteId, api } = await clienteNuevo();

    await expect(api.listarBloqueos(clienteId)).rejects.toMatchObject({ estado: 403 });
  });
});

describe('bloquear y levantar, con el estado actualizado tras cada acción (RF-2.6.6)', () => {
  it('bloquear pasa el cliente a BLOQUEADO y el bloqueo queda en el historial como vigente', async () => {
    const { clienteId } = await clienteNuevo();
    const op = operador();

    const creado = await op.crearBloqueo(clienteId, cuerpoDeBloqueo({ motivo: ' Fraude ', hasta: '' }), randomUUID());

    expect(creado).toMatchObject({ motivo: 'Fraude', vigente: true, creadoPor: SUB_OPERADOR });
    expect(creado).not.toHaveProperty('hasta');
    expect((await op.obtenerEstadoCuenta(clienteId)).estado).toBe('BLOQUEADO');
    const { items } = await op.listarBloqueos(clienteId);
    expect(items.map((b) => [b.bloqueoId, estadoDeBloqueo(b)])).toEqual([[creado.bloqueoId, 'vigente']]);
  });

  it('con fin: lo guarda como instante', async () => {
    const { clienteId } = await clienteNuevo();
    const cuerpo = cuerpoDeBloqueo({ motivo: 'Revisión', hasta: '2099-06-01T10:30' });

    const creado = await operador().crearBloqueo(clienteId, cuerpo, randomUUID());

    expect(Date.parse(creado.hasta!)).toBe(Date.parse(cuerpo.hasta!));
  });

  it('levantar vuelve al cliente a ACTIVO y el bloqueo queda en el historial como levantado, con quién, cuándo y por qué', async () => {
    const { clienteId } = await clienteNuevo();
    const op = operador();
    const creado = await op.crearBloqueo(clienteId, { motivo: 'Fraude' }, randomUUID());

    const levantado = await op.levantarBloqueo(clienteId, creado.bloqueoId, cuerpoDeLevantamiento({ motivo: ' Resuelto ' }));

    expect(levantado).toMatchObject({ vigente: false, levantadoPor: SUB_OPERADOR, motivoLevantamiento: 'Resuelto' });
    expect(levantado.levantadoEn).toBeTruthy();
    expect(await op.obtenerEstadoCuenta(clienteId)).toEqual({ clienteId, estado: 'ACTIVO', bloqueosVigentes: [] });
    expect((await op.listarBloqueos(clienteId)).items.map(estadoDeBloqueo)).toEqual(['levantado']);
  });

  it('el historial se pagina y trae vigentes y levantados', async () => {
    const { clienteId } = await clienteNuevo();
    const op = operador();
    const primero = await op.crearBloqueo(clienteId, { motivo: 'Uno' }, randomUUID());
    await op.crearBloqueo(clienteId, { motivo: 'Dos' }, randomUUID());
    await op.crearBloqueo(clienteId, { motivo: 'Tres' }, randomUUID());
    await op.levantarBloqueo(clienteId, primero.bloqueoId, { motivo: 'Listo' });

    const uno = await op.listarBloqueos(clienteId, { page: 0, size: 2 });
    const dos = await op.listarBloqueos(clienteId, { page: 1, size: 2 });

    expect([uno.totalElementos, uno.totalPaginas, uno.items.length, dos.items.length]).toEqual([3, 2, 2, 1]);
    expect([...uno.items, ...dos.items].map(estadoDeBloqueo).sort()).toEqual(['levantado', 'vigente', 'vigente']);
  });

  it('un bloqueo con fecha que ya pasó figura como vencido y no se puede levantar (409)', async () => {
    const { clienteId } = await clienteNuevo();
    const op = operador();
    const creado = await op.crearBloqueo(clienteId, { motivo: 'Breve', hasta: new Date(Date.now() + 700).toISOString() }, randomUUID());
    await new Promise((resolver) => setTimeout(resolver, 900));

    const { items } = await op.listarBloqueos(clienteId);
    const error = await rechazo(op.levantarBloqueo(clienteId, creado.bloqueoId, { motivo: 'Tarde' }));

    expect(items.map(estadoDeBloqueo)).toEqual(['vencido']);
    expect(error).toMatchObject({ estado: 409, type: '/errores/bloqueo-no-vigente' });
    expect(mensajeDeBloqueo(error)).toContain('ya venció');
    expect((await op.obtenerEstadoCuenta(clienteId)).estado).toBe('ACTIVO');
  });
});

describe('lo que M2 rechaza, con su texto', () => {
  it('409: levantar dos veces el mismo bloqueo', async () => {
    const { clienteId } = await clienteNuevo();
    const op = operador();
    const creado = await op.crearBloqueo(clienteId, { motivo: 'Fraude' }, randomUUID());
    await op.levantarBloqueo(clienteId, creado.bloqueoId, { motivo: 'Uno' });

    const error = await rechazo(op.levantarBloqueo(clienteId, creado.bloqueoId, { motivo: 'Dos' }));

    expect(error).toMatchObject({ estado: 409, type: '/errores/bloqueo-ya-levantado' });
    expect(mensajeDeBloqueo(error)).toBe('Ese bloqueo ya estaba levantado.');
  });

  it('422: un fin que ya pasó', async () => {
    const { clienteId } = await clienteNuevo();

    const error = await rechazo(operador().crearBloqueo(clienteId, { motivo: 'X', hasta: '2001-01-01T00:00:00.000Z' }, randomUUID()));

    expect(error).toMatchObject({ estado: 422, type: '/errores/bloqueo-vencido' });
    expect(mensajeDeBloqueo(error)).toBe('El fin del bloqueo tiene que ser posterior a ahora.');
  });

  it('404: bloquear o levantar sobre algo que no existe', async () => {
    const { clienteId } = await clienteNuevo();
    const op = operador();

    const sinCliente = await rechazo(op.crearBloqueo(randomUUID(), { motivo: 'X' }, randomUUID()));
    const sinBloqueo = await rechazo(op.levantarBloqueo(clienteId, randomUUID(), { motivo: 'X' }));

    expect([sinCliente.estado, sinBloqueo.estado]).toEqual([404, 404]);
    expect(mensajeDeBloqueo(sinBloqueo)).toBe('No se encontró el cliente o el bloqueo.');
  });

  it('403: un cliente no puede bloquear', async () => {
    const { clienteId, api } = await clienteNuevo();

    await expect(api.crearBloqueo(clienteId, { motivo: 'X' }, randomUUID())).rejects.toMatchObject({ estado: 403 });
  });
});

// El alta como la arma `pantallas/operador.tsx`: el controlador de la spec 155 con la clave que el formulario abre al montarse.
function alta(api: ApiM2, clienteId: string, ahora?: () => Date) {
  const clave = crearClaveDeIdempotencia();
  clave.abrir();
  const alCrear = vi.fn();
  const controlador = crearBloqueoNuevo({
    crear: (campos, idempotencia, senal) => api.crearBloqueo(clienteId, cuerpoDeBloqueo(campos), idempotencia, { senal }),
    alCrear,
    clave,
    ...(ahora === undefined ? {} : { ahora }),
  });
  // Escribir, «Bloquear cliente» y «Bloquear» en el diálogo.
  const bloquear = async (campos: CamposBloqueo) => {
    controlador.cambiar(campos);
    controlador.pedir();
    await controlador.confirmar();
  };
  return { controlador, clave, alCrear, bloquear };
}
// Las `Idempotency-Key` con que se llamó a `crearBloqueo` (su tercer argumento).
const clavesDe = (pedido: { mock: { calls: unknown[][] } }) => pedido.mock.calls.map((llamada) => llamada[2]);
// Un `datetime-local` (hora de quien corre la prueba), como lo escribe el operador.
const horaLocal = (fecha: Date) => new Date(fecha.getTime() - fecha.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

describe('la Idempotency-Key del alta con confirmación (RF-2.6.6, spec 155)', () => {
  it('confirmar crea un solo bloqueo, avisa y recarga', async () => {
    const { clienteId } = await clienteNuevo();
    const op = operador();
    const { controlador, clave, alCrear, bloquear } = alta(op, clienteId);

    await bloquear({ motivo: 'Fraude', hasta: '' });

    expect(controlador.estado()).toMatchObject({ fase: 'hecho', aviso: 'Bloqueo registrado.' });
    expect(alCrear).toHaveBeenCalledTimes(1);
    expect(clave.actual()).toBeUndefined();
    const { items } = await op.listarBloqueos(clienteId);
    expect(items.map((b) => [b.motivo, estadoDeBloqueo(b)])).toEqual([['Fraude', 'vigente']]);
  });

  it('dos toques seguidos en «Bloquear» mandan un solo pedido', async () => {
    const { clienteId } = await clienteNuevo();
    const op = operador();
    const { controlador } = alta(op, clienteId);
    const pedido = vi.spyOn(op, 'crearBloqueo');
    controlador.cambiar({ motivo: 'Fraude' });
    controlador.pedir();

    await Promise.all([controlador.confirmar(), controlador.confirmar()]);

    expect(pedido).toHaveBeenCalledTimes(1);
    expect((await op.listarBloqueos(clienteId)).totalElementos).toBe(1);
  });

  it('un envío que llegó a M2 pero cuya respuesta se perdió traba los campos y se reintenta con la misma clave: queda un solo bloqueo', async () => {
    const { clienteId } = await clienteNuevo();
    const op = operador();
    const { controlador, clave, bloquear } = alta(op, clienteId);
    const original = op.crearBloqueo.bind(op);
    const pedido = vi.spyOn(op, 'crearBloqueo').mockImplementationOnce(async (...argumentos) => {
      await original(...argumentos);
      throw new ErrorDeApi({ sinRespuesta: true, estado: 504, type: '/panel/errores/m2-no-responde', title: 'M2 no responde' });
    });

    await bloquear({ motivo: 'Fraude', hasta: '' });
    expect(controlador.estado()).toMatchObject({ fase: 'incierto', camposTrabados: true, error: { sinRespuesta: true } });
    const [primera] = clavesDe(pedido);
    expect(clave.actual()).toBe(primera);
    await controlador.reintentar();

    expect(controlador.estado()).toMatchObject({ fase: 'hecho', camposTrabados: false });
    expect(clavesDe(pedido)).toEqual([primera, primera]);
    expect((await op.listarBloqueos(clienteId)).totalElementos).toBe(1);
    expect(clave.actual()).toBeUndefined();
  });

  it('un 503 con la base ya confirmada: el reintento con la misma clave recibe el bloqueo guardado y no lo duplica', async () => {
    const { clienteId } = await clienteNuevo();
    const op = operador();
    const { controlador, bloquear } = alta(op, clienteId);
    const original = op.crearBloqueo.bind(op);
    let guardado: string | undefined;
    const pedido = vi.spyOn(op, 'crearBloqueo').mockImplementationOnce(async (...argumentos) => {
      guardado = (await original(...argumentos)).bloqueoId;
      throw new ErrorDeApi({ sinRespuesta: false, estado: 503, type: 'about:blank', title: 'Servicio no disponible' });
    });

    await bloquear({ motivo: 'Fraude', hasta: '' });
    expect(controlador.estado()).toMatchObject({ fase: 'incierto', camposTrabados: true, error: { estado: 503 } });
    await controlador.reintentar();

    expect(controlador.estado().fase).toBe('hecho');
    const [primera, segunda] = clavesDe(pedido);
    expect(segunda).toBe(primera);
    const { items } = await op.listarBloqueos(clienteId);
    expect(items.map((b) => b.bloqueoId)).toEqual([guardado]);
  });

  it('un 422 de M2 (una fecha que el panel aceptó con su reloj atrasado) se corrige y va con la misma clave, que M2 registra', async () => {
    const { clienteId } = await clienteNuevo();
    const op = operador();
    const { controlador, bloquear } = alta(op, clienteId, () => new Date(Date.now() - 48 * 3600_000));
    const pedido = vi.spyOn(op, 'crearBloqueo');

    await bloquear({ motivo: 'Revisión', hasta: horaLocal(new Date(Date.now() - 3600_000)) });
    expect(controlador.estado()).toMatchObject({ fase: 'rechazado', camposTrabados: false, error: { estado: 422, type: '/errores/bloqueo-vencido' } });
    controlador.cancelar();
    controlador.cambiar({ hasta: '' });
    controlador.pedir();
    await controlador.confirmar();

    expect(controlador.estado().fase).toBe('hecho');
    const [primera, segunda] = clavesDe(pedido);
    expect(segunda).toBe(primera);
    const { items } = await op.listarBloqueos(clienteId);
    expect(items.map((b) => b.motivo)).toEqual(['Revisión']);
    expect(items[0]).not.toHaveProperty('hasta');
  });

  it('la misma clave con otro motivo es una clave reutilizada (422)', async () => {
    const { clienteId } = await clienteNuevo();
    const op = operador();
    const clave = randomUUID();
    await op.crearBloqueo(clienteId, { motivo: 'Uno' }, clave);

    const error = await rechazo(op.crearBloqueo(clienteId, { motivo: 'Otro' }, clave));

    expect(error).toMatchObject({ estado: 422, type: '/errores/idempotencia-reutilizada' });
    expect(mensajeDeBloqueo(error)).toBe('Ya había un bloqueo registrado con esta clave: revisá el historial antes de registrar otro.');
    expect((await op.listarBloqueos(clienteId)).totalElementos).toBe(1);
  });
});
