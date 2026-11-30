# Guía — Spec 133 Telemetría OpenTelemetry hacia Grafana Cloud

## Visión general
- Se incorporó instrumentación OpenTelemetry (métricas técnicas, trazas distribuidas y tres contadores propios de M2 Clientes) con envío directo por OTLP/HTTP hacia Grafana Cloud.
- Recorrido: `servidor.ts` inicia `inicializarTelemetria(process.env)` antes de `arrancar(...)`; los servicios (`clientes/servicio.ts` y `calificaciones/servicio.ts`) incrementan los contadores de dominio; al recibir parada, `servidor.ts` ejecuta `sdk.shutdown()` antes de salir.
- Mapa: `src/config.ts` (validación OTLP) → `src/logs.ts` (ocultamiento de credenciales) → `src/telemetria.ts` (SDK + métricas) → `src/servidor.ts` (ciclo de vida) → `docker-compose.yml` (variables opcionales).
- Decisión clave: envío OTLP/HTTP directo en lugar de levantar Prometheus y Grafana locales en el repo (`plan.md`).
- Cómo probarlo: definir `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_EXPORTER_OTLP_HEADERS` y `OTEL_SERVICE_NAME=m2-clientes`, levantar con `docker compose up -d --build --wait` y verificar métricas/trazas en *Grafana Cloud → Explore*.

### Credenciales de Grafana Cloud

En Grafana Cloud, ingresar a la página de conexiones y seleccionar OpenTelemetry para obtener el endpoint OTLP/HTTP y generar un token de acceso con permisos de envío. Configurar el endpoint en `OTEL_EXPORTER_OTLP_ENDPOINT` y el encabezado indicado por Grafana en `OTEL_EXPORTER_OTLP_HEADERS` (por ejemplo, `Authorization=Basic%20<credencial>`). Mantener el token fuera del repositorio y de los logs. Verificar métricas y trazas en Explore. El SDK propaga únicamente W3C TraceContext hacia otros servicios.

## Tareas

Los apartados históricos T1–T4 de abajo corresponden al plan anterior; su numeración no coincide con las diez tareas aprobadas. La trazabilidad con el plan aprobado comienza aquí:

### T1 aprobada — Dependencias y secretos
- `de22813` incorporó la configuración y el ocultamiento de secretos; `ca44c48` ajustó la lista de dependencias a la spec aprobada.
- La lista y las versiones de `package.json` coinciden con el plan. `pruebas/unitarias/telemetria.test.ts` verifica que se oculten la cabecera OTLP y el token; `pruebas/unitarias/config.test.ts` cubre la configuración. Ejecutadas juntas: 204 pruebas aprobadas.

### T3 aprobada — Preload y hook ESM
- `ca44c48` implementó el preload, la validación y el hook; `b185515` verificó el preload en Dockerfile. La prueba de esta tarea comprueba el orden del hook antes de crear el SDK, endpoint inválido y ausencia de endpoint, además del inicio previo a cargar el servicio.
- `pruebas/unitarias/orden-telemetria.test.ts`: 2 pruebas aprobadas. La instrumentación de extremo a extremo del proceso y la imagen se verifica en T4–T6.

### T8 aprobada — Consultas de estado
- `334a188` incorporó el contador y `ca44c48` su prueba con PostgreSQL. Esta tarea agregó el caso 403 de negocio.
- `pruebas/integracion/telemetria.test.ts`: verifica lecturas, incluida caché, rechazo 403 y exclusión de errores inesperados; 3 pruebas del archivo aprobadas.

### T7 aprobada — Bloqueos
- `334a188` incorporó el contador y `ca44c48` la prueba de concurrencia, repetición y 422. Esta tarea agregó rechazo 404 y error inesperado.
- `pruebas/integracion/telemetria.test.ts` con PostgreSQL: 4 pruebas del archivo aprobadas; un error de infraestructura no suma rechazo.

### T9 aprobada — Calificaciones
- `334a188` incorporó el contador y `ca44c48` la prueba de concurrencia, repetición y 422. Esta tarea agregó rechazo 404 y error inesperado de M6.
- `pruebas/integracion/telemetria.test.ts` con PostgreSQL: 5 pruebas del archivo aprobadas; un error de infraestructura no suma rechazo.

### T4 aprobada — Redis
- `ca44c48` incorporó la instrumentación y su filtro. Esta tarea amplió la prueba OTLP con alta y dos lecturas de estado reales en proceso e imagen.
- `pruebas/integracion/telemetria-exportacion.test.ts`: 4 pruebas aprobadas, con spans de Redis en ambas ejecuciones y comprobaciones de privacidad para identificador, autorización y datos de perfil.

### T6 aprobada — PostgreSQL y heap
- `ca44c48` incorporó las instrumentaciones. Esta tarea verificó sus exportaciones OTLP desde el proceso y la imagen con operaciones reales de clientes.
- `pruebas/integracion/telemetria-exportacion.test.ts`: 4 pruebas aprobadas; comprueba spans de PostgreSQL, métricas `v8js.memory.heap` y ausencia de sentencia y datos de prueba.

### T5 aprobada — HTTP y Fastify
- `ca44c48` incorporó la instrumentación y el filtro. Esta tarea añadió una consulta de historial contra M6 simulado en el proceso y la imagen.
- `pruebas/integracion/telemetria-exportacion.test.ts`: 4 pruebas aprobadas; verifica la plantilla de ruta, el span de Undici y que no aparezcan el identificador ni la autorización de prueba.
- En WSL se detectó que el primer lote puede contener spans de Redis antes que `/health`; la comprobación espera la traza y revisa todos los lotes recibidos.

### T2 aprobada — Cierre acotado
- `ca44c48` implementó límites y espera antes de `process.exit`. Esta tarea agregó pruebas de las opciones de exportación y del orden de salida.
- `pruebas/unitarias/telemetria.test.ts`: 7 pruebas aprobadas, incluidos 800 ms por exportador y límite de 1000 ms. `pruebas/integracion/telemetria-exportacion.test.ts` verificó el presupuesto con drenaje simulado de 8 s y, por separado, la parada de la imagen real con OTLP inaccesible en menos de 10 s.
- La imagen real también se detuvo con una consulta a M6 en curso, drenaje de al menos 7,5 s y destino OTLP inaccesible, con salida 0 y duración total menor a 10 s.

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
- Por qué así: RNF-14.133.1, RNF-14.133.5 y RNF-06.133.1 exigen auto-instrumentación sin `console.log`, sin bloquear el arranque cuando falta el endpoint y vaciando lotes al detenerse.
- Cómo se conecta: `servidor.ts` invoca `inicializarTelemetria(process.env)` antes de `arrancar`.
- Tests: `pruebas/unitarias/telemetria.test.ts`.
- Para mirar con atención: en pruebas unitarias sin `OTEL_EXPORTER_OTLP_ENDPOINT`, el SDK no arranca y las métricas quedan en modo no-op.

### T3 — Tres métricas de dominio de M2 · commit `133/T3`
- Qué cambió: `src/clientes/servicio.ts` registra `m2_estado_cuenta_consultas_total` en `obtenerEstadoCuenta` y `m2_bloqueos_creados_total` en `crearBloqueo`; `src/calificaciones/servicio.ts` registra `m2_calificaciones_registradas_total` en `calificarConductor`.
- RNF-14.133.4 exige tres contadores propios de M2 Clientes. Cada contador registra un resultado explícito para su operación (`creado`/`rechazado`, `exitosa`/`rechazada` o `creada`/`rechazada`).
- Cómo se conecta: usan `obtenerMetricasModulo()` de `src/telemetria.ts` vía `@opentelemetry/api`.
- Tests: `pruebas/unitarias/clientes.test.ts`, `pruebas/unitarias/calificaciones.test.ts` y `pruebas/unitarias/telemetria.test.ts`.
- Para mirar con atención: el catch cuenta solo Problema 4xx y relanza el error original; 5xx no incrementan rechazo. Las creaciones se cuentan después del COMMIT únicamente si se ejecutó el alta, nunca al repetir su respuesta.

### T4 — Docker Compose y validación · commit `133/T4`
- Qué cambió: `docker-compose.yml` reenvía `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_EXPORTER_OTLP_HEADERS` y `OTEL_SERVICE_NAME` al servicio `m2` sin secretos ni contenedores locales de monitoreo; se completó esta guía.
- Por qué así: RNF-06 y RNF-20 permiten activar Grafana Cloud por entorno sin afectar el arranque por defecto ni el healthcheck del panel.
- Cómo se conecta: `docker compose` interpola variables del entorno o `.env` hacia el contenedor `m2`.
- Tests: `npm run lint`, `npm run build`, `vitest run --project unitarias` y `node scripts/spec-check.mjs`.
- Para mirar con atención: nunca commitear `.env` con el token de Grafana Cloud.

## Correcciones de revisión 6100395508

- Preload real en Dockerfile con --import; validación urlHttp compartida antes del SDK y hook ESM antes de cargar el servicio.
- Instrumentaciones explícitas del plan; @fastify/otel en registro automático y Redis obligatorio con serializador de solo comando.
- Exportación limitada a 800 ms y cierre SDK limitado a 1000 ms. El callback salir de servidor.ts espera ese cierre antes de process.exit: con drenaje HTTP de 8 s, presupuesto total de 9 s.
- limpiarSpan filtra nombre, atributos, recursos, eventos, links y descripciones; las vistas de métricas conservan resultado y atributos técnicos permitidos.
- Sin cambios a restricciones, transacciones ni respuestas del dominio. La bandera local creada observa que se ejecutó el alta, y solo se usa después del COMMIT para sumar el contador.
- pruebas/integracion/telemetria.test.ts: PostgreSQL real, concurrencia/idempotencia de bloqueos y calificaciones, rechazo 422 y lecturas de estado desde caché; errores inesperados no suman rechazo.
- pruebas/integracion/telemetria-exportacion.test.ts: proceso ESM, Fastify real, fetch, PostgreSQL y Redis en contenedores, exportadores de memoria, plantilla de ruta, heap y privacidad. Comprueba cierre SDK con destino caído tras simular el presupuesto de drenaje HTTP (8 s).
- Revisión 6100543400: receptor OTLP/HTTP falso verifica trazas y métricas JSON del servicio real con --import y de la imagen OCI. Las verificaciones posteriores de T4–T6 agregan tráfico real de dominio en ambas ejecuciones. El lector explícito usa 60 s por defecto, por eso ambas esperan una exportación periódica.
- Validación inicial: `npm test` arrojó 6015 pruebas aprobadas y 77 fallidas en Windows (74 por rutas del panel y 3 de vencimiento de bloqueos). `npm run contrato:test` falló en dos corridas por respuestas 503 de base de datos, la segunda sin la suite en paralelo. Build, lint y spec-check pasaron.
- En una copia temporal de WSL con Node 24.22.0 y dependencias instaladas con `npm ci --ignore-scripts`, la suite completa con `--maxWorkers=2` dio 6094 aprobadas y una falla intermitente preexistente de vencimiento de caché. Una corrida anterior ejecutó esa prueba correctamente, y 110 pruebas seleccionadas de `origin/main`, incluidas las de vencimiento, pasaron. En otra corrida completa fallaron dos pruebas preexistentes sensibles al tiempo; aisladas pasaron las 63 pruebas de ese archivo. La prueba de exportación de telemetría corregida pasó en ambas corridas posteriores.
- En los logs del servicio, al menos un 503 de contrato corresponde a un timeout al conectar con PostgreSQL; no se determinó por qué se agotó el plazo.
- Comparación posterior en WSL, con bases y contenedores separados y sin otras suites en paralelo: `npm run contrato:test` pasó en `origin/main` (3658 casos) y en la rama (3587 casos). Ambos informaron avisos por datos faltantes y validación de esquema. Los 503 anteriores no se reprodujeron; los logs registraron dos esperas de base de 2000 ms y una conexión agotada, sin establecer la causa raíz.
### T10 — Integración y validación

- `133/T10: compatibilizar pruebas de imagen en Linux` declara `host.docker.internal=host-gateway` con `withExtraHosts`, para que el receptor OTLP, PostgreSQL y M6 del host sean alcanzables también desde Docker Engine en Linux. `pruebas/integracion/telemetria-exportacion.test.ts` cubre los cinco casos de proceso e imagen; se ejecutaron 5 de 5 aprobados.
- Validación de `002d75b`: lint, build y spec-check aprobaron; la prueba de exportación pasó 5/5. En una corrida posterior de contrato se generaron 3626 casos y falló uno por 503 de base de datos en calificaciones. La suite completa reportó fallas de tiempo y del panel; no se estableció su causa en esa ejecución. T10 se marca para permitir la PR por indicación del revisor; las corridas completas en verde siguen sin estar verificadas y la revisión independiente se realizará en la PR.

### Correcciones de revisión 6105656401

- Se ocultan las credenciales de los encabezados OTLP en sus formas codificada y decodificada. El error de inicialización y el cierre, incluido el vencimiento del plazo, se registran en JSON.
- `secretosDeConfig` aplica un mínimo de ocho caracteres a los valores y tokens extraídos de los encabezados OTLP. `pruebas/unitarias/telemetria.test.ts` comprueba que la línea de log conserve `1` y `true`.
