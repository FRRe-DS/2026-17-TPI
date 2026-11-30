import { execFile, execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { promisify } from 'node:util';
import { GenericContainer, type StartedTestContainer } from 'testcontainers';
import { afterAll, beforeAll, expect, inject, it, vi } from 'vitest';
import { entorno, puertoLibre } from '../ayudas/arranque.js';
import { armarToken } from '../ayudas/tokens.js';

let redis: StartedTestContainer;
beforeAll(async () => {
  execFileSync(process.execPath, ['node_modules/typescript/bin/tsc', '-p', 'tsconfig.build.json']);
  redis = await new GenericContainer('redis:8.6.8-alpine').withExposedPorts(6379).start();
}, 120000);
afterAll(async () => { await redis?.stop(); });

it('el preload registra un endpoint inválido sin exponer su valor', () => {
  expect(() => execFileSync(process.execPath, ['--import', './dist/telemetria.js', 'dist/servidor.js'], {
    env: { ...process.env, OTEL_EXPORTER_OTLP_ENDPOINT: 'ftp://secreto-prueba' }, encoding: 'utf8',
  })).toThrow();
  try {
    execFileSync(process.execPath, ['--import', './dist/telemetria.js', 'dist/servidor.js'], {
      env: { ...process.env, OTEL_EXPORTER_OTLP_ENDPOINT: 'ftp://secreto-prueba' }, encoding: 'utf8',
    });
  } catch (error) {
    const fallo = error as { status: number; stdout: string; stderr: string };
    expect(fallo.status).toBe(1);
    expect(JSON.parse(fallo.stdout).level).toBe(50);
    expect(fallo.stdout).toContain('OTEL_EXPORTER_OTLP_ENDPOINT');
    expect(fallo.stdout + fallo.stderr).not.toContain('secreto-prueba');
    expect(fallo.stderr).toBe('');
  }
});

it('propaga TraceContext sin reenviar baggage', () => {
  const programa = `
import { propagation, ROOT_CONTEXT } from '@opentelemetry/api';
const entrada = { traceparent: '00-0123456789abcdef0123456789abcdef-0123456789abcdef-01', baggage: 'privado=secreto' };
const salida = {};
propagation.inject(propagation.extract(ROOT_CONTEXT, entrada), salida);
process.stdout.write(JSON.stringify(salida));
process.exit(0);
`;
  const salida = execFileSync(process.execPath, ['--import', './dist/telemetria.js', '--input-type=module', '-e', programa], {
    env: { ...process.env, OTEL_EXPORTER_OTLP_ENDPOINT: 'http://127.0.0.1:4318', OTEL_PROPAGATORS: 'tracecontext,baggage' },
    encoding: 'utf8', timeout: 10000,
  });
  const propagado = JSON.parse(salida.trim().split('\n').at(-1) ?? '{}');
  expect(propagado.traceparent).toBe('00-0123456789abcdef0123456789abcdef-0123456789abcdef-01');
  expect(propagado.baggage).toBeUndefined();
});

it('ESM real produce HTTP/Fastify, pg, Redis y heap; filtra datos antes de exportar', () => {
  const programa = `
import { register } from 'node:module';
register('@opentelemetry/instrumentation/hook.mjs', import.meta.url);
const { crearInstrumentaciones, limpiarSpan } = await import('./dist/telemetria.js');
const { NodeSDK } = await import('@opentelemetry/sdk-node');
const { InMemorySpanExporter, SimpleSpanProcessor } = await import('@opentelemetry/sdk-trace');
const { InMemoryMetricExporter, PeriodicExportingMetricReader, AggregationTemporality } = await import('@opentelemetry/sdk-metrics');
const trazas = new InMemorySpanExporter();
const metricas = new InMemoryMetricExporter(AggregationTemporality.CUMULATIVE);
const lector = new PeriodicExportingMetricReader({ exporter: metricas });
const exportador = { export: (spans, cb) => trazas.export(spans.map(limpiarSpan), cb), shutdown: async () => {} };
const sdk = new NodeSDK({ autoDetectResources: false, spanProcessors: [new SimpleSpanProcessor({ exporter: exportador })],
  metricReaders: [lector], instrumentations: crearInstrumentaciones() });
sdk.start();
const { default: Fastify } = await import('fastify');
const { Client } = await import('pg');
const { createClient } = await import('redis');
const bd = new Client({ connectionString: process.env.PRUEBA_BD });
await bd.connect();
const redis = createClient({ url: process.env.PRUEBA_REDIS });
await redis.connect();
const app = Fastify();
app.get('/clientes/:id', async () => {
  await bd.query('SELECT $1::text', ['secreto-sql']);
  await redis.set('m2:estado-cuenta:c:secreto-cliente:0', 'secreto-valor');
  await redis.get('m2:estado-cuenta:c:secreto-cliente:0');
  return { ok: true };
});
await app.listen({ port: 0, host: '127.0.0.1' });
const puerto = app.server.address().port;
await fetch('http://127.0.0.1:' + puerto + '/clientes/secreto-cliente?token=secreto-query', { headers: { Authorization: 'Bearer secreto-token' } });
await app.close();
await bd.end();
await redis.quit();
await lector.forceFlush();
const spans = trazas.getFinishedSpans();
const nombres = metricas.getMetrics().flatMap(r => r.scopeMetrics.flatMap(s => s.metrics.map(m => m.descriptor.name)));
console.log(JSON.stringify({ scopes: [...new Set(spans.map(s => s.instrumentationScope.name))],
  spans: spans.map(s => ({ name: s.name, attributes: s.attributes, events: s.events, status: s.status })), nombres }));
await sdk.shutdown();
`;
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('OTEL_')));
  const salida = execFileSync(process.execPath, ['--input-type=module', '-e', programa], {
    env: { ...env, PRUEBA_BD: inject('urlBd'), PRUEBA_REDIS: `redis://${redis.getHost()}:${redis.getMappedPort(6379)}` },
    encoding: 'utf8', timeout: 20000,
  });
  const datos = JSON.parse(salida.trim()) as { scopes: string[]; spans: { attributes: Record<string, unknown> }[]; nombres: string[] };
  expect(datos.scopes).toEqual(expect.arrayContaining(['@fastify/otel', '@opentelemetry/instrumentation-pg', '@opentelemetry/instrumentation-redis', '@opentelemetry/instrumentation-undici']));
  expect(datos.spans.some(s => s.attributes['http.route'] === '/clientes/:id')).toBe(true);
  expect(datos.nombres.some(n => n.includes('memory') || n.includes('heap'))).toBe(true);
  expect(salida).not.toContain('secreto-');
}, 30000);

it.each(['proceso', 'imagen'] as const)('exporta OTLP/HTTP real desde %s', async (modo) => {
  const mensajes: { ruta: string; cuerpo: string }[] = [];
  const receptor = createServer((req, res) => {
    if (req.url?.startsWith('/trips?')) {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ items: [], total: 0 }));
      return;
    }
    const partes: Buffer[] = [];
    req.on('data', (parte: Buffer) => partes.push(parte));
    req.on('end', () => {
      mensajes.push({ ruta: req.url ?? '', cuerpo: Buffer.concat(partes).toString('utf8') });
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end('{}');
    });
  });
  await new Promise<void>(resolve => receptor.listen(0, '0.0.0.0', resolve));
  const puertoReceptor = (receptor.address() as AddressInfo).port;
  const puertoApi = await puertoLibre();
  const host = modo === 'imagen' ? 'host.docker.internal' : '127.0.0.1';
  const bd = new URL(inject('urlBd'));
  if (modo === 'imagen') bd.hostname = host;
  const config = {
    ...entorno(bd.toString(), puertoApi),
    M2_URL_REDIS: `redis://${host}:${redis.getMappedPort(6379)}`,
    M2_URL_M6: `http://${host}:${puertoReceptor}`,
    OTEL_EXPORTER_OTLP_ENDPOINT: `http://${host}:${puertoReceptor}`,
    OTEL_SERVICE_NAME: `prueba-${modo}`,
    OTEL_BSP_SCHEDULE_DELAY: '500',
  };
  let contenedor: StartedTestContainer | undefined;
  let proceso: ReturnType<typeof spawn> | undefined;
  let salida = '';
  try {
    if (modo === 'imagen') {
      await promisify(execFile)('docker', ['build', '-t', 'm2-telemetria-prueba:local', '.'], { timeout: 300000 });
      contenedor = await new GenericContainer('m2-telemetria-prueba:local')
        .withEnvironment(config as Record<string, string>)
        .withExtraHosts([{ host: 'host.docker.internal', ipAddress: 'host-gateway' }])
        .withExposedPorts(puertoApi)
        .start();
    } else {
      const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('OTEL_')));
      proceso = spawn(process.execPath, ['--import', './dist/telemetria.js', 'dist/servidor.js'], { env: { ...env, ...config } });
      proceso.stdout?.on('data', (chunk: Buffer) => { salida += chunk.toString(); });
      proceso.stderr?.on('data', (chunk: Buffer) => { salida += chunk.toString(); });
    }
    const puerto = contenedor ? contenedor.getMappedPort(puertoApi) : puertoApi;
    const limite = Date.now() + 75000;
    let sana = false;
    while (Date.now() < limite && !sana) {
      try { sana = (await fetch(`http://127.0.0.1:${puerto}/health`)).ok; } catch { /* Arrancando. */ }
      if (!sana) await new Promise(resolve => setTimeout(resolve, 200));
    }
    expect(sana, salida).toBe(true);
    await fetch(`http://127.0.0.1:${puerto}/health?secreto-query=valor`, { headers: { authorization: 'Bearer secreto-token' } });
    const cliente = randomUUID();
    const autorizacion = `Bearer ${armarToken({ claims: { sub: cliente } })}`;
    const alta = await fetch(`http://127.0.0.1:${puerto}/api/v1/clientes`, {
      method: 'POST', headers: { authorization: autorizacion, 'idempotency-key': randomUUID(), 'content-type': 'application/json' },
      body: JSON.stringify({ nombre: 'SecretoNombre', apellido: 'Prueba', telefono: '+5493624987654', fechaNacimiento: '1990-05-17' }),
    });
    expect(alta.status).toBe(201);
    const estado = `http://127.0.0.1:${puerto}/api/v1/clientes/${cliente}/estado-cuenta`;
    expect((await fetch(estado, { headers: { authorization: autorizacion } })).status).toBe(200);
    expect((await fetch(estado, { headers: { authorization: autorizacion } })).status).toBe(200);
    const historial = await fetch(`http://127.0.0.1:${puerto}/api/v1/clientes/${cliente}/viajes`, {
      headers: { authorization: autorizacion },
    });
    expect(historial.status).toBe(200);
    while (Date.now() < limite && (!mensajes.some(m => m.ruta === '/v1/traces' && m.cuerpo.includes('/health')) || !mensajes.some(m => m.ruta === '/v1/metrics'))) {
      await new Promise(resolve => setTimeout(resolve, 200));
    }
    expect(mensajes.map(m => m.ruta)).toEqual(expect.arrayContaining(['/v1/traces', '/v1/metrics']));
    for (const mensaje of mensajes) {
      expect(() => JSON.parse(mensaje.cuerpo)).not.toThrow();
      expect(mensaje.cuerpo).not.toContain('secreto-');
    }
    const trazas = mensajes.filter(m => m.ruta === '/v1/traces').map(m => m.cuerpo).join(' ');
    expect(trazas).toContain('/health');
    expect(trazas).toContain('@opentelemetry/instrumentation-redis');
    expect(trazas).toContain('@opentelemetry/instrumentation-pg');
    expect(trazas).toContain('@opentelemetry/instrumentation-undici');
    expect(trazas).toContain('/api/v1/clientes/:clienteId/estado-cuenta');
    const metricas = mensajes.filter(m => m.ruta === '/v1/metrics').map(m => m.cuerpo).join(' ');
    expect(metricas).toContain('v8js.memory.heap');
    expect(trazas).not.toContain(cliente);
    expect(trazas).not.toContain('SecretoNombre');
    expect(trazas).not.toContain(autorizacion);
    expect(trazas).not.toContain('db.statement');
    expect(trazas).not.toContain('INSERT INTO');
  } finally {
    if (contenedor) await contenedor.stop();
    if (proceso && proceso.exitCode === null) {
      proceso.kill();
      await new Promise<void>(resolve => { proceso!.once('exit', () => resolve()); setTimeout(resolve, 3000); });
    }
    await new Promise<void>(resolve => receptor.close(() => resolve()));
  }
}, 360000);

it('la imagen se detiene en menos de 10 s con destino OTLP caído', async () => {
  await promisify(execFile)('docker', ['build', '-t', 'm2-telemetria-prueba:local', '.'], { timeout: 300000 });
  let aviso!: () => void;
  const recibida = new Promise<void>(resolve => { aviso = resolve; });
  const m6 = createServer(() => { aviso(); });
  await new Promise<void>(resolve => m6.listen(0, '0.0.0.0', resolve));
  const puertoM6 = (m6.address() as AddressInfo).port;
  const puertoApi = await puertoLibre();
  const bd = new URL(inject('urlBd'));
  bd.hostname = 'host.docker.internal';
  const contenedor = await new GenericContainer('m2-telemetria-prueba:local')
    .withEnvironment({ ...entorno(bd.toString(), puertoApi), OTEL_EXPORTER_OTLP_ENDPOINT: 'http://host.docker.internal:1',
      M2_URL_M6: `http://host.docker.internal:${puertoM6}`, M2_TIEMPO_MODULOS_MS: '20000', M2_REINTENTOS_MODULOS: '0' } as Record<string, string>)
    .withExtraHosts([{ host: 'host.docker.internal', ipAddress: 'host-gateway' }])
    .withExposedPorts(puertoApi)
    .start();
  let detenido = false;
  try {
    const puerto = contenedor.getMappedPort(puertoApi);
    await vi.waitFor(async () => expect((await fetch(`http://127.0.0.1:${puerto}/health`)).ok).toBe(true), { timeout: 30000 });
    const cliente = randomUUID();
    const autorizacion = `Bearer ${armarToken({ claims: { sub: cliente } })}`;
    const alta = await fetch(`http://127.0.0.1:${puerto}/api/v1/clientes`, {
      method: 'POST', headers: { authorization: autorizacion, 'idempotency-key': randomUUID(), 'content-type': 'application/json' },
      body: JSON.stringify({ nombre: 'Prueba', apellido: 'Prueba', telefono: '+5493624987654', fechaNacimiento: '1990-05-17' }),
    });
    expect(alta.status).toBe(201);
    const consulta = fetch(`http://127.0.0.1:${puerto}/api/v1/clientes/${cliente}/viajes`, {
      headers: { authorization: autorizacion },
    }).catch(() => undefined);
    await Promise.race([recibida, new Promise<never>((_, reject) => setTimeout(() => reject(new Error('M6 no recibió la solicitud')), 10000))]);
    const inicio = performance.now();
    await promisify(execFile)('docker', ['stop', '--time', '10', contenedor.getId()]);
    const duracion = performance.now() - inicio;
    detenido = true;
    const { stdout } = await promisify(execFile)('docker', ['inspect', '--format', '{{.State.ExitCode}}', contenedor.getId()]);
    expect(stdout.trim()).toBe('0');
    expect(duracion).toBeGreaterThanOrEqual(7500);
    expect(duracion).toBeLessThan(10000);
    await consulta;
  } finally {
    if (!detenido) await contenedor.stop();
    m6.closeAllConnections();
    await new Promise<void>(resolve => m6.close(() => resolve()));
  }
}, 360000);

it('el SDK con destino caído se cierra dentro del presupuesto restante al drenaje HTTP', () => {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('OTEL_')));
  const salida = execFileSync(process.execPath, ['--input-type=module', '-e', `
const { inicializarTelemetria, obtenerMetricasModulo } = await import('./dist/telemetria.js');
const cerrar = inicializarTelemetria();
obtenerMetricasModulo().bloqueosCreados.add(1, { resultado: 'creado' });
const inicio = performance.now();
await new Promise(resolve => setTimeout(resolve, 8000));
await cerrar();
console.log('DURACION=' + (performance.now() - inicio));
process.exit(0);
`], { env: { ...env, OTEL_EXPORTER_OTLP_ENDPOINT: 'http://127.0.0.1:1', OTEL_METRIC_EXPORT_INTERVAL: '60000' },
    encoding: 'utf8', timeout: 15000 });
  const duracion = Number(salida.match(/DURACION=(\d+(?:\.\d+)?)/)?.[1]);
  expect(duracion).toBeGreaterThanOrEqual(8000);
  expect(duracion).toBeLessThan(10000);
}, 20000);
