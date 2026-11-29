import { randomUUID } from 'node:crypto';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { ApiM2 } from '../../../panel/cliente/src/api/m2.js';
import { ETIQUETA_VIAJES } from '../../../panel/cliente/src/fuentes/viajes-simulados.js';
import { CLIENTE_DE_EJEMPLO, cuerpoDeAlta } from '../../../panel/cliente/src/logica/campos-cliente.js';
import { cargarEjemplo } from '../../../panel/cliente/src/logica/ejemplo.js';
import { crearCarga, type EstadoCarga, type OpcionesCarga } from '../../../panel/cliente/src/logica/estados.js';
import { cargasDeInicio, saludo } from '../../../panel/cliente/src/logica/inicio.js';
import { SeccionesDeInicio, SinPerfil } from '../../../panel/cliente/src/pantallas/inicio.js';
import { idsDeEjemplo } from '../../../panel/m6-simulado/ids.js';
import { levantarPanelConM2, REINTENTAR_DESPUES_S, type PanelConM2 } from '../ayudas/panel-con-m2.js';

// La pantalla `inicio` (spec 119, T5; RF-2.1.83.4, RF-2.1.119.3, RF-2.4.83.1, RF-2.4.83.2, RF-2.6.83.1) contra el panel de verdad:
// PostgreSQL, M2, el panel y el M6 simulado, también caído. Cada sección corre la misma carga que la pantalla (`cargasDeInicio` con
// `crearCarga`, que es lo que `usarCarga` conecta con React) y se dibuja con lo que contestó M2. Lo que se ve en Chrome lo recorre
// `pruebas/panel/navegador/inicio.test.ts`, también el título antes de que llegue el perfil: `renderToStaticMarkup` no puede dibujar
// `Inicio` entero, porque sus cargas usan `useSyncExternalStore`, que en el servidor pide otra lectura.

let panel: PanelConM2;
beforeAll(async () => {
  panel = await levantarPanelConM2();
});
afterEach(async () => {
  await panel.ponerModo('normal');
});
afterAll(async () => {
  await panel?.cerrar();
});

const OPERADOR = 'operador-de-prueba';
const sesionDe = (clienteId: string) => ({ rol: 'CLIENTE' as const, sub: clienteId });

async function clienteNuevo(): Promise<{ clienteId: string; api: ApiM2 }> {
  const clienteId = randomUUID();
  const api = panel.api(() => sesionDe(clienteId));
  await api.crearCliente(cuerpoDeAlta(CLIENTE_DE_EJEMPLO), randomUUID());
  return { clienteId, api };
}

async function clienteConEjemplo(): Promise<{ clienteId: string; api: ApiM2 }> {
  const cliente = await clienteNuevo();
  await cargarEjemplo({ api: cliente.api, viajes: panel.viajes }, cliente.clienteId, () => undefined);
  return cliente;
}

// Una carga tal como la corre la pantalla, hasta que deja de estar «cargando». `reintentar` es el botón «Reintentar» de la sección.
async function cargada<T>(opciones: OpcionesCarga<T>): Promise<{ estado: EstadoCarga<T>; reintentar: () => Promise<EstadoCarga<T>> }> {
  const carga = crearCarga(opciones);
  const terminada = () =>
    new Promise<EstadoCarga<T>>((resolver) => {
      const quitar = carga.suscribir(() => {
        const estado = carga.estado();
        if (estado.fase === 'cargando') return;
        quitar();
        resolver(estado);
      });
    });
  const primera = terminada();
  carga.iniciar();
  return {
    estado: await primera,
    reintentar: () => {
      const otra = terminada();
      carga.reintentar();
      return otra;
    },
  };
}

// Las secciones de Inicio de un cliente con perfil: corre las tres cargas y dibuja lo que trajeron.
async function inicioDe(api: ApiM2, clienteId: string, otrasCargas: Partial<ReturnType<typeof cargasDeInicio>> = {}) {
  const cargas = { ...cargasDeInicio(api, clienteId), ...otrasCargas };
  const perfil = await cargada(cargas.perfil);
  if (perfil.estado.fase !== 'listo' || perfil.estado.datos.tipo !== 'existente') throw new Error('el cliente no tiene perfil');
  const datosDelPerfil = perfil.estado.datos.perfil;
  const [cuenta, viajes] = await Promise.all([cargada(cargas.cuenta), cargada(cargas.viajes)]);
  const dibujar = () =>
    renderToStaticMarkup(
      createElement(SeccionesDeInicio, {
        perfil: datosDelPerfil,
        cuenta: cuenta.estado,
        alReintentarCuenta: () => undefined,
        viajes: viajes.estado,
        alReintentarViajes: () => undefined,
        etiquetaDeViajes: ETIQUETA_VIAJES,
      }),
    );
  return { perfil: datosDelPerfil, cuenta, viajes, dibujar };
}

const enlaceA = (hash: string) => `href="${hash}"`;
// La sección de los viajes, sola: desde su título hasta el de «Tu cuenta».
const seccionDeViajes = (html: string) => html.slice(html.indexOf('Últimos viajes'), html.indexOf('Tu cuenta'));
const franja = (html: string) => html.slice(0, html.indexOf('Últimos viajes'));

describe('Inicio de un cliente con perfil (RF-2.1.83.4)', () => {
  it('saludo, franja activa con el enlace a Estado de cuenta, los viajes del ejemplo, «Tu cuenta» y la etiqueta de los simulados', async () => {
    const { clienteId, api } = await clienteConEjemplo();
    const ids = idsDeEjemplo(clienteId);

    const { perfil, viajes, dibujar } = await inicioDe(api, clienteId);
    const html = dibujar();

    expect(saludo(perfil.nombre)).toBe('Hola, Ana');
    expect(franja(html)).toContain('Cuenta activa');
    expect(franja(html)).toContain('Sin bloqueos vigentes');
    expect(franja(html)).toMatch(/<a [^>]*href="#\/estado-cuenta"[^>]*>Ver estado de cuenta<\/a>/);
    // La primera página, pedida con tamaño 5: el ejemplo tiene dos viajes y se muestran los dos.
    expect(viajes.estado).toMatchObject({ fase: 'listo', datos: { page: 0, size: 5, totalElementos: 2 } });
    expect(seccionDeViajes(html)).toContain(enlaceA(`#/calificar/${ids.completado}`));
    expect(seccionDeViajes(html)).toContain('Completado');
    expect(seccionDeViajes(html)).toContain('En curso');
    expect(seccionDeViajes(html)).toContain(ids.enCurso);
    for (const hash of ['#/perfil', '#/direcciones', '#/preferencias']) expect(html).toContain(enlaceA(hash));
    expect(html).toContain('Ana Gómez');
    expect(html).toContain(`Viajes de prueba · ${ETIQUETA_VIAJES}`);
  });

  it('sin fechas ni puntajes que M2 no informa en el historial (RF-2.4.83.1)', async () => {
    const { clienteId, api } = await clienteConEjemplo();

    const { viajes, dibujar } = await inicioDe(api, clienteId);

    expect(viajes.estado.fase).toBe('listo');
    if (viajes.estado.fase !== 'listo') return;
    for (const viaje of viajes.estado.datos.items) {
      expect(viaje).not.toHaveProperty('iniciadoEn');
      expect(viaje).not.toHaveProperty('finalizadoEn');
    }
    // Ni un instante ISO ni un puntaje («4 de 5», «4/5»); el «/5…» de un enlace a un viaje no cuenta.
    expect(seccionDeViajes(dibujar())).not.toMatch(/\d{4}-\d{2}-\d{2}T|\d de 5|\d\/5\b/);
  });

  it('tras calificar, el viaje dice «Calificado» y lleva a Calificaciones, sin el puntaje (RF-2.5.83.3)', async () => {
    const { clienteId, api } = await clienteConEjemplo();
    const ids = idsDeEjemplo(clienteId);
    await api.calificarConductor(clienteId, { viajeId: ids.completado, puntaje: 4 }, randomUUID());

    const viajes = seccionDeViajes((await inicioDe(api, clienteId)).dibujar());

    expect(viajes).toMatch(/<a [^>]*href="#\/calificaciones"[^>]*>Calificado/);
    expect(viajes).not.toContain(enlaceA(`#/calificar/${ids.completado}`));
    expect(viajes).not.toMatch(/4 de 5|4\/5/);
  });

  it('sin viajes: «Todavía no tenés viajes.», sin «Calificar»', async () => {
    const { clienteId, api } = await clienteNuevo();

    const { viajes, dibujar } = await inicioDe(api, clienteId);

    expect(viajes.estado.fase).toBe('vacio');
    expect(seccionDeViajes(dibujar())).toContain('Todavía no tenés viajes.');
    expect(seccionDeViajes(dibujar())).not.toContain('#/calificar/');
  });
});

describe('la franja de una cuenta bloqueada (RF-2.6.83.1)', () => {
  it('dice «Cuenta bloqueada» y cuántos bloqueos vigentes hay, con el enlace a Estado de cuenta; el resto de Inicio sigue', async () => {
    const { clienteId, api } = await clienteConEjemplo();
    const operador = panel.api(() => ({ rol: 'OPERADOR', sub: OPERADOR }));
    await operador.crearBloqueo(clienteId, { motivo: 'Pagos pendientes' }, randomUUID());

    const conUno = (await inicioDe(api, clienteId)).dibujar();
    await operador.crearBloqueo(clienteId, { motivo: 'Reclamo abierto' }, randomUUID());
    const conDos = (await inicioDe(api, clienteId)).dibujar();

    expect(franja(conUno)).toContain('Cuenta bloqueada');
    expect(franja(conUno)).toContain('1 bloqueo vigente');
    expect(franja(conDos)).toContain('2 bloqueos vigentes');
    expect(franja(conDos)).toContain(enlaceA('#/estado-cuenta'));
    // Un bloqueo impide pedir viajes, no usar la cuenta: los viajes y los accesos siguen ahí.
    expect(seccionDeViajes(conDos)).toContain('#/calificar/');
    expect(conDos).toContain(enlaceA('#/perfil'));
  });
});

describe('con el M6 simulado caído (RF-2.4.83.2)', () => {
  it('solo los viajes muestran que M6 no contestó, con la cuenta del Retry-After y «Reintentar»; la franja y «Tu cuenta» andan', async () => {
    const { clienteId, api } = await clienteConEjemplo();
    await panel.ponerModo('caido');

    const { cuenta, viajes, dibujar } = await inicioDe(api, clienteId);
    const html = dibujar();

    expect(viajes.estado).toMatchObject({ fase: 'error', error: { estado: 503, reintentarEnS: REINTENTAR_DESPUES_S } });
    expect(cuenta.estado.fase).toBe('listo');
    expect(seccionDeViajes(html)).toContain('La lista de viajes depende del módulo de viajes (M6), que no contestó.');
    expect(seccionDeViajes(html)).toContain(`Podés reintentar en ${REINTENTAR_DESPUES_S} s.`);
    expect(seccionDeViajes(html)).toContain('role="timer"');
    expect(seccionDeViajes(html)).toContain('Reintentar');
    expect(seccionDeViajes(html)).not.toContain('Todavía no tenés viajes');
    expect(franja(html)).toContain('Cuenta activa');
    expect(franja(html)).not.toContain('M6');
    expect(html).toContain(enlaceA('#/direcciones'));
  });

  it('al volver M6, «Reintentar» trae los viajes', async () => {
    const { clienteId, api } = await clienteConEjemplo();
    await panel.ponerModo('caido');
    const viajes = await cargada(cargasDeInicio(api, clienteId).viajes);
    expect(viajes.estado.fase).toBe('error');

    await panel.ponerModo('normal');

    expect(await viajes.reintentar()).toMatchObject({ fase: 'listo', datos: { totalElementos: 2 } });
  });
});

describe('si falla el estado de cuenta', () => {
  it('solo la franja muestra el error de M2 con «Reintentar»; el enlace, los viajes y «Tu cuenta» siguen', async () => {
    const { clienteId, api } = await clienteConEjemplo();
    // Un estado de cuenta que M2 rechaza de verdad: el de este cliente pedido con la sesión de otro.
    const otro = panel.api(() => sesionDe(randomUUID()));

    const { cuenta, dibujar } = await inicioDe(api, clienteId, { cuenta: cargasDeInicio(otro, clienteId).cuenta });
    const html = dibujar();

    expect(cuenta.estado).toMatchObject({ fase: 'error', error: { estado: 403 } });
    if (cuenta.estado.fase !== 'error') return;
    expect(franja(html)).toContain('role="alert"');
    expect(franja(html)).toContain(cuenta.estado.error.title);
    expect(franja(html)).toContain('Reintentar');
    expect(franja(html)).toContain(enlaceA('#/estado-cuenta'));
    expect(franja(html)).not.toContain('Cuenta activa');
    expect(seccionDeViajes(html)).toContain('#/calificar/');
    expect(html).toContain(enlaceA('#/preferencias'));
  });
});

describe('una identidad simulada sin perfil (RF-2.1.119.3)', () => {
  it('Inicio pide solo el perfil y muestra el aviso con el 404 de M2, sin franja, viajes ni accesos', async () => {
    const clienteId = randomUUID();
    const pedidos: string[] = [];
    const api = panel.api(
      () => sesionDe(clienteId),
      (pedido) => pedidos.push(`${pedido.metodo} ${pedido.ruta}`),
    );

    const perfil = await cargada(cargasDeInicio(api, clienteId).perfil);

    expect(perfil.estado).toMatchObject({ fase: 'listo', datos: { tipo: 'sin-perfil', error: { estado: 404 } } });
    // Un solo pedido, el del perfil: ni el estado de cuenta ni los viajes, que también darían 404.
    expect(pedidos).toHaveLength(1);
    expect(pedidos[0]).toMatch(new RegExp(`^GET \\S*/api/v1/clientes/${clienteId}$`));
    if (perfil.estado.fase !== 'listo' || perfil.estado.datos.tipo !== 'sin-perfil') return;
    const html = renderToStaticMarkup(createElement(SinPerfil, { error: perfil.estado.datos.error, alReintentar: () => undefined }));
    expect(html).toContain('Esta identidad todavía no tiene perfil en M2. Para crear uno, cerrá sesión y entrá como cliente nuevo.');
    expect(html).toContain(perfil.estado.datos.error.title);
    expect(html).toContain('404');
    expect(html).toContain('Reintentar');
    for (const ausente of ['Últimos viajes', 'Tu cuenta', 'Ver estado de cuenta', 'Cuenta activa']) expect(html).not.toContain(ausente);
  });
});
