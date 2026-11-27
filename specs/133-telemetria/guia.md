# Guía — Spec 133 Telemetría OpenTelemetry hacia Grafana Cloud

## Tareas

### T1 — Dependencias exactas y configuración OTLP · commit `133/T1`
- Qué cambió: `package.json` incorpora `@opentelemetry/*` con versiones exactas; `src/config.ts:cargarConfig` lee y valida `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_EXPORTER_OTLP_HEADERS` y `OTEL_SERVICE_NAME`; `src/logs.ts:secretosDeConfig` agrega la cabecera OTLP y sus tokens a la lista de secretos.
- Por qué así: RNF-01.1 exige versiones fijas, RNF-06 configuración por entorno sin fallar si falta el endpoint opcional, y RNF-19 evita exponer el token de Grafana Cloud en logs.
- Cómo se conecta: `cargarConfig` entrega la configuración validada a `arranque.ts`, y `construirApp` pasa `secretosDeConfig(config)` al logger Pino.
- Tests: `pruebas/unitarias/config.test.ts` (validación OTLP) y `pruebas/unitarias/telemetria.test.ts` (ocultamiento de token).
- Para mirar con atención: una URL OTLP con `usuario:contraseña` embebidos se rechaza en el arranque; las credenciales van en `OTEL_EXPORTER_OTLP_HEADERS`.
