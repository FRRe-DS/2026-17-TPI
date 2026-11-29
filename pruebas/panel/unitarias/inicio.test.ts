import { describe, expect, it } from 'vitest';
import { ErrorDeApi } from '../../../panel/cliente/src/api/errores.js';
import type { components } from '../../../panel/cliente/src/generado/contrato.js';
import { cargasDeInicio, franjaDeEstado, saludo, VIAJES_DE_INICIO, viajesDeInicio } from '../../../panel/cliente/src/logica/inicio.js';

// Lo que muestra Inicio (spec 119, T5; RF-2.1.83.4, RF-2.6.83.1), sin React: cuántos viajes, qué dice la franja del estado de cuenta y
// el saludo. Qué pide cada sección está en `cargasDeInicio`; lo prueba también la de integración, contra M2.

type Viaje = components['schemas']['ViajeResumen'];
type Bloqueo = components['schemas']['Bloqueo'];

const CLIENTE = '3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b';
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const viaje = (n: number): Viaje => ({ viajeId: uuid(n), estado: n % 2 === 0 ? 'IN_PROGRESS' : 'COMPLETED' });
const pagina = (cantidad: number) => ({
  items: Array.from({ length: cantidad }, (_, i) => viaje(i + 1)),
  page: 0,
  size: VIAJES_DE_INICIO,
  totalElementos: cantidad,
  totalPaginas: Math.ceil(cantidad / VIAJES_DE_INICIO),
});
const bloqueo = (n: number): Bloqueo => ({ bloqueoId: uuid(100 + n), motivo: 'Pagos pendientes', vigente: true, creadoEn: '2026-11-28T12:00:00Z', creadoPor: 'operador-1' });
const cuenta = (estado: 'ACTIVO' | 'BLOQUEADO', bloqueos: number) => ({
  clienteId: CLIENTE,
  estado,
  bloqueosVigentes: Array.from({ length: bloqueos }, (_, i) => bloqueo(i + 1)),
});

describe('viajesDeInicio: hasta 5, los de la primera página (RF-2.1.83.4)', () => {
  it('Inicio pide 5', () => {
    expect(VIAJES_DE_INICIO).toBe(5);
  });

  it('sin viajes no hay ninguno', () => {
    expect(viajesDeInicio(pagina(0))).toEqual([]);
  });

  it('con menos de 5 muestra los que hay, en el orden de M2', () => {
    expect(viajesDeInicio(pagina(3)).map((v) => v.viajeId)).toEqual([uuid(1), uuid(2), uuid(3)]);
  });

  it('con 5 muestra los 5', () => {
    expect(viajesDeInicio(pagina(5))).toHaveLength(5);
  });

  it('si la página trajera más, solo los primeros 5', () => {
    expect(viajesDeInicio(pagina(7)).map((v) => v.viajeId)).toEqual([1, 2, 3, 4, 5].map(uuid));
  });
});

describe('franjaDeEstado (RF-2.6.83.1)', () => {
  it('activa y sin bloqueos', () => {
    expect(franjaDeEstado(cuenta('ACTIVO', 0))).toEqual({ bloqueada: false, estado: 'Cuenta activa', detalle: 'Sin bloqueos vigentes' });
  });

  it('bloqueada con un bloqueo, en singular', () => {
    expect(franjaDeEstado(cuenta('BLOQUEADO', 1))).toEqual({ bloqueada: true, estado: 'Cuenta bloqueada', detalle: '1 bloqueo vigente' });
  });

  it('bloqueada con varios, cuántos son', () => {
    expect(franjaDeEstado(cuenta('BLOQUEADO', 3))).toEqual({ bloqueada: true, estado: 'Cuenta bloqueada', detalle: '3 bloqueos vigentes' });
  });

  it('lo decide el estado que informa M2, no la cantidad de la lista', () => {
    expect(franjaDeEstado(cuenta('BLOQUEADO', 0)).bloqueada).toBe(true);
    expect(franjaDeEstado(cuenta('ACTIVO', 0)).bloqueada).toBe(false);
  });
});

describe('saludo', () => {
  it('«Hola,» y el nombre del perfil', () => {
    expect(saludo('Ana')).toBe('Hola, Ana');
  });

  it('sin los espacios de los costados', () => {
    expect(saludo('  Ana  ')).toBe('Hola, Ana');
  });

  it('un nombre de 100 caracteres queda entero: lo recorta la vista, y el lector de pantalla lo lee completo', () => {
    const largo = 'Á'.repeat(100);

    expect(saludo(largo)).toBe(`Hola, ${largo}`);
  });

  it('sin nombre, solo «Hola»', () => {
    expect(saludo('')).toBe('Hola');
    expect(saludo('   ')).toBe('Hola');
  });
});

describe('cargasDeInicio: qué pide cada sección', () => {
  const senal = new AbortController().signal;
  const perfil = { clienteId: CLIENTE, nombre: 'Ana' };

  function apiDePrueba(obtenerCliente: () => Promise<unknown>) {
    const pedidos: { operacion: string; argumentos: unknown[] }[] = [];
    const registrar =
      (operacion: string, respuesta: () => Promise<unknown>) =>
      (...argumentos: unknown[]) => {
        pedidos.push({ operacion, argumentos });
        return respuesta();
      };
    const api = {
      obtenerCliente: registrar('obtenerCliente', obtenerCliente),
      obtenerEstadoCuenta: registrar('obtenerEstadoCuenta', async () => cuenta('ACTIVO', 0)),
      listarHistorialViajes: registrar('listarHistorialViajes', async () => pagina(0)),
    };
    return { api: api as unknown as Parameters<typeof cargasDeInicio>[0], pedidos };
  }

  it('el perfil de la sesión, con la señal de la carga', async () => {
    const { api, pedidos } = apiDePrueba(async () => perfil);

    expect(await cargasDeInicio(api, CLIENTE).perfil.cargar(senal)).toEqual({ tipo: 'existente', perfil });
    expect(pedidos).toEqual([{ operacion: 'obtenerCliente', argumentos: [CLIENTE, { senal }] }]);
  });

  it('un 404 del perfil es un resultado, «sin perfil», con el error de M2 (RF-2.1.119.3)', async () => {
    const noEncontrado = new ErrorDeApi({ sinRespuesta: false, estado: 404, type: '/errores/no-encontrado', title: 'No encontrado' });
    const { api } = apiDePrueba(async () => Promise.reject(noEncontrado));

    expect(await cargasDeInicio(api, CLIENTE).perfil.cargar(senal)).toEqual({ tipo: 'sin-perfil', error: noEncontrado });
  });

  it('cualquier otro error del perfil sigue siendo un error de la carga', async () => {
    const caido = new ErrorDeApi({ sinRespuesta: true, estado: 504, type: '/panel/errores/m2-no-responde', title: 'M2 no responde' });
    const { api } = apiDePrueba(async () => Promise.reject(caido));

    await expect(cargasDeInicio(api, CLIENTE).perfil.cargar(senal)).rejects.toBe(caido);
  });

  it('el estado de cuenta y la primera página de viajes con tamaño 5; una página sin viajes es «vacío»', async () => {
    const { api, pedidos } = apiDePrueba(async () => perfil);
    const cargas = cargasDeInicio(api, CLIENTE);

    await cargas.cuenta.cargar(senal);
    await cargas.viajes.cargar(senal);

    expect(pedidos).toEqual([
      { operacion: 'obtenerEstadoCuenta', argumentos: [CLIENTE, { senal }] },
      { operacion: 'listarHistorialViajes', argumentos: [CLIENTE, { page: 0, size: 5 }, { senal }] },
    ]);
    expect(cargas.viajes.esVacio(pagina(0))).toBe(true);
    expect(cargas.viajes.esVacio(pagina(2))).toBe(false);
  });
});
