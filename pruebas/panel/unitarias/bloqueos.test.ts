import { describe, expect, it } from 'vitest';
import { cargarContrato } from '../../../src/contrato/cargar.js';
import { ErrorDeApi, m2NoResponde } from '../../../panel/cliente/src/api/errores.js';
import {
  AVISO_CLAVE_REUTILIZADA,
  BLOQUEO_NUEVO,
  cuerpoDeBloqueo,
  cuerpoDeLevantamiento,
  falloDeBloqueo,
  LARGO_MAXIMO_MOTIVO,
  mensajeDeBloqueo,
  nombreDelCliente,
  nombreParaConfirmar,
  resumenDeBloqueo,
  trasFalloDeLevantamiento,
  validarBloqueo,
  validarBusqueda,
  validarLevantamiento,
} from '../../../panel/cliente/src/logica/bloqueos.js';

// Lo que hace la vista del operador (T29, RF-2.6.6) antes de llamar a M2: validar, armar el cuerpo y dar el texto de cada rechazo.

const ID = '3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b';
const AHORA = new Date('2026-10-27T12:00:00.000Z');
const esquemas = (cargarContrato().components as { schemas: Record<string, { properties: Record<string, { minLength?: number; maxLength?: number }> }> }).schemas;

describe('los límites son los del contrato', () => {
  it('el motivo de un bloqueo y el de un levantamiento: de 1 a 500', () => {
    for (const nombre of ['BloqueoNuevo', 'LevantamientoBloqueo']) {
      expect([esquemas[nombre]!.properties.motivo!.minLength, esquemas[nombre]!.properties.motivo!.maxLength]).toEqual([1, LARGO_MAXIMO_MOTIVO]);
    }
    expect(LARGO_MAXIMO_MOTIVO).toBe(500);
  });
});

describe('validarBusqueda: el cliente se busca por su UUID', () => {
  it('un UUID, con o sin espacios, es válido', () => {
    expect(validarBusqueda(ID)).toBeUndefined();
    expect(validarBusqueda(`  ${ID.toUpperCase()} `)).toBeUndefined();
  });

  it.each([[''], ['   '], ['abc'], [`${ID}0`], [ID.slice(1)]])('«%s» no es un UUID', (texto) => {
    expect(validarBusqueda(texto)).toBeTruthy();
  });
});

describe('validarBloqueo: motivo de 1 a 500 y fin opcional posterior a ahora', () => {
  it('sin motivo pide uno; con solo espacios también', () => {
    expect(validarBloqueo(BLOQUEO_NUEVO, AHORA)).toEqual({ motivo: 'Escribí el motivo.' });
    expect(validarBloqueo({ motivo: '   ', hasta: '' }, AHORA)).toEqual({ motivo: 'Escribí el motivo.' });
  });

  it('500 caracteres sí, 501 no; los espacios de los extremos no cuentan', () => {
    expect(validarBloqueo({ motivo: 'a'.repeat(500), hasta: '' }, AHORA)).toEqual({});
    expect(validarBloqueo({ motivo: ` ${'a'.repeat(500)} `, hasta: '' }, AHORA)).toEqual({});
    expect(validarBloqueo({ motivo: 'a'.repeat(501), hasta: '' }, AHORA)).toEqual({ motivo: 'Hasta 500 caracteres.' });
  });

  it('sin fin es válido: dura hasta que se levante', () => {
    expect(validarBloqueo({ motivo: 'Fraude', hasta: '' }, AHORA)).toEqual({});
  });

  it('un fin futuro es válido; uno pasado o igual a ahora no', () => {
    expect(validarBloqueo({ motivo: 'Fraude', hasta: '2099-01-01T00:00' }, AHORA)).toEqual({});
    expect(validarBloqueo({ motivo: 'Fraude', hasta: '2001-01-01T00:00' }, AHORA)).toEqual({ hasta: 'El fin tiene que ser posterior a ahora.' });
  });

  it('un fin igual al instante de ahora tampoco es posterior', () => {
    expect(validarBloqueo({ motivo: 'Fraude', hasta: '2026-10-27T12:00' }, new Date('2026-10-27T12:00'))).toHaveProperty('hasta');
    expect(validarBloqueo({ motivo: 'Fraude', hasta: '2026-10-27T12:01' }, new Date('2026-10-27T12:00'))).toEqual({});
  });

  it('un fin que no es una fecha válida, o de más de cuatro cifras de año, se rechaza', () => {
    expect(validarBloqueo({ motivo: 'Fraude', hasta: 'mañana' }, AHORA)).toHaveProperty('hasta');
    expect(validarBloqueo({ motivo: 'Fraude', hasta: '10000-01-01T00:00' }, AHORA)).toHaveProperty('hasta');
  });
});

describe('cuerpoDeBloqueo', () => {
  it('el motivo sin espacios de los extremos; sin fin no manda `hasta`', () => {
    expect(cuerpoDeBloqueo({ motivo: '  Fraude ', hasta: '' })).toEqual({ motivo: 'Fraude' });
  });

  it('con fin, lo manda como instante UTC en el formato del contrato', () => {
    const cuerpo = cuerpoDeBloqueo({ motivo: 'Fraude', hasta: '2099-01-01T08:30' });

    expect(cuerpo.hasta).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(cuerpo.hasta).toBe(new Date('2099-01-01T08:30').toISOString());
  });
});

describe('levantar: el motivo de 1 a 500', () => {
  it('validación y cuerpo', () => {
    expect(validarLevantamiento({ motivo: '' })).toEqual({ motivo: 'Escribí el motivo.' });
    expect(validarLevantamiento({ motivo: 'a'.repeat(501) })).toEqual({ motivo: 'Hasta 500 caracteres.' });
    expect(validarLevantamiento({ motivo: 'Resuelto' })).toEqual({});
    expect(cuerpoDeLevantamiento({ motivo: ' Resuelto ' })).toEqual({ motivo: 'Resuelto' });
  });
});

describe('mensajeDeBloqueo: un texto por cada rechazo conocido', () => {
  const error = (estado: number, type = 'about:blank') => new ErrorDeApi({ sinRespuesta: false, estado, type, title: 'T' });

  it.each([
    [error(409, '/errores/bloqueo-ya-levantado'), 'Ese bloqueo ya estaba levantado.'],
    [error(409, '/errores/bloqueo-no-vigente'), 'Ese bloqueo ya venció por su fecha: no hace falta levantarlo.'],
    [error(422, '/errores/bloqueo-vencido'), 'El fin del bloqueo tiene que ser posterior a ahora.'],
    [error(422, '/errores/bloqueo-hasta-fuera-de-rango'), 'El fin del bloqueo tiene que ser anterior al año 10000.'],
    [error(422, '/errores/idempotencia-reutilizada'), 'Ya había un bloqueo registrado con esta clave: revisá el historial antes de registrar otro.'],
    [error(404), 'No se encontró el cliente o el bloqueo.'],
  ])('%#', (e, texto) => {
    expect(mensajeDeBloqueo(e)).toBe(texto);
  });

  it('un 409 o un 422 con otro type, un 400 y un 500 no tienen texto propio', () => {
    for (const e of [error(409), error(409, '/errores/otro'), error(422, '/errores/otro'), error(400), error(403), error(500)]) {
      expect(mensajeDeBloqueo(e)).toBeUndefined();
    }
  });
});

// La confirmación del bloqueo y el destino de cada falla (spec 155, T3).

const fallo = (estado: number, type = 'about:blank') => new ErrorDeApi({ sinRespuesta: false, estado, type, title: 'T' });
// Sin conexión, el panel arma el mismo error que su `504` (`m2NoResponde`, api/errores.ts).
const sinConexion = () => m2NoResponde();

describe('nombreParaConfirmar: a quién se bloquea (RF-2.6.155.3, RF-2.6.155.10)', () => {
  it('con perfil, nombre y apellido separados por un espacio, sin los espacios de los extremos', () => {
    expect(nombreParaConfirmar({ nombre: ' Ana ', apellido: 'Pérez  ' }, ID)).toBe('Ana Pérez');
  });

  it('sin perfil (no se pudo obtener), el UUID del cliente', () => {
    expect(nombreParaConfirmar(undefined, ID)).toBe(ID);
  });

  it('con 100 + 100 caracteres, completos, sin recortar', () => {
    const nombre = 'N'.repeat(100);
    const apellido = 'A'.repeat(100);

    expect(nombreParaConfirmar({ nombre, apellido }, ID)).toBe(`${nombre} ${apellido}`);
    expect(nombreParaConfirmar({ nombre, apellido }, ID)).toHaveLength(201);
  });
});

describe('nombreDelCliente: lo único del perfil que ve el operador (RF-2.6.155.1, RNF-19.155.1)', () => {
  it('del perfil entero se queda con el nombre y el apellido, sin teléfono ni fecha de nacimiento', () => {
    const perfil = { clienteId: ID, nombre: 'Ana', apellido: 'Gómez', telefono: '+5493624000000', fechaNacimiento: '1990-05-14' };

    expect(nombreDelCliente(perfil)).toStrictEqual({ nombre: 'Ana', apellido: 'Gómez' });
  });
});

describe('resumenDeBloqueo: el motivo y hasta cuándo (RF-2.6.155.3)', () => {
  it('con fin, el motivo sin espacios de los extremos y la fecha como la escribió el operador', () => {
    expect(resumenDeBloqueo({ motivo: '  Revisión de pagos ', hasta: '2026-12-31T23:59' })).toEqual({
      motivo: 'Revisión de pagos',
      vigencia: 'Hasta el 2026-12-31 23:59',
    });
  });

  it('sin fin, «Hasta que se levante»', () => {
    expect(resumenDeBloqueo({ motivo: 'Fraude', hasta: '  ' })).toEqual({ motivo: 'Fraude', vigencia: 'Hasta que se levante' });
  });

  it('un motivo de 500 caracteres va completo', () => {
    expect(resumenDeBloqueo({ motivo: 'm'.repeat(500), hasta: '' }).motivo).toHaveLength(500);
  });
});

describe('falloDeBloqueo: si M2 pudo haber guardado el bloqueo (RF-2.6.155.8, RF-2.6.155.9)', () => {
  it.each([400, 401, 403, 404, 422])('un %i es corregible: M2 no guardó nada', (estado) => {
    expect(falloDeBloqueo(fallo(estado))).toBe('corregible');
  });

  it('el 422 de clave reutilizada también es un 4xx corregible (el controlador lo mira antes)', () => {
    expect(falloDeBloqueo(fallo(422, '/errores/idempotencia-reutilizada'))).toBe('corregible');
  });

  it.each([500, 503])('un %i es incierto: la base pudo confirmar antes de la falla', (estado) => {
    expect(falloDeBloqueo(fallo(estado))).toBe('incierto');
  });

  it('el 504 del panel y la falta de conexión son inciertos', () => {
    expect(falloDeBloqueo(m2NoResponde('req-1'))).toBe('incierto');
    expect(falloDeBloqueo(sinConexion())).toBe('incierto');
  });

  it('un 201 que no se pudo leer es incierto: M2 respondió bien, pero el panel no sabe qué', () => {
    expect(falloDeBloqueo(fallo(201))).toBe('incierto');
  });
});

describe('trasFalloDeLevantamiento: qué ofrece el diálogo de levantar después de un error (RF-2.6.155.7)', () => {
  it('un 400 deja corregir el motivo', () => {
    expect(trasFalloDeLevantamiento(fallo(400))).toBe('corregir');
  });

  it.each([
    [fallo(404)],
    [fallo(409, '/errores/bloqueo-ya-levantado')],
    [fallo(409, '/errores/bloqueo-no-vigente')],
  ])('un 404 o un 409 deja solo «Cancelar»: volver a mandar no sirve (%#)', (e) => {
    expect(trasFalloDeLevantamiento(e)).toBe('cancelar');
  });

  it('un 503 y la falta de respuesta ofrecen «Reintentar»', () => {
    expect(trasFalloDeLevantamiento(fallo(503))).toBe('reintentar');
    expect(trasFalloDeLevantamiento(sinConexion())).toBe('reintentar');
  });
});

describe('el aviso del 422 de clave reutilizada (RF-2.6.155.12)', () => {
  it('es el texto literal de la spec, y es el que da mensajeDeBloqueo', () => {
    expect(AVISO_CLAVE_REUTILIZADA).toBe('Ya había un bloqueo registrado con esta clave: revisá el historial antes de registrar otro.');
    expect(mensajeDeBloqueo(fallo(422, '/errores/idempotencia-reutilizada'))).toBe(AVISO_CLAVE_REUTILIZADA);
  });
});
