# Guía — Spec 133 Telemetría OpenTelemetry hacia Grafana Cloud

## Tareas

### T1 — Dependencias exactas y configuración OTLP · commit `133/T1`
- Qué cambió: `package.json` incorpora `@opentelemetry/*` con versiones exactas; `src/config.ts:cargarConfig` lee y valida `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_EXPORTER_OTLP_HEADERS` y `OTEL_SERVICE_NAME`; `src/logs.ts:secretosDeConfig` agrega la cabecera OTLP y sus tokens a la lista de secretos.
- Por qué así: RNF-01.1 exige versiones fijas, RNF-06 configuración por entorno sin fallar si falta el endpoint opcional, y RNF-19 evita exponer el token de Grafana Cloud en logs.
- Cómo se conecta: `cargarConfig` entrega la configuración validada a `arranque.ts`, y `construirApp` pasa `secretosDeConfig(config)` al logger Pino.
- Tests: `pruebas/unitarias/config.test.ts` (validación OTLP) y `pruebas/unitarias/telemetria.test.ts` (ocultamiento de token).
- Para mirar con atención: una URL OTLP con `usuario:contraseña` embebidos se rechaza en el arranque; las credenciales van en `OTEL_EXPORTER_OTLP_HEADERS`.

### T2 — Inicialización OTLP y apagado en `servidor.ts` · commit `133/T2`
- Qué cambió: se creó `src/telemetria.ts:inicializarTelemetria` (OTLP/HTTP para métricas y trazas + auto-instrumentación + log JSON Pino) y `obtenerMetricasModulo`; `src/servidor.ts` inicializa la telemetría antes de `arrancar` y ejecuta `shutdown()` al salir, preservando todos sus comentarios originales.
- Por qué así: RNF-16.1 a RNF-16.3 y RNF-14 exigen auto-instrumentación sin `console.log`, sin bloquear el arranque cuando falta el endpoint y vaciando lotes al detenerse.
- Cómo se conecta: `servidor.ts` invoca `inicializarTelemetria(process.env)` antes de `arrancar`.
- Tests: `pruebas/unitarias/telemetria.test.ts`.
- Para mirar con atención: en pruebas unitarias sin `OTEL_EXPORTER_OTLP_ENDPOINT`, el SDK no arranca y las métricas quedan en modo no-op.
