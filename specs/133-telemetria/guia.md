# Guía — Spec 133 Telemetría OpenTelemetry hacia Grafana Cloud

## Visión general
- Se incorporó instrumentación OpenTelemetry (métricas técnicas, trazas distribuidas y tres contadores propios de M2 Clientes) con envío directo por OTLP/HTTP hacia Grafana Cloud.
- Recorrido: `servidor.ts` inicia `inicializarTelemetria(process.env)` antes de `arrancar(...)`; los servicios (`clientes/servicio.ts` y `calificaciones/servicio.ts`) incrementan los contadores de dominio; al recibir parada, `servidor.ts` ejecuta `sdk.shutdown()` antes de salir.
- Mapa: `src/config.ts` (validación OTLP) → `src/logs.ts` (ocultamiento de credenciales) → `src/telemetria.ts` (SDK + métricas) → `src/servidor.ts` (ciclo de vida) → `docker-compose.yml` (variables opcionales).
- Decisión clave: envío OTLP/HTTP directo en lugar de levantar Prometheus y Grafana locales en el repo (`plan.md`).
- Cómo probarlo: definir `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_EXPORTER_OTLP_HEADERS` y `OTEL_SERVICE_NAME=m2-clientes`, levantar con `docker compose up -d --build --wait` y verificar métricas/trazas en *Grafana Cloud → Explore*.

## Tareas

### Corrección del orden de arranque
- `servidor.ts` carga `arranque.ts` después de iniciar OpenTelemetry: así los contadores de los servicios se crean con el proveedor activo.
- `pruebas/unitarias/orden-telemetria.test.ts` comprueba ese orden. Sin endpoint la telemetría sigue desactivada.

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

### T3 — Tres métricas de dominio de M2 · commit `133/T3`
- Qué cambió: `src/clientes/servicio.ts` registra `m2_estado_cuenta_consultas_total` en `obtenerEstadoCuenta` y `m2_bloqueos_creados_total` en `crearBloqueo`; `src/calificaciones/servicio.ts` registra `m2_calificaciones_registradas_total` en `calificarConductor`.
- Por qué así: RNF-16.4 reemplaza métricas ajenas al módulo por contadores propios de M2 Clientes con resultado explícito (`creado`/`rechazado`, `exitosa`/`rechazada`, `creada`/`rechazada`).
- Cómo se conecta: usan `obtenerMetricasModulo()` de `src/telemetria.ts` vía `@opentelemetry/api`.
- Tests: `pruebas/unitarias/clientes.test.ts`, `pruebas/unitarias/calificaciones.test.ts` y `pruebas/unitarias/telemetria.test.ts`.
- Para mirar con atención: si la operación falla antes o durante la transacción, el bloque `catch` registra el rechazo y relanza el error original sin alterarlo.

### T4 — Docker Compose y validación · commit `133/T4`
- Qué cambió: `docker-compose.yml` reenvía `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_EXPORTER_OTLP_HEADERS` y `OTEL_SERVICE_NAME` al servicio `m2` sin secretos ni contenedores locales de monitoreo; se completó esta guía.
- Por qué así: RNF-06 y RNF-20 permiten activar Grafana Cloud por entorno sin afectar el arranque por defecto ni el healthcheck del panel.
- Cómo se conecta: `docker compose` interpola variables del entorno o `.env` hacia el contenedor `m2`.
- Tests: `npm run lint`, `npm run build`, `vitest run --project unitarias` y `node scripts/spec-check.mjs`.
- Para mirar con atención: nunca commitear `.env` con el token de Grafana Cloud.
