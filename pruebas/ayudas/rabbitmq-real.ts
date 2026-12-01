import net, { type AddressInfo, type Socket } from 'node:net';
import { connect, type ConsumeMessage } from 'amqplib';
import { GenericContainer, type StartedTestContainer, Wait } from 'testcontainers';

// La imagen de RabbitMQ de las pruebas de integración: la misma, con su versión exacta, que usa docker compose (spec 176,
// RNF-04.176.1). consistencia.test.ts comprueba que coinciden.
export const IMAGEN_RABBITMQ = 'rabbitmq:4.4.1-management-alpine';

// Las credenciales del broker de las pruebas. La contraseña es un centinela: las pruebas buscan que no aparezca en errores ni
// logs (RNF-19.176.1).
export const USUARIO_RABBITMQ = 'm2';
export const CONTRASENA_RABBITMQ = 'contrasena-centinela-rabbitmq';

export type RabbitmqDePrueba = { contenedor: StartedTestContainer; url: string };

// Un RabbitMQ de verdad, publicado en `puerto` de la máquina. Con un puerto fijo, se lo puede detener y levantar otro en el
// mismo lugar: M2 no cambia su configuración y vuelve a conectar solo.
export async function levantarRabbitmq(puerto: number): Promise<RabbitmqDePrueba> {
  const contenedor = await new GenericContainer(IMAGEN_RABBITMQ)
    .withEnvironment({ RABBITMQ_DEFAULT_USER: USUARIO_RABBITMQ, RABBITMQ_DEFAULT_PASS: CONTRASENA_RABBITMQ })
    .withExposedPorts({ container: 5672, host: puerto })
    .withWaitStrategy(Wait.forLogMessage('Server startup complete'))
    .withStartupTimeout(120_000)
    .start();
  return { contenedor, url: urlRabbitmq(puerto) };
}

export const urlRabbitmq = (puerto: number) => `amqp://${USUARIO_RABBITMQ}:${CONTRASENA_RABBITMQ}@127.0.0.1:${puerto}`;

// Un comando de rabbitmqctl dentro del contenedor, con su salida en filas de columnas separadas por tabuladores, sin encabezado.
export async function rabbitmqctl(contenedor: StartedTestContainer, ...argumentos: string[]): Promise<string[][]> {
  const { output, exitCode } = await contenedor.exec(['rabbitmqctl', '-q', '--no-table-headers', ...argumentos]);
  if (exitCode !== 0) throw new Error(`rabbitmqctl ${argumentos[0] ?? ''} terminó con ${exitCode}`);
  return output
    .trim()
    .split('\n')
    .filter((linea) => linea.trim() !== '')
    .map((linea) => linea.split('\t'));
}

export type Recibido = { routingKey: string; mensaje: ConsumeMessage; cuerpo: Record<string, unknown> };

// Lo que haría un consumidor (catálogo de eventos): una cola exclusiva enlazada a `m2.events` con `#`, que junta los mensajes.
// Declara el exchange con los mismos parámetros que M2, como cualquier consumidor que se suscribe antes de que M2 publique.
export async function escuchar(url: string) {
  const conexion = await connect(url);
  conexion.on('error', () => {});
  const canal = await conexion.createChannel();
  canal.on('error', () => {});
  await canal.assertExchange('m2.events', 'topic', { durable: true });
  const { queue } = await canal.assertQueue('', { exclusive: true });
  await canal.bindQueue(queue, 'm2.events', '#');
  const recibidos: Recibido[] = [];
  await canal.consume(
    queue,
    (mensaje) => {
      if (mensaje === null) return;
      recibidos.push({ routingKey: mensaje.fields.routingKey, mensaje, cuerpo: JSON.parse(mensaje.content.toString('utf8')) });
    },
    { noAck: true },
  );
  return {
    recibidos,
    // Espera hasta tener `cantidad` mensajes, o falla a los `ms`.
    async esperar(cantidad: number, ms = 10_000): Promise<Recibido[]> {
      const limite = Date.now() + ms;
      while (recibidos.length < cantidad) {
        if (Date.now() > limite) throw new Error(`Llegaron ${recibidos.length} de ${cantidad} mensajes en ${ms} ms`);
        await new Promise((listo) => setTimeout(listo, 50));
      }
      return recibidos;
    },
    cerrar: async () => {
      await conexion.close().catch(() => {});
    },
  };
}

// Un servidor que acepta la conexión TCP y nunca contesta, como un broker colgado. Hay que cerrarlo con `cerrar()`.
export async function brokerMudo(): Promise<{ url: string; cerrar: () => Promise<void> }> {
  const sockets = new Set<Socket>();
  const servidor = net.createServer((socket) => {
    sockets.add(socket);
    socket.on('error', () => {});
  });
  await new Promise<void>((listo) => servidor.listen(0, '127.0.0.1', listo));
  const { port } = servidor.address() as AddressInfo;
  return {
    url: urlRabbitmq(port),
    cerrar: async () => {
      for (const socket of sockets) socket.destroy();
      await new Promise((listo) => servidor.close(listo));
    },
  };
}
