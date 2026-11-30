# Tareas — Spec 120: entrega y validación integral del frontend

Diez tareas en orden de dependencia. Cada una deja en verde `npm test`, lint y build. Las que tocan el arnés de pruebas reales o las pantallas también dejan en verde `npm run front:keycloak` y `npm run panel:navegador` (RNF-07.120.4).

Modelo sugerido:
- **Opus:** T1, T2, T4 y T6, porque tocan el arnés de la 083, arman el recorrido o deciden qué hallazgo es material.
- **Sonnet:** T3, T5, T7, T8, T9 y T10.

Notas:
- T6 depende de T4 y T5: revisa lo que midieron.
- T7 necesita el puerto 8083 libre (sin el panel de desarrollo).
- T8 puede quedar «no ejecutada» si Azure está apagado o no tiene usuarios de ejemplo (RNF-07.120.6), o «fallida» con su issue si algo corre y no da lo esperado (RNF-07.120.8). Ninguna de las dos bloquea el cierre.
- La validación (`120/V`) vuelve a correr las puertas sobre el commit final, termina la Visión general y actualiza el registro.

## Entorno

- [ ] **T1. Entorno real parametrizable.** RNF-07.120.3, RNF-07.120.4, RNF-19.120.1
  - Hecho cuando: `pruebas/entorno-real/entorno.ts` exporta `crearEntorno({ proyecto, puertos, keycloak, vidaDelAccesoS? })` y `pruebas/entorno-real/preparar.ts` exporta `preparar(entorno)`, que ajusta `m2-front` al origen del entorno, hace `down -v` antes de levantar y devuelve un `cerrar` con `docker compose -p <proyecto> down -v`.
    - `pruebas/front-keycloak/entorno.ts` y `global.ts` usan esas funciones con `m2-front-keycloak`, 28083/28080/28082 y 40 s, y siguen exportando `PROYECTO`, `ORIGEN`, `REALM`, `compose`, `docker` y `envFront`.
    - `ingresar` y `completar` reciben un origen opcional; sin él hacen lo de hoy.
    - Una unitaria de `describirFallaDocker` comprueba que tapa los valores secretos de un entorno con otros puertos.
    - `npm run front:keycloak` en verde sin cambiar ningún archivo `*.test.ts` de `pruebas/front-keycloak/`.

## Recorrido

- [ ] **T2. Recorrido de `cliente1` de punta a punta.** RNF-07.120.1, RNF-07.120.3, RNF-19.120.1
  - Hecho cuando: el proyecto `entrega` de `vitest.config.ts` y el script `front:entrega` existen, con el entorno `m2-entrega` (38083/38080/38082).
    - `pruebas/entrega/vigia.ts` exporta `vigilar` (JavaScript, CSP y pedidos a `/control/` o `/panel/demo/`) y `sinSecretos`.
    - `pruebas/entrega/recorrido.test.ts` recorre con `cliente1`, en una sola prueba, cada paso de la Lógica del plan hasta «Cerrar sesión», comparando el código HTTP de cada operación: `201` al crear el perfil, `200` al editarlo, `201`/`200`/`204` en direcciones, `200` en preferencias, `201` al calificar y `409` con «Ya calificaste este viaje.» en el segundo intento.
    - Falla con «cliente1 ya tenía perfil» si no aparece «Completar perfil», y con «M6 simulado sin viajes precargados» si el historial sale vacío.
    - `vigilar` termina sin errores ni pedidos de evaluación, y `sinSecretos` pasa en cada pantalla.
    - `npm run front:entrega` en verde.
- [ ] **T3. Recorrido entre roles y dos corridas seguidas.** RNF-07.120.2, RNF-07.120.3
  - Hecho cuando: la misma prueba sigue con `cliente2` completando su perfil (`201`), `operador1` bloqueándolo desde el diálogo (`201`), `cliente2` viendo `BLOQUEADO` con el motivo vigente, `operador1` levantando con motivo (`200`) y `cliente2` viendo `ACTIVO`.
    - `npm run front:entrega && npm run front:entrega` en verde, y la guía anota los dos resultados con fecha y commit.

## Capturas y revisión

- [ ] **T4. Capturas y medición de la app en modo real.** RNF-15.120.1, RNF-15.120.2, RNF-19.120.1
  - Hecho cuando: el proyecto `capturas` y el script `panel:capturas` existen, con el entorno `m2-capturas` (38283/38280/38282).
    - `pruebas/capturas/capturar.ts` saca en 360, 768, 1280 y 1440 px, en claro y oscuro, una captura de página completa por pantalla en `panel/dist/capturas/`, y suma a `revision.json` el desborde, los controles chicos y las violaciones de axe (graves y de contraste) de cada una.
    - `sinSecretos` hace fallar la corrida; un hallazgo de medición no.
    - `pruebas/capturas/app.test.ts` prepara los datos por la API del panel con la sesión real (cliente1 con valores de longitud máxima, dos direcciones, preferencias, una calificación y un bloqueo de `operador1`) y captura las 11 pantallas de la app y del operador de la Lógica del plan: 88 PNG.
- [ ] **T5. Capturas de evaluación y juego commiteado.** RNF-15.120.1, RNF-15.120.2
  - Hecho cuando: `pruebas/capturas/evaluacion.test.ts` captura y mide Otro módulo, Detalle técnico, M6 simulado y Demostración en modo de desarrollo con `levantarPanelConM2` y `prepararCliente`, y `revision.json` tiene 120 entradas (15 pantallas × 4 anchos × 2 temas).
    - `copiarJuego()` deja en `docs/capturas/` los 60 PNG de 360 y 1280 px en los dos temas.
    - Una segunda corrida de `npm run panel:capturas` reemplaza los mismos 60 nombres sin sumar archivos.
    - La guía lista las 15 pantallas con la cantidad.
- [ ] **T6. Revisión por pantalla y hallazgos materiales.** RNF-15.120.2, RNF-15.120.3
  - Hecho cuando: la guía tiene la tabla de 15 pantallas con teclado y foco, axe, contraste, textos máximos, estados, hallazgos y destino, y cada celda nombra su fuente: `revision.json`, la prueba y el caso que lo cubre, o «a mano».
    - Cada hallazgo material de la lista de RNF-15.120.3 tiene una prueba que falló antes del arreglo, su arreglo y la prueba en verde.
    - Los demás quedan como «issue a abrir», con una línea cada uno.
    - `npm run panel:capturas`, `npm run panel:navegador` y `npm run front:keycloak` en verde después de los arreglos.
    - Si los hallazgos materiales no entran en esta tarea, se para y se decide con el responsable (plan, Tamaño).

## Verificaciones externas

- [ ] **T7. Recorrido con el Keycloak compartido.** RNF-07.120.5, RNF-07.120.6, RNF-07.120.8
  - Hecho cuando: `crearEntorno` con `keycloak: 'compartido'` arma el override de Integraciones del plan (imagen, `KC_HOSTNAME`, `KC_HOSTNAME_PORT`, healthcheck en `/health/ready`, sin realm montado), y `pruebas/entrega/global.ts` falla con un motivo legible si 8083 está ocupado o la imagen no se baja.
    - `npm run front:entrega:compartido` corrió una vez.
    - La guía registra la fecha, el commit, la imagen con su digest y el resultado: aprobada, «no ejecutada» con el motivo o «fallida» con lo observado y su issue.
- [ ] **T8. Azure e imágenes del commit verificado.** RNF-12.120.1, RNF-18.120.1, RNF-04.120.1, RNF-07.120.6, RNF-07.120.8, RNF-19.120.1
  - Hecho cuando: `docker compose -p m2-entrega-imagenes --profile panel up -d --build --wait` desde el commit verificado, con los puertos del plan (Pruebas), y `node scripts/panel-humo.mjs --panel http://localhost:48083` en verde, registrados en la guía con comando, resultado, fecha y commit; después, `docker compose -p m2-entrega-imagenes down -v`, y `docker compose ls` muestra el proyecto por defecto igual que antes.
    - La guía tiene la lista de control de Azure del plan, con el resultado de cada ítem: etiqueta `sha-` de la revisión activa, leída de Azure (por quien despliega, si no hay `az`), contra el commit local, solo HTTPS, inicio de sesión, recorrido principal del cliente, y que no responden la base, `/control/estado`, `/panel/demo/estado` ni las rutas de evaluación. Si algo no se pudo correr, queda «no ejecutada» con el motivo; si corrió y no dio lo esperado, «fallida» con lo observado y el enlace a su issue.
    - Ningún token, cookie ni contraseña aparece en la guía.

## Documentación

- [ ] **T9. Guía de uso, README y Visión general.** RNF-20.120.1, RNF-20.120.2, RNF-19.120.1
  - Hecho cuando: `docs/guia-de-uso.md` tiene las diez secciones de la Documentación del plan, con enlaces a `docs/capturas/` que existen; dice que en Azure la contraseña se pide al grupo y no contiene la contraseña de Azure ni ningún token.
    - La sección «El panel» del `README.md` enlaza la guía de uso, la guía de implementación y las capturas, nombra `front:entrega` y `panel:capturas`, y ya no dice que #119 y #120 siguen por separado.
    - La guía de la spec tiene el borrador de la Visión general: las 15 pantallas con su spec, el camino de un pedido del navegador a M6 y los enlaces a las guías de 071, 083, 119 y 155. La validación la termina.
- [ ] **T10. Documentos de diseño y registro de puertas.** RNF-20.120.3, RNF-07.120.7, RNF-07.120.8
  - Hecho cuando: `panel/DESIGN.md` y `panel/.impeccable/design.json` están regenerados con `/impeccable document` y revisados contra el código.
    - `panel/PRODUCT.md` describe el espacio de evaluación y la identidad del operador.
    - `panel/.impeccable/surfaces/` tiene `cliente-app-real.md`, `operador.md` y `evaluacion.md`, y ya no tiene `cliente-src-app-tsx.md`.
    - La guía tiene el registro de puertas (build, lint, unitarias e integración, navegador, modo real, Keycloak con M2, imágenes con humo, contrato y spec-check) con comando, aprobados y fallidos, fecha y commit. Las verificaciones de T7 y T8 van aparte, como aprobadas, «no ejecutada» o «fallida» con su issue.
