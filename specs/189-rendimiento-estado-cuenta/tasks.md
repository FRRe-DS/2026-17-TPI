# Tareas 189 — Meta de rendimiento de obtenerEstadoCuenta en el recorrido crítico

- [ ] **T1. Datos de la medición.** RNF-16.189.2, RNF-07
  - Hecho cuando: `scripts/rendimiento/datos.mjs` genera 1000 `clienteId` únicos, 200 de ellos con un bloqueo vigente, y un SQL de una sola transacción cuyos teléfonos cumplen la restricción de `clientes`; `pruebas/unitarias/rendimiento-datos.test.ts` lo comprueba en verde.

- [ ] **T2. Lectura de una corrida y veredicto.** RNF-16.189.4, RNF-16.189.6, RNF-16.189.7
  - Hecho cuando: `scripts/rendimiento/informe.mjs` (con `informe.d.mts`) saca de un resumen de k6 las consultas, las consultas por segundo, p50, p95, p99, el máximo y los errores con un conteo por cada código observado (falla si no suman el total); el veredicto da cumplida con p95 200 y 0 errores, no cumplida con p95 201 o con un error, e ignora la corrida sin caché; las pruebas unitarias están en verde.

- [ ] **T3. Informe en Markdown y filtro de salida.** RNF-16.189.5, RNF-16.189.7, RNF-19.189.1
  - Hecho cuando: `informeMarkdown` arma la meta y su origen, la tabla con y sin caché, los errores por código, «Meta cumplida» o «Meta no cumplida», las condiciones y cómo repetirla; el filtro reemplaza el secreto y todo JWT por `[oculto]`; las pruebas muestran que ni el secreto del realm ni un JWT llegan al informe ni a la salida filtrada.

- [ ] **T4. Script de k6.** RNF-16.189.1, RNF-16.189.3, RNF-16.189.4
  - Hecho cuando: `pruebas/rendimiento/estado-cuenta.js` pide el token de `grupo-13` en `setup()` y aborta con el código HTTP si no lo recibe, consulta un cliente al azar con 50 VUs durante 60 s sin pausa y timeout de 10 s, cuenta los errores por código y escribe `/datos/resumen.json`; corrido a mano con `grafana/k6:2.4.0` contra un proyecto `m2-rendimiento` levantado a mano deja un resumen que `informe.mjs` lee; la prueba de consistencia fija la imagen y esos parámetros.

- [ ] **T5. Override de compose para la medición.** RNF-16.189.6, RNF-16.189.8
  - Hecho cuando: `pruebas/rendimiento/compose.yml` da a `m2` y `m6` imágenes con etiqueta `rendimiento` y deja apagar Redis con `RENDIMIENTO_URL_REDIS=""`; `docker compose config` con el override muestra `M2_URL_REDIS` con Redis por defecto y vacío con la variable; las imágenes `0.1.0` no cambian tras un `--build` del proyecto `m2-rendimiento`.

- [ ] **T6. Orquestador: corrida completa.** RNF-16.189.1, RNF-16.189.3, RNF-16.189.6, RNF-16.189.7, RNF-16.189.8
  - Hecho cuando: `npm run rendimiento:estado-cuenta` levanta `m2-rendimiento` con puertos propios, carga los datos, corre k6 con Redis y sin Redis, escribe el informe y el JSON (o en `--salida <dir>`), sale con 0 o 1 según el veredicto y deja `docker compose -p m2-rendimiento ps -a` vacío y sin volúmenes del proyecto; un entorno de desarrollo levantado sigue igual.

- [ ] **T7. Errores de preparación e interrupción.** RNF-16.189.8, RNF-19.189.1
  - Hecho cuando: con un secreto de `grupo-13` incorrecto y con Ctrl+C a mitad de una corrida, el comando dice qué faltó, no escribe informe, sale con 2 (130 con Ctrl+C) y borra el proyecto con sus volúmenes; con un puerto ocupado o con otro proyecto `m2-rendimiento` ya levantado, sale con 2 sin borrar nada y ese proyecto sigue intacto; en ninguna de esas salidas aparecen el secreto ni un token.

- [ ] **T8. Documentación.** RNF-20.189.1, RNF-20
  - Hecho cuando: `docs/probar-m2.md` tiene la sección «Medir el estado de cuenta (RNF-16)» con el comando, lo que hace, cuánto tarda, los códigos de salida y cómo cambiar los puertos; `guia.md` tiene la visión general; el README suma el comando.

- [ ] **T9. Corrida de referencia.** RNF-16.189.1, RNF-16.189.5, RNF-20.189.1
  - Hecho cuando: con el árbol sin cambios y la máquina sin otra carga, el comando termina en 10 minutos o menos y deja `docs/rendimiento-estado-cuenta.md` y `.json` commiteados con el commit medido; si la meta no se cumple, hay un issue abierto (con el OK del integrador) que enlaza el informe; `npm test`, lint, build, `npm run contrato:test` y spec-check en verde.
