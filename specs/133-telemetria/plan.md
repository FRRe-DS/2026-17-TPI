# Plan — Spec 133 Telemetría OpenTelemetry hacia Grafana Cloud

## Contrato
Sin cambios en `contrato/openapi.yml`. Se instrumentan `crearBloqueo`, `obtenerEstadoCuenta` y `calificarConductor` sin cambiar firmas, códigos ni esquemas.

## Datos
Sin cambios en PostgreSQL ni Redis. Los contadores no reemplazan las restricciones ni la idempotencia de la base y no son persistentes: se reinician al reiniciar el proceso.

## Lógica
Los apartados de configuración cubren RNF-06.133.2; los contadores cubren RNF-14.133.6, RNF-14.133.7, RNF-14.133.8 y RNF-14.133.10.
1. **Configuración y privacidad (RNF-06.133.1, RNF-19.133.1):** `config.ts` valida el endpoint opcional y los encabezados y nombre de servicio salen del entorno. `logs.ts` oculta los secretos OTLP. Las dependencias se fijan según RNF-01.1 de la 003.
2. **Arranque ESM y cierre (RNF-14.133.1, RNF-14.133.2, RNF-14.133.5):** cargar el SDK mediante `node --import ./dist/telemetria.js dist/servidor.js`, con el hook ESM de OpenTelemetry registrado antes de importar las librerías instrumentadas; actualizar el CMD de `Dockerfile`. El preload comparte con cargarConfig la validación del endpoint antes de construir el SDK, sin exponer su valor. El preload debe iniciar el SDK solo con endpoint configurado y compartir su cierre con `servidor.ts`, sin cambiar el manejo de señales ni comentarios. El callback salir de servidor.ts espera el cierre del SDK antes de process.exit: cada exportador tiene timeout 800 ms y el cierre compite con un timer de 1000 ms, que se cancela al finalizar. Al vencer se descartan pendientes: 8000 ms de drenaje HTTP + 1000 ms de cierre = 9000 ms, bajo el límite de 10 s (RNF-14.133.9). Probar en Node 24 y con la imagen real: `--import` por sí solo no demuestra que el hook ESM esté activo.
3. **Instrumentaciones (RNF-14.133.3):** lista cerrada, sin paquete automático completo: `@opentelemetry/api@1.10.0`, `@opentelemetry/sdk-node@0.301.2`, `@opentelemetry/sdk-metrics@3.1.1`, `@opentelemetry/sdk-trace@3.1.1`, `@opentelemetry/resources@3.1.1`, `@opentelemetry/exporter-metrics-otlp-http@0.301.2`, `@opentelemetry/exporter-trace-otlp-http@0.301.2`, `@opentelemetry/instrumentation@0.301.2`, `@opentelemetry/instrumentation-http@0.301.2`, `@opentelemetry/instrumentation-undici@0.35.1`, `@opentelemetry/instrumentation-pg@0.78.0`, `@opentelemetry/instrumentation-runtime-node@0.38.0`, `@opentelemetry/instrumentation-redis@0.73.0`, `@fastify/otel@1.0.2`. Fastify usa registro automático de @fastify/otel antes de definir rutas; el hook ESM se registra con node:module.register antes de importar el servicio. Redis es obligatorio: dbStatementSerializer devuelve solo el comando, sin claves/argumentos; el filtro descarta db.statement antes de exportar; T4 lo prueba con redis@6.3.1, y un fallo requiere sdd-change. No usar instrumentation-fastify deprecada.
4. **Atributos de trazas (RNF-19.133.1):** usar lista permitida o sanitización antes de exportar para conservar exactamente las claves por señal de RNF-19.133.1, incluyendo resultado y sus valores. No exportar server.address ni SQL, tampoco con marcadores. Excluir encabezados, query strings, rutas con valores identificatorios, cuerpos, valores SQL y argumentos Redis; cubrir también excepciones, eventos, atributos de recurso y propagación para que no filtren datos sensibles. No asumir que los valores por defecto del SDK los eliminan.
5. **Contadores (RNF-14.133.4):** incrementar éxitos de creación solo cuando se confirma una creación nueva, no al recuperar respuesta idempotente; comprobar claves concurrentes iguales. Contar el 422 de Idempotency-Key reutilizada con otro cuerpo y los demás rechazos 4xx de negocio lanzados por el servicio; 5xx y rechazos HTTP anteriores al servicio no incrementan rechazo. La consulta de estado exitosa cuenta cada lectura servida, incluso desde caché. Las decisiones de transacción, respuestas y errores no cambian.
6. **Compose y documentación (RNF-06.133.1, RNF-20.133.1):** pasar las tres variables OTLP solo a M2, sin credenciales en el repositorio; conservar los healthchecks existentes y documentar credenciales, comandos y verificación.

## Integraciones
- Grafana Cloud: OTLP/HTTP asíncrono y opcional; una caída no modifica las respuestas de M2. Sin endpoint no hay exportación ni dependencia de red externa.
- M6 y Keycloak mantienen sus clientes, límites de tiempo y reintentos actuales; la telemetría no altera sus contratos.

## Decisiones
- Envío directo a Grafana Cloud y alternativas descartadas: [ADR 133](../../docs/adr/133-telemetria.md).
- Instrumentación por lista explícita y filtrado antes de exportar: evita recoger atributos o librerías fuera del alcance y facilita verificar privacidad.
- Rechazos 4xx de dominio separados de errores 5xx; reintentos idempotentes no representan nuevas creaciones.

## Pruebas
- `pruebas/unitarias/telemetria.test.ts` y `orden-telemetria.test.ts`, proyecto unitarias: configuración antes del SDK, secretos, filtrado, inicio y cierre acotado.
- `pruebas/integracion/telemetria.test.ts`, proyecto integracion: PostgreSQL real en Testcontainers; contadores ante creación, repetición/concurrencia idempotente, 422 de clave reutilizada, 4xx y 5xx. Sin modificar restricciones ni transacciones.
- `pruebas/integracion/telemetria-exportacion.test.ts`, proyecto integracion incluido en npm test: compila dist antes de iniciar el proceso real con --import y construye la imagen OCI; un receptor OTLP/HTTP falso recibe sus exportaciones JSON. Verifica HTTP/Fastify, PostgreSQL, fetch, Redis y heap, inspeccionando atributos y valores centinela sin enviar datos a Grafana. El exportador en memoria se usa únicamente dentro del mismo proceso para probar filtrado.
- Verificar sin endpoint y con endpoint inaccesible que M2 mantiene sus respuestas y se detiene ordenadamente; validar el primer contador tras el arranque real, no solo un mock del orden de imports.
- `npm test`, `npm run lint`, `npm run build` y `node scripts/spec-check.mjs`; documentar la verificación en Grafana en la guía.
