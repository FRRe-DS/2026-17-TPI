# Spec 133 — Telemetría OpenTelemetry hacia Grafana Cloud

Estado: implementada
Issue: #133
Etapa: TP3
Responsable: @chrgomez y @adrinikcevich

## Contexto y objetivo
El Trabajo Práctico Integrador de DevOps requiere instrumentar el módulo M2 (Clientes) con OpenTelemetry para enviar métricas técnicas, trazas distribuidas y tres métricas propias del dominio a una plataforma APM con plan gratuito (Grafana Cloud).

El objetivo es incorporar la instrumentación mínima indispensable enviando directamente por OTLP/HTTP hacia Grafana Cloud mediante variables de entorno, sin levantar contenedores locales de Prometheus ni Grafana en el módulo y sin afectar las pruebas ni el flujo de trabajo cuando la telemetría no está configurada.

## Usuarios
- Quien opera M2 (DevOps / Integración): configura las variables OTLP de Grafana Cloud y analiza el comportamiento del servicio bajo carga (k6) y ante errores.
- Equipo de Desarrollo (Grupo 17): mantiene el servicio sin dependencias obligatorias de red externa durante desarrollo y pruebas automáticas.

## Historias de usuario
- HU-1. Como operador de DevOps, quiero que M2 envíe métricas técnicas, trazas y métricas de negocio directamente a Grafana Cloud por OTLP, para observar el módulo sin mantener servidores locales de monitoreo.
- HU-2. Como desarrollador del módulo, quiero que M2 arranque y ejecute sus pruebas normalmente cuando las variables OTLP no están configuradas, para no depender de Grafana Cloud en desarrollo ni en CI.
- HU-3. Como operador de DevOps, quiero que las credenciales de Grafana Cloud se configuren por variables de entorno y nunca aparezcan en logs ni en el repositorio, para cumplir con las reglas de seguridad del proyecto.

## Requisitos funcionales

Ninguno.

## Requisitos no funcionales
- RNF-14.133.1: CUANDO `OTEL_EXPORTER_OTLP_ENDPOINT` contiene una URL válida, EL SISTEMA inicia la telemetría antes de cargar el servicio y exporta métricas y trazas por OTLP/HTTP.
- RNF-14.133.2: MIENTRAS `OTEL_EXPORTER_OTLP_ENDPOINT` no está configurada, EL SISTEMA arranca sin exportadores remotos y mantiene las métricas de aplicación en modo no-op.
- RNF-14.133.3: CUANDO la telemetría está activa, EL SISTEMA captura trazas de HTTP/Fastify, PostgreSQL y llamadas salientes a M6 y Keycloak, y métricas técnicas de memoria heap de Node.js; captura trazas de Redis con `redis@6.3.1`.
- RNF-14.133.4: EL SISTEMA registra bajo el meter `modulo-clientes` los contadores `m2_bloqueos_creados_total` (`resultado`: `creado` | `rechazado`), `m2_estado_cuenta_consultas_total` (`exitosa` | `rechazada`) y `m2_calificaciones_registradas_total` (`creada` | `rechazada`).
- RNF-14.133.5: EL SISTEMA registra el inicio, apagado y errores críticos de telemetría en JSON estructurado compatible con Pino, sin `console.log` ni `console.error`.
- RNF-14.133.6: CUANDO el servicio rechaza una operación con un error de negocio 4xx, incluido 422 por reutilizar Idempotency-Key con otro cuerpo, EL SISTEMA incrementa el resultado de rechazo correspondiente.
- RNF-14.133.7: CUANDO ocurre un error 5xx o un rechazo HTTP previo al servicio, EL SISTEMA no incrementa los rechazos de negocio.
- RNF-14.133.8: CUANDO se sirve una consulta de estado de cuenta exitosa, EL SISTEMA cuenta cada lectura, incluso desde caché.
- RNF-14.133.9: CUANDO se solicita detener el proceso, EL SISTEMA limita cada exportación a 800 ms y el cierre completo del SDK a 1000 ms, descarta los lotes pendientes al vencer ese plazo y termina antes de 10 s incluyendo los 8 s de drenaje HTTP (RNF-04.5).
- RNF-14.133.10: CUANDO devuelve una respuesta idempotente guardada, EL SISTEMA no vuelve a contar la creación.
- RNF-06.133.1: EL SISTEMA lee `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_EXPORTER_OTLP_HEADERS` y `OTEL_SERVICE_NAME` (por defecto `m2-clientes`).
- RNF-06.133.2: SI el endpoint no es una URL HTTP o HTTPS válida sin credenciales, ENTONCES EL SISTEMA rechaza el arranque antes de inicializar el SDK indicando la variable sin mostrar su valor.
- RNF-19.133.1: EL SISTEMA excluye de trazas, métricas y logs credenciales, encabezados de autorización, query strings, cuerpos, valores de parámetros SQL y argumentos de Redis; exporta recursos `service.name`, `service.instance.id`, `telemetry.sdk.name`, `telemetry.sdk.language`, `telemetry.sdk.version`; trazas con `http.route`, `http.method`, `http.request.method`, `http.status_code`, `http.response.status_code`, `db.system`, `db.system.name`, `db.operation`, `db.operation.name`; métricas de negocio con `resultado` y los valores de RNF-14.133.4; métricas técnicas con ruta, método, estado, `v8js.heap.space.name`, `v8js.heap.space.type` y `nodejs.gc.type`. La duración se conserva en timestamps e histogramas; se excluyen server.address, SQL incluso con marcadores, claves Redis, `db.statement` incluso cuando contiene solo el comando, eventos y descripciones de excepción.
- RNF-20.133.1: EL SISTEMA documenta en la guía las variables OTLP, el origen de credenciales y cómo verificar localmente el envío.

## Contrato y dependencias
- Operaciones del contrato que cubre: ninguna ruta nueva ni cambios en `contrato/openapi.yml`. Las métricas de negocio instrumentan `crearBloqueo`, `obtenerEstadoCuenta` y `calificarConductor`.
- Operaciones de otros módulos que consume: ninguna. El envío OTLP apunta al endpoint externo configurado (Grafana Cloud). Si el endpoint OTLP no responde o falla, la exportación asíncrona descarta o reintenta en segundo plano sin bloquear ni fallar las respuestas HTTP de M2.

## Casos límite
- `OTEL_EXPORTER_OTLP_ENDPOINT` vacío o ausente: se considera no configurado; el servicio arranca sin exportadores remotos (RNF-14.133.2).
- `OTEL_EXPORTER_OTLP_ENDPOINT` con formato inválido (ej. `ftp://...` o texto suelto): el preload y `cargarConfig` comparten la validación y rechazan el arranque con error sobre esa variable (RNF-06.133.2).
- `OTEL_EXPORTER_OTLP_ENDPOINT` presente sin `OTEL_EXPORTER_OTLP_HEADERS`: el SDK inicializa igual (útil si se apunta a un collector local sin autenticación).
- Caída o latencia alta de Grafana Cloud: las operaciones de M2 responden al cliente sin esperar la exportación OTLP.
- Señal `SIGTERM` o `SIGINT` durante ejecución: el callback de salida espera el cierre del SDK antes de process.exit, hasta 1000 ms, y descarta pendientes al vencer el plazo.
- Una repetición exitosa de `crearBloqueo` o `calificarConductor` con la misma clave y cuerpo devuelve la respuesta guardada sin incrementar otra vez `creado` o `creada`.
- Los rechazos HTTP previos al servicio (autenticación, permisos o validación de contrato) no se cuentan como rechazos de dominio; un 5xx se observa en las trazas y métricas técnicas, no como rechazo de negocio.

## Fuera de alcance
- Métricas de CPU y memoria de infraestructura: su recopilación e integración con Grafana dependen de la plataforma de despliegue.
- Levantar Prometheus o Grafana locales en `docker-compose.yml` o mantener archivos `prometheus.yml`.
- Implementar un `otel-collector` local mientras el envío directo a Grafana Cloud sea suficiente.
- Cambiar rutas, esquemas o respuestas del contrato OpenAPI.
- Pruebas de carga k6 (corresponden a una etapa posterior de rendimiento).

## Criterios de finalización
- `OTEL_EXPORTER_OTLP_ENDPOINT` validado en `config.ts` y `OTEL_EXPORTER_OTLP_HEADERS` protegido en `logs.ts`.
- `src/telemetria.ts` inicializa `NodeSDK` con exportadores OTLP/HTTP y las instrumentaciones de la lista del plan solo cuando corresponde, y se apaga ordenadamente en `SIGTERM`/`SIGINT`.
- Las tres métricas de dominio (`m2_bloqueos_creados_total`, `m2_estado_cuenta_consultas_total`, `m2_calificaciones_registradas_total`) se registran en `clientes/servicio.ts` y `calificaciones/servicio.ts`.
- Todas las dependencias nuevas en `package.json` tienen versión exacta sin `^`.
- `npm test`, `npm run lint`, `npm run build` y `node scripts/spec-check.mjs` pasan en verde.

## Decisiones
- Envío OTLP/HTTP directo a Grafana Cloud en lugar de levantar Prometheus y Grafana locales: evita mantener infraestructura duplicada en el repo de M2 y cumple el requisito de plataforma APM externa del TP. Si bajo carga extrema (500-1000 VUs) se necesitara desacoplar TLS/batching, puede intercalarse un `otel-collector` cambiando solo `OTEL_EXPORTER_OTLP_ENDPOINT`.
- Tres métricas específicas de dominio representan operaciones centrales de M2 Clientes y se complementan con las trazas técnicas.
- Los resultados de rechazo cuentan solo errores 4xx de negocio en el servicio: así no se confunden rechazos de negocio con fallas de infraestructura, observables mediante telemetría técnica.

## Dudas abiertas
Ninguna.
