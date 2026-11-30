import { hostname } from 'node:os';
import { register } from 'node:module';
import { metrics, type Attributes } from '@opentelemetry/api';
import { FastifyOtelInstrumentation } from '@fastify/otel';
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http';
import { UndiciInstrumentation } from '@opentelemetry/instrumentation-undici';
import { PgInstrumentation } from '@opentelemetry/instrumentation-pg';
import { RedisInstrumentation } from '@opentelemetry/instrumentation-redis';
import { RuntimeNodeInstrumentation } from '@opentelemetry/instrumentation-runtime-node';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { PeriodicExportingMetricReader, createAllowListAttributesProcessor } from '@opentelemetry/sdk-metrics';
import { NodeSDK } from '@opentelemetry/sdk-node';
import { resourceFromAttributes } from '@opentelemetry/resources';
import type { ReadableSpan } from '@opentelemetry/sdk-trace';
import { urlHttp } from './config.js';

export const TIMEOUT_EXPORTACION_MS = 800;
export const CIERRE_MS = 1000;
const CLAVES = ['http.route', 'http.method', 'http.request.method', 'http.status_code', 'http.response.status_code',
  'db.system', 'db.system.name', 'db.operation', 'db.operation.name'];
const RECURSO = ['service.name', 'service.instance.id', 'telemetry.sdk.name', 'telemetry.sdk.language', 'telemetry.sdk.version'];
const filtrar = (atributos: Attributes, claves: string[]) => Object.fromEntries(Object.entries(atributos).filter(([k]) => claves.includes(k)));

export function limpiarSpan(span: ReadableSpan): ReadableSpan {
  const atributos = filtrar(span.attributes, CLAVES);
  return { ...span, name: String(atributos['http.route'] ?? atributos['db.operation.name'] ?? atributos['db.operation']
    ?? atributos['http.request.method'] ?? atributos['http.method'] ?? 'operacion'),
    attributes: atributos, events: [], links: [], status: { code: span.status.code },
    resource: resourceFromAttributes(filtrar(span.resource.attributes, RECURSO)), spanContext: () => span.spanContext() };
}
class ExportadorSeguro extends OTLPTraceExporter {
  override export(spans: Parameters<OTLPTraceExporter['export']>[0], callback: Parameters<OTLPTraceExporter['export']>[1]) {
    super.export(spans.map(limpiarSpan), callback);
  }
}
export async function cerrarConLimite(cerrar: () => Promise<void>): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const terminado = await Promise.race([Promise.resolve().then(cerrar).then(() => true),
      new Promise<false>((resolve) => { timer = setTimeout(() => resolve(false), CIERRE_MS); })]);
    registrar(terminado ? 'Telemetria OTLP detenida' : 'Plazo de cierre de telemetria agotado', terminado ? 30 : 40);
  } catch { registrar('Error al cerrar telemetria', 50); }
  finally { clearTimeout(timer); }
}
function registrar(msg: string, level = 30): void {
  process.stdout.write(JSON.stringify({ level, time: Date.now(), pid: process.pid, hostname: hostname(), msg }) + '\n');
}
let cierre: (() => Promise<void>) | undefined;
export function crearInstrumentaciones() {
  return [new HttpInstrumentation(), new UndiciInstrumentation(), new PgInstrumentation({ enhancedDatabaseReporting: false }),
    new RuntimeNodeInstrumentation(), new RedisInstrumentation({ dbStatementSerializer: (comando) => comando }),
    new FastifyOtelInstrumentation({ registerOnInitialization: true })];
}
export function inicializarTelemetria(env: NodeJS.ProcessEnv = process.env): (() => Promise<void>) | undefined {
  if (cierre) return cierre;
  const endpoint = env.OTEL_EXPORTER_OTLP_ENDPOINT?.trim();
  if (!endpoint) return undefined;
  if (urlHttp.convertir(endpoint) === undefined) throw new Error('OTEL_EXPORTER_OTLP_ENDPOINT: URL HTTP(S) sin credenciales requerida');
  register('@opentelemetry/instrumentation/hook.mjs', import.meta.url);
  const sdk = new NodeSDK({
    serviceName: env.OTEL_SERVICE_NAME?.trim() || 'm2-clientes',
    autoDetectResources: false,
    traceExporter: new ExportadorSeguro({ timeoutMillis: TIMEOUT_EXPORTACION_MS }),
    metricReaders: [new PeriodicExportingMetricReader({ exporter: new OTLPMetricExporter({ timeoutMillis: TIMEOUT_EXPORTACION_MS }),
      exportTimeoutMillis: TIMEOUT_EXPORTACION_MS })],
    views: [{ instrumentName: '*', attributesProcessors: [createAllowListAttributesProcessor([...CLAVES, 'resultado',
      'v8js.heap.space.name', 'v8js.heap.space.type', 'nodejs.gc.type'])] }],
    instrumentations: crearInstrumentaciones(),
  });
  // Solo TraceContext: no propagar baggage de solicitudes a otros servicios.
  const propagadores = process.env.OTEL_PROPAGATORS;
  try {
    process.env.OTEL_PROPAGATORS = 'tracecontext';
    sdk.start();
  } finally {
    if (propagadores === undefined) delete process.env.OTEL_PROPAGATORS;
    else process.env.OTEL_PROPAGATORS = propagadores;
  }
  registrar('Telemetria OTLP activa');
  let detencion: Promise<void> | undefined;
  cierre = () => (detencion ??= cerrarConLimite(() => sdk.shutdown()));
  return cierre;
}
export function obtenerMetricasModulo() {
  const meter = metrics.getMeter('modulo-clientes');
  return {
    bloqueosCreados: meter.createCounter('m2_bloqueos_creados_total'),
    consultasEstadoCuenta: meter.createCounter('m2_estado_cuenta_consultas_total'),
    calificacionesRegistradas: meter.createCounter('m2_calificaciones_registradas_total'),
  };
}
if (process.execArgv.some((arg) => arg.includes('telemetria'))) {
  try { inicializarTelemetria(); }
  catch {
    registrar('Error al iniciar telemetria; revisar OTEL_EXPORTER_OTLP_ENDPOINT', 50);
    process.exit(1);
  }
}
