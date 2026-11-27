import { hostname } from 'node:os';
import { metrics } from '@opentelemetry/api';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import { NodeSDK } from '@opentelemetry/sdk-node';

const NIVEL_INFO = 30;
const METER_MODULO = 'modulo-clientes';

// Inicializa OpenTelemetry (OTLP/HTTP + auto-instrumentación) solo si hay endpoint configurado (spec 133, RNF-16.1, RNF-16.2).
// Devuelve una función de cierre para vaciar lotes pendientes al detener el proceso, o undefined si queda inactivo.
export function inicializarTelemetria(env: NodeJS.ProcessEnv = process.env): (() => Promise<void>) | undefined {
  const endpoint = env.OTEL_EXPORTER_OTLP_ENDPOINT?.trim();
  if (!endpoint) return undefined;

  const serviceName = env.OTEL_SERVICE_NAME?.trim() || 'm2-clientes';
  const sdk = new NodeSDK({
    serviceName,
    traceExporter: new OTLPTraceExporter(),
    metricReaders: [new PeriodicExportingMetricReader({ exporter: new OTLPMetricExporter() })],
    instrumentations: [getNodeAutoInstrumentations()],
  });
  sdk.start();

  // Formato JSON compatible con Pino sin exponer endpoint ni encabezados (RNF-14, RNF-19).
  const linea = { level: NIVEL_INFO, time: Date.now(), pid: process.pid, hostname: hostname(), msg: 'Telemetría OTLP activa' };
  process.stdout.write(`${JSON.stringify(linea)}\n`);

  return () => sdk.shutdown();
}

// Tres métricas propias del dominio de M2 (RNF-16.4). Sin SDK activo usan el meter no-op de @opentelemetry/api.
export function obtenerMetricasModulo() {
  const meter = metrics.getMeter(METER_MODULO);
  return {
    bloqueosCreados: meter.createCounter('m2_bloqueos_creados_total'),
    consultasEstadoCuenta: meter.createCounter('m2_estado_cuenta_consultas_total'),
    calificacionesRegistradas: meter.createCounter('m2_calificaciones_registradas_total'),
  };
}
