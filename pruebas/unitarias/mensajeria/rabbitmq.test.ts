import { beforeEach, describe, expect, it, vi } from 'vitest';

// Spec 176 (RNF-19.176.1, revisión de 176/V): si `canal.publish` lanza en el momento (amqplib lo hace con un canal ya cerrado),
// el publicador rechaza con un código fijo y vuelve a conectar en la próxima publicación. El caso no se puede provocar con un
// broker real sin carreras, así que amqplib se reemplaza por un doble.

const URL_CON_CLAVE = 'amqp://m2:clave-centinela@broker:5672';
const conectar = vi.fn();

vi.mock('amqplib', () => ({ connect: (...argumentos: unknown[]) => conectar(...argumentos) }));

const { crearPublicador, FalloPublicacion } = await import('../../../src/mensajeria/rabbitmq.js');

function conexionFalsa(publicar: () => boolean) {
  const canal = { on: vi.fn(), assertExchange: vi.fn(async () => ({})), publish: vi.fn(publicar) };
  return { on: vi.fn(), createConfirmChannel: vi.fn(async () => canal) };
}

const sobre = {
  eventoId: '6f1c2a7e-3b4d-4c5e-9f60-1a2b3c4d5e6f',
  tipoEvento: 'bloqueo.creado' as const,
  versionEvento: 1,
  ocurridoEn: '2026-12-01T13:45:10.123Z',
  correlacionId: 'corr',
  datos: { clienteId: 'c', bloqueoId: 'b', hasta: null, estadoCuenta: 'BLOQUEADO' as const },
};

describe('crearPublicador: publish que lanza en el momento', () => {
  beforeEach(() => {
    conectar.mockReset();
  });

  it('rechaza con sin-conexion, sin el mensaje de amqplib, y la próxima publicación abre otra conexión', async () => {
    conectar.mockResolvedValue(
      conexionFalsa(() => {
        throw new Error(`Channel closed (${URL_CON_CLAVE})`);
      }),
    );
    const publicador = crearPublicador({ url: URL_CON_CLAVE, tiempoMs: 1000 });

    const error = await publicador.publicar(sobre).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(FalloPublicacion);
    expect((error as InstanceType<typeof FalloPublicacion>).codigo).toBe('sin-conexion');
    expect(String((error as Error).message)).not.toContain('clave-centinela');

    await publicador.publicar(sobre).catch(() => undefined);
    expect(conectar).toHaveBeenCalledTimes(2);
    await publicador.cerrar();
  });
});
