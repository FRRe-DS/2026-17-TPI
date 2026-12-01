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
  const modelo = { on: vi.fn(), createConfirmChannel: vi.fn(async () => canal) };
  modelo.on.mockReturnValue(modelo);
  return modelo;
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

// Revisión de #188 (Codacy): el plazo vencido de una publicación descarta la conexión que usó esa publicación, no la que esté en
// uso en ese momento, que puede ser una más nueva.
describe('crearPublicador: plazo vencido con otra conexión en uso', () => {
  beforeEach(() => {
    conectar.mockReset();
  });

  it('no aborta la conexión nueva', async () => {
    const senales: AbortSignal[] = [];
    const cierres: (() => void)[] = [];
    conectar.mockImplementation(async (_url: string, opciones: { signal: AbortSignal }) => {
      senales.push(opciones.signal);
      // El broker nunca confirma: cada publicación termina por su plazo.
      const modelo = conexionFalsa(() => true);
      modelo.on.mockImplementation((evento: string, oyente: () => void) => {
        if (evento === 'close') cierres.push(oyente);
        return modelo;
      });
      return modelo;
    });
    const publicador = crearPublicador({ url: URL_CON_CLAVE, tiempoMs: 200 });

    const primera = publicador.publicar(sobre).catch((e: unknown) => e);
    await new Promise((listo) => setTimeout(listo, 50));
    // La primera conexión se corta sin que su publicación reciba respuesta, y otra publicación abre una nueva.
    cierres[0]?.();
    const segunda = publicador.publicar(sobre).catch((e: unknown) => e);
    await new Promise((listo) => setTimeout(listo, 50));
    expect(senales).toHaveLength(2);

    // Vence el plazo de la primera, mientras la segunda sigue esperando.
    await primera;
    expect(senales[1]?.aborted).toBe(false);
    await segunda;
    await publicador.cerrar();
  });
});
