# Tareas — Spec 133 Telemetría OpenTelemetry hacia Grafana Cloud

- [ ] **T1. Configurar dependencias y secretos.** RNF-06.133.1, RNF-19.133.1
  - Hecho cuando: lista exacta del plan instalada y pruebas/unitarias/telemetria.test.ts verifica secretos ocultos.
- [ ] **T2. Acotar el cierre.** RNF-14.133.9, RNF-14.133.5
  - Hecho cuando: pruebas/unitarias/telemetria.test.ts verifica timeout 800 ms y cierre SDK 1000 ms; salir espera antes de process.exit y descarta pendientes al vencer; total con drenaje HTTP de 8 s bajo 10 s.
- [ ] **T3. Validar preload y hook ESM.** RNF-14.133.1, RNF-14.133.2, RNF-06.133.2
  - Hecho cuando: pruebas/unitarias/orden-telemetria.test.ts verifica endpoint inválido antes del SDK, modo sin endpoint y hook antes del servicio.
- [ ] **T4. Instrumentar Redis.** RNF-14.133.3, RNF-19.133.1
  - Hecho cuando: pruebas/integracion/telemetria-exportacion.test.ts demuestra spans con redis@6.3.1 sin claves/argumentos; incompatibilidad exige sdd-change.
- [ ] **T5. Instrumentar HTTP y Fastify.** RNF-14.133.3, RNF-19.133.1
  - Hecho cuando: pruebas/integracion/telemetria-exportacion.test.ts observa pedido real con plantilla de ruta y fetch saliente sin URL concreta ni encabezados.
- [ ] **T6. Instrumentar PostgreSQL y runtime.** RNF-14.133.3, RNF-19.133.1
  - Hecho cuando: pruebas/integracion/telemetria-exportacion.test.ts observa consulta real y heap en exportador de memoria, sin SQL ni valores.
- [ ] **T7. Verificar contadores.** RNF-14.133.4, RNF-14.133.6, RNF-14.133.7, RNF-14.133.8, RNF-14.133.10
  - Hecho cuando: pruebas/integracion/telemetria.test.ts prueba con Postgres creación única, repetición/concurrencia, 422 de clave reutilizada, 4xx, exclusión 5xx y cada lectura incluso desde caché; sin cambiar reglas del dominio.
- [ ] **T8. Integrar y validar.** RNF-20.133.1, RNF-06.133.1
  - Hecho cuando: guía, Compose e imagen con preload; npm test (unitarias e integracion), lint, build y spec-check verdes; pruebas/integracion/telemetria-exportacion.test.ts comprueba parada ESM con destino caído bajo 10 s.
