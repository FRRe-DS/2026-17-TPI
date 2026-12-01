# Guía — Spec 120 Entrega integral del frontend

## Visión general

- **Qué se construyó.** La 120 no agrega pantallas: prueba de punta a punta y documenta el frontend que armaron 071, 072, 083, 119 y 155. Deja:
  - un entorno real parametrizable (`pruebas/entorno-real/`) con proyecto y puertos propios;
  - el recorrido de entrega (`npm run front:entrega`), que va de cliente1 al operador desde un entorno limpio, y su variante con el Keycloak del consorcio (`npm run front:entrega:compartido`);
  - las capturas medidas de las 15 pantallas (`npm run panel:capturas`), con el juego de 360 y 1280 px en `docs/capturas/`;
  - la revisión por pantalla (T6), la verificación en Azure (T8) y la [guía de uso](../../docs/guia-de-uso.md).
  El único cambio de la app es el hallazgo material de T2: al recargar en el modo real ya no se pierde la pantalla pedida.
- **Las 15 pantallas** (el nombre es el de su captura):

  | Pantalla | Espacio | Spec que la creó | Rediseño |
  |---|---|---|---|
  | `ingresar` | Sin sesión, modo real | 083 | 119 |
  | `completar-perfil` | Cliente, modo real | 083 | 119 |
  | `inicio` | Cliente | 119 | — |
  | `perfil`, `direcciones`, `preferencias`, `historial`, `calificaciones`, `calificar`, `estado-cuenta` | Cliente | 071 | 119 |
  | `operador` | Operación | 071 | 155 |
  | `detalle-tecnico`, `otro-modulo`, `m6-simulado` | Evaluación, solo en desarrollo | 071 | 155 |
  | `demostracion` | Evaluación, solo en desarrollo | 072 | 155 |

- **Recorrido: un pedido del navegador a M6** (el historial de viajes en el modo real):
  1. La página pide `GET /api/v1/clientes/{id}/viajes` a su mismo origen. Solo lleva la cookie opaca `m2_sesion` (`panel/servidor/auth/cookies.ts`), nunca un token.
  2. El servidor del panel busca la sesión de esa cookie (`auth/sesiones.ts`, `auth/almacen.ts`). Si el acceso venció, lo renueva con Keycloak (`auth/renovacion.ts`). Si Keycloak rechaza la renovación, responde `401` y la página muestra «Tu sesión venció»; si Keycloak no contesta, `503` con `Retry-After`, y la página muestra «Identidad no disponible» (`auth/estado.ts`).
  3. `proxy.ts` rechaza un pedido que traiga `authorization` propio, copia lo permitido y agrega `Authorization: Bearer <token de la persona>`. El token queda en el servidor.
  4. M2 valida el token contra el JWKS de Keycloak (spec 080), comprueba que el `sub` sea el del camino y pide el historial a M6 (`src/historial/m6.ts`) con timeout, reintentos limitados y su token de servicio.
  5. Si M6 contesta, M2 devuelve la página de viajes. Si no contesta, M2 devuelve `503` con `Retry-After`, y la pantalla lo muestra con «Reintentar».
- **Estado de la entrega** (validada el 2026-11-30 sobre `1acd416`):
  - Todas las puertas en verde. El registro está en «Validación», al final.
  - El recorrido de punta a punta pasó contra el Keycloak del compose y contra el del consorcio.
  - Las imágenes del commit levantan y pasan el humo.
  - En Azure, HTTPS y nada expuesto están aprobados. La etiqueta `sha-` de la revisión activa y el recorrido con `cliente1` quedan «no ejecutada»: los verifican a mano quien despliega y quien tiene la contraseña.
  - Quedan abiertos los dos hallazgos no materiales, [#182](https://github.com/FRRe-DS/2026-17-TPI/issues/182) y [#183](https://github.com/FRRe-DS/2026-17-TPI/issues/183).
- **Guías relacionadas:**
  - [071, el panel](../071-front-m2/guia.md)
  - [083, el frontend con Keycloak](../083-front-keycloak/guia.md)
  - [119, la interfaz del cliente](../119-interfaz-cliente/guia.md)
  - [155, el operador y el espacio de evaluación](../155-interfaz-operador-evaluacion/guia.md)

## Tareas

### T1 — Entorno real parametrizable · commit `120/T1`

- **Qué cambió:**
  - `pruebas/entorno-real/entorno.ts:crearEntorno` arma un entorno a partir del proyecto de Compose, los tres puertos (panel, Keycloak, M2), el Keycloak (`propio` o `compartido`) y una vida del acceso opcional. Devuelve el origen del panel, el realm, las variables del `docker compose` (`env`) y los atajos `docker` y `compose`, este último con los archivos y el `--env-file` de siempre.
  - `pruebas/entorno-real/entorno.ts:describirFallaDocker` arma el mensaje de una falla de Docker con el nombre del proyecto y tapa los secretos: los valores de las variables `PASSWORD`, `SECRET`, `TOKEN`, `CLAVE`, `URL_BD` y `URL_M6_CONTROL`, las credenciales de una URL, los `Bearer`, los JWT y los `password=`.
  - `pruebas/entorno-real/preparar.ts:preparar` copia el realm a una carpeta temporal y le ajusta `m2-front` al origen del entorno (`redirectUris`, `webOrigins` y la URL de vuelta del cierre de sesión). Solo si se pasa `vidaDelAccesoS`, también fija `accessTokenLifespan`. Después monta esa copia con un override y hace `down -v --remove-orphans` antes de `up -d --build --wait`. Devuelve `cerrar`, que hace `docker compose -p <proyecto> down -v` y borra la carpeta.
  - `pruebas/front-keycloak/entorno.ts`, `global.ts` y `navegador.ts` pasan a usar esas funciones con `m2-front-keycloak`, los puertos 28083/28080/28082 y una vida del acceso de 40 s. Siguen exportando lo mismo que antes. `ingresar` recibe un `origen` opcional.
- **Por qué así:**
  - El recorrido de entrega (T2), las capturas y el Keycloak compartido (T7) necesitan el mismo arranque limpio, cada uno en su proyecto y sus puertos (RNF-07.120.3, RNF-07.120.4).
  - Repetir la lógica del arnés de la 083 en cada lugar haría que cada copia tape los secretos a su manera, y la RNF-19.120.1 exige que se tapen igual en todos.
  - `env()` pone centinelas en `PANEL_URL_BD` y `PANEL_URL_M6_CONTROL`, así el entorno no hereda por accidente una base ni un control de M6 de la terminal.
  - El Keycloak `compartido` lanza «todavía no soportado» hasta T7, para no adelantar un override sin la imagen del consorcio.
- **Desvío del «Hecho cuando»:** `completar` no recibe origen. Solo navega por el menú y nunca arma una URL, así que un parámetro sin uso no aporta nada. Si una tarea posterior lo necesita, se agrega con el mismo valor por defecto.
- **Cómo se conecta:** `global.ts` de cada proyecto de Vitest (`front-keycloak` y, desde T2, `entrega`) devuelve `preparar(ENTORNO)` como `globalSetup`. Vitest llama al `cerrar` que devuelve cuando terminan las pruebas.
- **Tests:**
  - `pruebas/panel/unitarias/entorno-real.test.ts`:
    - `crearEntorno` con otros puertos (`m2-entrega`, 38083/38080/38082) arma el origen, el realm y las variables, con los centinelas.
    - `describirFallaDocker` tapa un secreto del entorno, el centinela, las credenciales de una URL y un JWT, y nombra al proyecto.
    - `front-keycloak` conserva sus exportaciones, sus puertos y los 40 s.
  - `pruebas/panel/unitarias/diagnostico-docker-front.test.ts` (sin cambios) sigue en verde.
  - `npm run front:keycloak` pasó en verde el 2026-11-30 (4 archivos, 7 pruebas, 115 s) sin cambiar ningún `*.test.ts` de `pruebas/front-keycloak/`.
- **Para mirar con atención:**
  - Hizo falta `npm ci`: el `node_modules` local no tenía las dependencias de telemetría de #168 y `npm run build` fallaba en `src/telemetria.ts`. No se agregó ninguna dependencia, solo se instaló el lockfile.
  - `tsc` sobre todo el repo muestra errores viejos en `pruebas/ayudas/app.ts`, `calificaciones.test.ts` e `historial.test.ts`. Ninguno es de esta tarea y `npm run build` no compila esos archivos.

### T2 — Recorrido de `cliente1` de punta a punta · commit `120/T2`

- **Qué cambió:**
  - `pruebas/entrega/entorno.ts`: el entorno `m2-entrega` (38083/38080/38082, Keycloak propio con la vida del acceso del realm). Con `ENTREGA_KEYCLOAK=compartido` arma el de T7.
  - `pruebas/entrega/global.ts`: `preparar(ENTORNO)` como `globalSetup` del proyecto `entrega` (`vitest.config.ts`) y del script `npm run front:entrega` (`package.json`).
  - `pruebas/entrega/vigia.ts:vigilar` junta los errores de JavaScript, las violaciones de CSP (con un script de inicio que escucha `securitypolicyviolation`) y los pedidos a herramientas de evaluación (`/control/`, `/panel/m6/`, `/panel/demo/`).
  - `pruebas/entrega/vigia.ts:sinSecretos` comprueba que ni el texto, ni los atributos, ni los campos de la pantalla muestran un JWT o el valor de `m2_sesion`, y que la URL no lleva `code=`.
  - `pruebas/entrega/recorrido.test.ts`: una sola prueba que recorre con `cliente1` cada paso de la Lógica del plan, desde el primer perfil hasta el cierre de sesión. Cada paso espera la respuesta HTTP que dispara su botón (`pedido`) y compara el código.
  - **Hallazgo material, corregido acá:**
    - Al recargar en modo real, o al abrir una dirección en una pestaña nueva, `resolver` (`panel/cliente/src/rutas.ts`) redirigía a `#/ingresar` mientras la sesión todavía se consultaba. Con la sesión ya activa, el panel mandaba a Inicio, así que la pantalla pedida se perdía.
    - Esto rompía RNF-12.155.1 («Detalle técnico… se abre solo por su dirección») y el paso del plan «recargar la pantalla y ver el teléfono nuevo».
    - Ahora `resolver` acepta `'consultando'` y en ese caso no redirige. `AppReal` (`app-real.tsx`) se lo pasa mientras `estado.estado === 'cargando'`, y `usarRuta` admite ese valor.
  - `pruebas/unitarias/consistencia.test.ts` suma el séptimo proyecto (`entrega`) y su script.
- **Por qué así:**
  - Esperar la respuesta de cada operación hace que un fallo diga qué operación falló (por ejemplo, «actualizarCliente»), no solo qué texto faltó.
  - La prueba no usa `pagina.route` ni las herramientas de evaluación: todo pasa por el panel con la sesión real (RNF-07.120.1).
  - El hallazgo se corrigió en T2 y no en T6 porque bloqueaba el recorrido. Según RNF-15.120.3 es material (rompe un requisito aprobado y deja un paso del recorrido sin completar). T6 lo lista en la revisión por pantalla.
  - Se descartó cambiar la prueba para navegar en vez de recargar: el defecto seguía existiendo para quien recarga o abre un enlace.
- **Desvíos del plan:**
  - `sinSecretos(pagina, origen, donde)`, y no `(pagina, sesion)`: la cookie se lee del contexto del navegador.
  - Los selectores salen de la pantalla real:
    - `getByRole('textbox' | 'checkbox' | 'radio', { name, exact })`, como en `pruebas/panel/navegador/`, porque la etiqueta visible lleva el número y la ayuda.
    - El enlace «Editar <alias>» para encontrar una dirección, porque el alias aparece también en los nombres de sus botones.
  - El cierre de sesión pasa por la página de confirmación de Keycloak, como en `front-keycloak/sesion.test.ts`, y comprueba `?salida=completa`.
- **Cómo se conecta:**
  - `ingresar` de `pruebas/front-keycloak/navegador.ts` recibe el origen de `m2-entrega` (T1).
  - Los viajes salen de `idsDeEjemplo` (`panel/m6-simulado/ids.ts`), los mismos que precarga el M6 simulado por `M6_CLIENTES_PRECARGA`.
- **Tests:**
  - `pruebas/panel/unitarias/rutas.test.ts`: «mientras se consulta la sesión no redirige». Estaba en rojo antes de la corrección.
  - `npm run front:entrega` en verde el 2026-11-30 (1 archivo, 1 prueba, 59 s, con el panel recompilado). El proyecto `m2-entrega` quedó bajado y sin contenedores. Las dos corridas seguidas van en T3.
  - `vitest run --project unitarias`: 145 archivos y 5407 pruebas en verde.
- **Para mirar con atención:**
  - Si el inicio de sesión cae en «no disponible», la pantalla pedida todavía se pierde (redirige a `#/ingresar` y, al reintentar, va a Inicio). No rompe ningún requisito, así que queda como está.
  - La primera corrida tardó unos 120 s, casi todo en el arranque de Docker. La prueba en sí tarda unos 20 s.

### T3 — Recorrido entre roles y dos corridas seguidas · commit `120/T3`

- **Qué cambió:** `pruebas/entrega/recorrido.test.ts` sigue, en la misma prueba y después del cierre de sesión de `cliente1`, con el ida y vuelta entre roles de la Lógica del plan, en tres contextos:
  - `cliente2` completa su primer perfil (`201`).
  - `operador1` lo busca por UUID, ve «Cliente Prueba», lo bloquea desde el diálogo «Confirmar el bloqueo» (`201`) y ve «Bloqueo registrado.».
  - `cliente2` recarga Estado de cuenta y ve `BLOQUEADO` con el motivo «Bloqueo de la entrega».
  - `operador1` levanta el bloqueo desde el diálogo «Levantar el bloqueo», con motivo (`PATCH`, `200`), y el historial lo muestra `LEVANTADO`.
  - `cliente2` recarga y ve `ACTIVO`, sin bloqueos vigentes.
  - Al final, `vigilar` no encontró errores ni pedidos de evaluación en ninguno de los tres contextos, y `sinSecretos` pasó en cada pantalla.
- **Por qué así:**
  - El primer perfil pasa a `primerPerfil(pagina, usuario, telefono)`, que usan `cliente1` y `cliente2`. Si el usuario ya tenía perfil, falla con «<usuario> ya tenía perfil: el entorno no se limpió».
  - `verCuenta` recarga Estado de cuenta, que es lo que haría el cliente después de que actuó el operador. La recarga funciona gracias a la corrección de T2.
  - Los selectores del operador son los de `pruebas/front-keycloak/operador.test.ts` y `pruebas/panel/navegador/operador.test.ts`.
- **Cómo se conecta:** `operador1` usa el UUID que devuelve `ingresar(cliente2, …)` (`sesion.sub`). Las rutas de bloqueo y levantamiento se comparan contra ese UUID.
- **Tests:** `npm run front:entrega && npm run front:entrega`, en verde las dos veces, el 2026-11-30, sobre `77b1dfe` más los cambios de esta tarea:
  - primera corrida: 1 archivo, 1 prueba, 49,7 s;
  - segunda corrida: 1 archivo, 1 prueba, 49,6 s.

  La segunda volvió a encontrar «Completar perfil» para `cliente1` y `cliente2`, porque `preparar` borra los volúmenes (RNF-07.120.3). El proyecto `m2-entrega` quedó bajado y sin contenedores.
- **Para mirar con atención:** la prueba recorre todo en orden y en un solo `it`. Si falla un paso, los siguientes no corren, pero el mensaje dice qué operación falló (por ejemplo, «crearBloqueo», «levantarBloqueo» o «crearCliente de cliente2»).

### T4 — Capturas y medición de la app en modo real · commit `120/T4`

- **Qué cambió:**
  - El proyecto `capturas` de `vitest.config.ts` y el script `npm run panel:capturas`, con el entorno `m2-capturas` (38283/38280/38282, `pruebas/capturas/entorno.ts`). `global.ts` borra `panel/dist/capturas/` antes de levantar, así `revision.json` describe solo esa corrida.
  - `pruebas/capturas/capturar.ts:capturar(pagina, pantalla, origen)`:
    - corre `sinSecretos` y, en 4 anchos × 2 temas (con `data-tema`, como `medirEnAnchosYTemas`), espera dos cuadros y el fin de las animaciones;
    - guarda `<pantalla>-<ancho>-<tema>.png` de página completa, sin animaciones ni cursor;
    - suma a `revision.json` `desborde`, `controlesChicos`, `axeGraves` (serias o críticas, sin contraste) y `axeContraste` (cualquier impacto).

    `reportarRevision` escribe el resumen en `resumen.txt` y en la consola, porque Vitest no muestra la consola de una prueba que pasa.
  - `pruebas/capturas/app.test.ts`:
    - Prepara los datos con la sesión real, por la API del panel: un `fetch` desde la página, con la cookie y el Origin del panel, y una `Idempotency-Key` nueva en las altas.
      - `cliente1` tiene nombre y apellido de 100 caracteres, una dirección con alias de 50 y texto de 255, otra corta, todas las preferencias con observaciones de 255, y la calificación de su viaje completado con comentario de 500.
      - `operador1` bloquea a `cliente1` con un motivo de 500.
    - Captura las 11 pantallas de la Lógica del plan: ingresar, completar perfil (`cliente2`), inicio, perfil, direcciones, preferencias, historial, calificar (el completado de `cliente2`), calificaciones, estado de cuenta y operador (con `cliente1` consultado).
- **Por qué así:**
  - Las longitudes máximas son las de `logica/` y las de las pruebas de la 119 (`Bartolomeo`/`Montenegro` × 10): la revisión ve los textos más largos que M2 acepta, sin inventar otros.
  - Un hallazgo de medición no hace fallar la corrida (RNF-15.120.2). T6 decide qué es material. `sinSecretos` sí la hace fallar (RNF-19.120.1).
  - `copiarJuego()` también está en `capturar.ts`, pero solo copia una corrida completa (las 120 de T5). Con las 88 de T4 deja `docs/capturas/` como estaba, y lo avisa.
- **Cómo se conecta:**
  - Usa `ingresar` de `front-keycloak` (T1), `sinSecretos` de `entrega/vigia.ts` (T2) y las medidas de `pruebas/panel/ayudas/navegador.ts`.
  - Como el perfil de `cliente1` se crea por la API, la página se recarga antes de recorrer sus pantallas para que la puerta del primer perfil lo vea. Eso depende de la corrección de T2.
- **Tests:** `npm run panel:capturas` en verde el 2026-11-30, sobre `68334ab` más esta tarea:
  - 1 prueba, 85 s, 88 PNG en `panel/dist/capturas/`;
  - `resumen.txt`: «88 capturas, 0 con algún hallazgo de medición»;
  - el proyecto `m2-capturas` quedó bajado y sin contenedores.

  `consistencia.test.ts` suma el octavo proyecto y el script.
- **Para mirar con atención (para T6):**
  - En las capturas de página completa, la barra fija del último pedido («GET /api/v1/… 200 · Ver pedidos») queda a la altura de la ventana y tapa una franja del contenido. Es un efecto de la captura de página completa: en la pantalla real, la barra queda abajo y el contenido se desplaza detrás.
  - El nombre de 100 caracteres se recorta con «…» en el encabezado y en «Cliente consultado». La spec 155 lo decidió así (RF-2.6.155.1, el texto completo queda para los lectores de pantalla) y el diálogo de bloqueo lo muestra entero.

### T5 — Capturas de evaluación y juego commiteado · commit `120/T5`

- **Qué cambió:**
  - `pruebas/capturas/evaluacion.test.ts` captura y mide las cuatro herramientas de evaluación en el modo de desarrollo, como `rediseno.test.ts`: `levantarPanelConM2` y `prepararCliente`.
    - Otro módulo, con el rol SERVICIO y el cliente consultado.
    - Detalle técnico, M6 simulado y Demostración, con el cliente de la sesión.
  - El proyecto `capturas` suma `pruebas/ayudas/global.ts` (la base de Testcontainers de `navegador`) a su `globalSetup`.
  - `global.ts` llama a `copiarJuego()` al terminar el proyecto: con la corrida completa, borra los PNG de `docs/capturas/` y copia los de 360 y 1280 px en los dos temas.
  - `asentar` (`capturar.ts`) espera las animaciones finitas, como mucho 2 s.
- **Por qué así:**
  - Las herramientas de evaluación no existen en el modo real (RNF-12.155.1), así que se capturan en el modo de desarrollo, con M2 de verdad.
  - Borrar y copiar hace que una segunda corrida deje los mismos 60 nombres sin sumar archivos.
  - El tope de 2 s: en Detalle técnico, en oscuro a 768 px, queda una animación finita cuyo `finished` no llega nunca (probablemente la transición del menú, que cambia de forma a ese ancho). La corrida se colgaba hasta el tiempo máximo de la prueba. Lo encontré con un registro temporal de cada paso, que después saqué.
- **Las 15 pantallas, con su cantidad:**

  | Modo | Pantallas | Capturas |
  |---|---|---|
  | Real (`app.test.ts`) | ingresar, completar-perfil, inicio, perfil, direcciones, preferencias, historial, calificar, calificaciones, estado-cuenta, operador | 11 × 4 anchos × 2 temas = 88 |
  | Desarrollo (`evaluacion.test.ts`) | otro-modulo, detalle-tecnico, m6-simulado, demostracion | 4 × 4 × 2 = 32 |
  | **Total en `panel/dist/capturas/`** | 15 | **120**, más `revision.json` (120 entradas) y `resumen.txt` |
  | **Juego en `docs/capturas/`** | 15 × 2 anchos (360 y 1280) × 2 temas | **60** (7,4 MB) |
- **Tests:** `npm run panel:capturas`, dos veces seguidas, el 2026-11-30, sobre `9e3c3e1` más esta tarea:
  - primera corrida: 2 archivos, 2 pruebas, 104 s, 60 capturas copiadas;
  - segunda corrida: 2 archivos, 2 pruebas, 99 s, 60 capturas copiadas.

  En las dos, `resumen.txt` dio «120 capturas, 0 con algún hallazgo de medición», y la segunda dejó en `docs/capturas/` los mismos 60 nombres, con la hora nueva. Los proyectos quedaron bajados.
- **Para mirar con atención:**
  - Los PNG cambian un poco de una corrida a otra, por las fechas y los identificadores que muestra la pantalla. El juego es evidencia, no una referencia para comparar píxel a píxel.
  - Se agrega con `git add docs/capturas`, nunca `git add docs`.

### T6 — Revisión por pantalla y hallazgos materiales · commit `120/T6`

- **Qué cambió:**
  - `pruebas/capturas/capturar.ts`: cada captura agranda la ventana hasta el alto de la página y saca la ventana, no la página completa. Así la barra fija del último pedido queda al pie, como la ve quien llegó al final, y deja de tapar una franja del contenido, que justo podía esconder un texto cortado.
  - `pruebas/capturas/app.test.ts`: Completar perfil, la única pantalla que ninguna prueba recorría con el teclado, pasa por `recorrerConTeclado`. Pasó: todos los controles alcanzados y con foco visible.
  - `docs/capturas/`: el juego, regenerado con la captura nueva.
- **Fuentes de la tabla:**
  - `revision.json` es la corrida de `npm run panel:capturas` de esta tarea: 120 entradas, sin desborde, sin controles de menos de 44 px, sin violaciones serias o críticas de axe y sin violaciones de contraste.
  - «base» es `pruebas/panel/navegador/base.test.ts`, el caso «$nombre: sin desborde, controles de 44 px, teclado y axe» con `recorrerConTeclado`.
  - «estados» es `pruebas/panel/navegador/estados.test.ts`, con el nombre del caso.
  - «a mano» es lo que revisé en las capturas de 360 y 1280 px.

| Pantalla | Teclado y foco | Axe | Contraste | Textos máximos | Estados | Hallazgos | Destino |
|---|---|---|---|---|---|---|---|
| Ingresar | base «ingresar» (desarrollo). Modo real: `front-keycloak/sesion.test.ts`, foco en «Iniciar sesión con Keycloak» y Enter | `revision.json`: 0 en 8 | `revision.json`: 0 en 8 | estados «ingresar con nombre recordado de 100 caracteres» | estados «ingresar: error y recuperación sin duplicar». Real: `sesion.test.ts`, el cierre confirmado en Keycloak | — | — |
| Completar perfil | `capturas/app.test.ts`, `recorrerConTeclado` (nuevo en T6) | 0 en 8 | 0 en 8 | Formulario vacío. Los máximos de los campos, en estados «los campos con el valor máximo en #/perfil» | estados «con M2 detenido, «Reintentar» crea al cliente una sola vez y entra a Inicio». `integracion/primer-perfil.test.ts` «dos pestañas crean un solo perfil y recuperan 409». La guardia, en `completar` de `front-keycloak/navegador.ts` | — | — |
| Inicio | base «inicio» | 0 en 8 | 0 en 8 | A mano: el nombre de 100 caracteres se recorta con «…» en el saludo, como decidió la 119 (`inicio.test.ts` «… un nombre de 100 caracteres, que el título recorta y se lee entero») | `inicio.test.ts`: «con M6 caído solo los viajes avisan…» y «si el estado de cuenta no llega, solo la franja muestra el error…» | — | — |
| Mi perfil | base «perfil» | 0 en 8 | 0 en 8 | A mano: 100 + 100 caracteres en los campos, enteros al desplazarse. estados «los campos con el valor máximo en #/perfil» | estados «al cargar cada pantalla: perfil» y los tres de «perfil: espera, confirmación, cancelación, error y recuperación». `guardia.test.ts` | — | — |
| Direcciones | base «direcciones» y «direcciones/{direccionId}» | 0 en 8 | 0 en 8 | A mano: alias de 50 y texto de 255, enteros a 360 px. estados «direcciones con dirección de 255 caracteres» | estados «direcciones: confirmación, cancelación y rechazo» (4 casos) y «al cargar…» | — | — |
| Preferencias | base «preferencias» | 0 en 8 | 0 en 8 | A mano: las nueve opciones marcadas y observaciones de 255 en el área de texto, con su contador | estados «guardar: «Guardando…» deshabilitado y después «Preferencias guardadas.»» y «al cargar…» | — | — |
| Historial | base «historial» | 0 en 8 | 0 en 8 | Sin textos libres: identificadores de viaje, que hacen salto de línea | estados «al cargar…: historial». `integracion/pantalla-historial.test.ts` «M2 responde 503 con los segundos de Retry-After…» | — | — |
| Calificar | base «calificar/{viajeId}» | 0 en 8 | 0 en 8 | Formulario vacío. El comentario de 500 se ve en Calificaciones | estados «calificar: rechazo, doble clic, error y recuperación» (4 casos) | — | — |
| Calificaciones | base «calificaciones» y «calificaciones/{calificacionId}» | 0 en 8 | 0 en 8 | A mano: comentario de 500, entero a 360 px. estados «calificaciones con comentario de 500 caracteres» | estados «al cargar…: calificaciones» y «…/{calificacionId}» | — | — |
| Estado de cuenta | base «estado-cuenta» | 0 en 8 | 0 en 8 | A mano: motivo de 500, entero a 360 px. estados «estado-cuenta con motivo de 500 caracteres» | estados «al cargar…: estado-cuenta». `composicion-cuenta.test.ts` | — | — |
| Operador | base «operador». Foco de los diálogos en `navegador/operador.test.ts` (8 casos) y `front-keycloak/operador.test.ts` | 0 en 8 | 0 en 8 | A mano: nombre de 100 + 100 recortado en «Cliente consultado» y entero en el diálogo (decisión de la 155), y motivos de 500 enteros. `operador.test.ts` «el diálogo muestra el nombre completo…» | `navegador/operador.test.ts` (alta incierta, 4xx, 400 y 409 al levantar, guardia) | — | — |
| Otro módulo | base «otro-modulo» | 0 en 8 | 0 en 8 | Motivo corto (el de `prepararCliente`). El de 500 se ve en Estado de cuenta, con la misma `FichaDeCuenta` | estados «al cargar…: otro-modulo». `integracion/pantalla-otro-modulo.test.ts` (404 y 403) | — | — |
| Detalle técnico | base «detalle-tecnico» | 0 en 8 | 0 en 8 | Sin textos del cliente | `integracion/pantalla-detalle-tecnico.test.ts` (rechazo con su código, sin JWT) | Una animación finita no termina en oscuro a 768 px (T5) | [#183](https://github.com/FRRe-DS/2026-17-TPI/issues/183) |
| M6 simulado | base «m6-simulado» | 0 en 8 | 0 en 8 | Sin textos del cliente | `integracion/pantalla-m6-simulado.test.ts` (normal, lento y caído, y vuelta a normal) | — | — |
| Demostración | base «demostracion». `demostracion.test.ts` «llega a «Ejecutar todo», lo acciona con Enter…» | 0 en 8 | 0 en 8 | Sin textos del cliente | `demostracion.test.ts` (doble clic, deshabilitados con su motivo, apagar y encender) | — | — |

- **Hallazgos:**
  - **Material, corregido en T2 con su prueba:** en el modo real, recargar o abrir una dirección perdía la pantalla y llevaba a Inicio. Rompía RNF-12.155.1 y el paso de recarga del recorrido. Lo cubren `rutas.test.ts` («mientras se consulta la sesión no redirige») y `recorrido.test.ts`, que recarga Mi perfil, Preferencias y Estado de cuenta.
  - **[#183](https://github.com/FRRe-DS/2026-17-TPI/issues/183):** en Detalle técnico, en oscuro a 768 px, queda una animación finita cuyo `finished` no llega nunca. No se ve en pantalla, pero dejaba colgada la espera de las capturas. Hay que ver si es una transición del menú que queda pausada.
  - **[#182](https://github.com/FRRe-DS/2026-17-TPI/issues/182):** si el inicio de sesión real queda en «no disponible», la pantalla pedida se pierde. Redirige a `#/ingresar` y, al reintentar, va a Inicio. No rompe ningún requisito.
  - **Ninguno de esta lista, sin destino:**
    - El nombre largo recortado en el encabezado, el saludo y «Cliente consultado» lo decidieron las specs 119 y 155, y se lee entero en Mi perfil y en el diálogo.
    - El formato `mm/dd/yyyy` de los campos de fecha lo pone Chrome, no el panel.
    - La barra que tapaba contenido era de la captura de página completa, y se corrigió en las pruebas.
- **Por qué así:** los hallazgos se clasificaron con la lista de RNF-15.120.3. Fuera del de T2, ninguno es material: no hay violaciones de axe ni de contraste, no hay desborde, no hay controles chicos, ningún texto queda sin forma de leerlo entero y todos los recorridos se completan. Los dos no materiales quedaron en #182 y #183, abiertos el 2026-11-30 con el acuerdo del responsable.
- **Tests (puertas de T6, el 2026-11-30):**
  - `npm run panel:capturas`: 2 archivos, 2 pruebas, 112 s, «120 capturas, 0 con algún hallazgo de medición», 60 copiadas.
  - `npm run panel:navegador`: 12 archivos, 322 pruebas, 161 s.
  - `npm run front:keycloak`: 4 archivos, 7 pruebas, 167 s.

  Todas corrieron sobre `f0c4d9e` más esta tarea, y los tres entornos quedaron bajados.

### T7 — Recorrido con el Keycloak compartido · commit `120/T7`

- **Qué cambió:**
  - `pruebas/entorno-real/preparar.ts:overrideCompartido` arma el override de Integraciones del plan:
    - la imagen `IMAGEN_KEYCLOAK_COMPARTIDO`, con `command`, `volumes` y `depends_on` vaciados (`!reset`), porque la imagen ya hace `start-dev --import-realm` con su realm;
    - `environment: !override` con `KC_HOSTNAME=localhost`, `KC_HOSTNAME_PORT=<puerto del entorno>`, HTTP, salud y la administración de desarrollo;
    - el healthcheck en `/health/ready` del 8080, porque la 23 no tiene el puerto 9000.
  - `pruebas/entrega/global.ts`: con `compartido`, antes de levantar comprueba que 8083 esté libre y hace `docker pull` de la imagen. Si algo falla, corta con «No ejecutada: …» y el motivo.
  - `npm run front:entrega:compartido` carga `ENTREGA_KEYCLOAK=compartido` desde `pruebas/entrega/compartido.env` con `node --env-file`, así funciona igual en Windows y sin dependencias nuevas.
- **Por qué así:**
  - El realm de la imagen tiene el mismo `m2-front` (público, PKCE S256) y los mismos usuarios, con los mismos identificadores. Lo comparé extrayendo su JSON de la imagen. Pero su `m2-front` solo vuelve a `localhost:8083`, así que el entorno `m2-entrega-compartido` publica el panel en 8083.
  - El servicio `keycloak-bd` igual arranca, porque está en el perfil, aunque el Keycloak compartido no lo usa. No molesta.
- **Tests:**
  - `pruebas/panel/unitarias/entorno-real.test.ts`, «overrideCompartido» (2 casos): imagen, `!reset`, sin montar el realm, emisor `localhost:38180` y `/health/ready` en el 8080.
  - `consistencia.test.ts`: el script y el `.env`.
- **Verificación externa (RNF-07.120.5): aprobada.**

  | Fecha | Commit | Imagen | Resultado |
  |---|---|---|---|
  | 2026-11-30 | `9d174ec` más esta tarea | `ghcr.io/lucasbarbagallo/2026-tpi-m1/keycloak@sha256:ef1f7adfa90cbb735f4d0a0b512f88a381518c542d68a51359c6de62cc36f59d` (Keycloak 23.0.6, creada el 2026-11-30 19:22 UTC) | Aprobada: `npm run front:entrega:compartido` en verde, 1 prueba, 38 s |

  Corrió dos veces. La segunda (36 s) registró con `docker events` que los contenedores eran de `m2-entrega-compartido` y que `keycloak` usaba la imagen del consorcio. El proyecto quedó bajado.
- **Para mirar con atención:**
  - La imagen es `:latest` y M1 la actualiza: el mismo día pasó de `sha256:4dd73c71…` (14:09 UTC) a `sha256:ef1f7adf…` (19:22 UTC). El digest de la tabla es el que se probó.
  - Si M1 cambia el realm (por ejemplo, la vuelta de `m2-front` o las contraseñas de los usuarios de ejemplo), esta verificación puede pasar a «fallida» sin que cambie nada de M2.

### T8 — Azure e imágenes del commit verificado · commit `120/T8`

- **Imágenes del commit (RNF-04.120.1): aprobada.**

  | Fecha | Commit | Comando | Resultado |
  |---|---|---|---|
  | 2026-11-30 | `bd2fec5` | `M2_PUERTO=48082 PANEL_PUERTO=48083 PANEL_PUERTO_BD=45433 M6_PUERTO_CONTROL=43007 M6_REAL_PUERTO=43016 KEYCLOAK_PUERTO=48080 docker compose -p m2-entrega-imagenes --profile panel up -d --build --wait` | Los 6 servicios sanos: `m2-clientes:0.1.0`, `m2-panel:0.1.0`, `m2-m6-simulado:0.1.0`, `m2-puente-bd:0.1.0`, `postgres:18.6` y `redis:8.6.8-alpine` |
  | 2026-11-30 | `bd2fec5` | `node scripts/panel-humo.mjs --panel http://localhost:48083` | 6 de 6 comprobaciones aprobadas |
  | 2026-11-30 | `bd2fec5` | `docker compose -p m2-entrega-imagenes down -v` | Bajado. `docker compose ls` muestra lo mismo que antes (solo un proyecto ajeno a este repositorio) |

- **Lista de control de Azure (RNF-12.120.1, RNF-18.120.1):** 2026-11-30, 22:37 UTC. Panel `https://m2-panel.politemoss-047e935c.brazilsouth.azurecontainerapps.io`, M2 `https://m2-api.politemoss-047e935c.brazilsouth.azurecontainerapps.io`.

  | Ítem | Resultado | Observado |
  |---|---|---|
  | 1. Etiqueta `sha-` de la revisión activa contra el commit verificado | «No ejecutada» | Acá no hay `az`, y quien despliega (#161) todavía no leyó la revisión activa. Como referencia, que no prueba qué corre: la última corrida exitosa de `desplegar.yml` es de `9454bf9` (2026-11-30 18:00 UTC, manual), y las siguientes salieron `skipped`. Este commit no está en `main`, así que no puede estar desplegado. Hay que desplegar después del merge y pedir la etiqueta activa para compararla |
  | 2. Solo HTTPS | Aprobado | `http://` del panel y de M2 responde `301` a `https://`. `https://…/salud-panel` y `https://…/health` dan `200` |
  | 3. Inicio de sesión con `cliente1` | «No ejecutada» | La contraseña privada de `cliente1` la tiene Lautaro y no se usa desde las pruebas ni se escribe en ningún archivo (RNF-19.120.1). Queda para una verificación a mano. Sin sesión, `/auth/sesion` da `401`, y `/panel/config` dice `modoAuth: oidc` y `m6Simulado: false` |
  | 4. Recorrido principal del cliente | «No ejecutada» | Depende del ítem 3. Con `m6Simulado: false`, el historial viene del M6 real: si sale vacío, se anota «estado vacío del M6 real» |
  | 5. Nada expuesto | Aprobado en lo que se puede ver sin sesión | El 5432 del panel y de M2 no responde desde afuera. `/control/estado` da `404` en el panel y en M2, y `/panel/demo/estado` da `404`. Que `#/otro-modulo`, `#/m6-simulado` y `#/demostracion` digan «Acceso no permitido» necesita la sesión del ítem 3 («no ejecutada»), y en local lo cubren `front-keycloak/operador.test.ts` y RNF-12.155.1 |

  Ningún token, cookie ni contraseña está en esta guía. Las «no ejecutada» no bloquean el cierre (RNF-07.120.6), pero se completan cuando estén la etiqueta activa y la verificación a mano.

### T9 — Guía de uso, README y Visión general · commit `120/T9`

- **Qué se hizo.**
  - `docs/guia-de-uso.md`, escrita para quien evalúa, con las diez secciones del plan: qué es, entrar en local, en Azure y con el Keycloak compartido, usuarios de ejemplo, tareas del cliente, tareas del operador, espacio de evaluación, fallas recuperables y capturas.
  - En el `README.md`, el primer párrafo del frontend enlaza la guía de uso y ya no dice que #119 y #120 siguen por separado. «El panel» enlaza la guía de uso, esta guía y `docs/capturas/`, y nombra `front:entrega` y `panel:capturas`. La tabla de pruebas suma los dos comandos.
  - El borrador de la Visión general de esta guía.
- **Por qué así.**
  - La guía de uso no copia las contraseñas de desarrollo: enlaza la sección de `docs/probar-m2.md` que las explica. Para Azure dice que la contraseña se pide al grupo por un canal privado (RNF-19.120.1).
  - Para el Keycloak compartido nombra `npm run front:entrega:compartido` y la condición del puerto 8083. Cuando #174 llegó a `main`, después de la validación, la sección 4 pasó a enlazar el apartado de `docs/probar-m2.md` y el ADR 080 que agregó ese fix.
  - Cada texto de la interfaz que cita la guía (botones, títulos y avisos de las fallas) se buscó en `panel/cliente/src/` antes de escribirlo. En la Visión general, el camino del pedido sale de `panel/servidor/auth/`, `proxy.ts` y del contrato (`/api/v1/clientes/{clienteId}/viajes`).
- **Verificación.** Los enlaces relativos de la guía de uso, del README y de la Visión general apuntan a archivos que existen. Ninguno de los tres archivos tiene un token ni una contraseña. `node scripts/spec-check.mjs` en verde.

### T10 — Documentos de diseño y registro de puertas · commit `120/T10`

- **Qué se hizo.**
  - Se corrió `/impeccable document` sobre `panel/` en modo de refresco: `DESIGN.md` ya describía bordó y marfil y el espacio de evaluación de la 155. Se revisó contra el código con un script que compara cada color del frontmatter con `cliente/src/estilos/variables.css` y cada valor oscuro de la prosa con el bloque `[data-tema='oscuro']`: los 39 colores, en los dos modos, coinciden. También coinciden los espacios, los radios y las sombras.
  - Ese repaso encontró dos diferencias, y se corrigieron en `DESIGN.md`:
    - los botones tienen 18 px a los costados y no 16 (`boton-accion.module.css`);
    - la sección actual del menú es la pastilla rosada (`lateral-activo`), no la «pestaña blanca» de antes de la 119.
  - El frontmatter suma `boton-peligro`, `boton-peligro-hover` y `campo-texto`, que existen en el código y que el sidecar dibuja.
  - `panel/.impeccable/design.json` se regeneró desde `DESIGN.md` (esquema 2). Trae:
    - los 39 colores con su rampa OKLCH;
    - las sombras, el movimiento y los cortes de 600 y 960 px;
    - diez componentes con su HTML y su CSS sobre las variables del panel;
    - la narrativa copiada sin cambios: estrella polar, reglas y lo que se hace y lo que no.
    Antes describía «Verde ciudad».
  - `panel/PRODUCT.md` describe los dos modos (el de desarrollo, con el espacio de evaluación en grafito, y el real, en local y en Azure), las quince pantallas y la identidad del operador: la misma app y la misma identidad bordó y marfil que el cliente. Ya no dice «nunca en la nube».
  - En `panel/.impeccable/surfaces/`, los briefs `cliente-app-real.md`, `operador.md` y `evaluacion.md` reemplazan a `cliente-src-app-tsx.md`, con el formato de ese brief (`Scope`, `Direction contract`, `Unresolved`). `impeccable surface-brief list` lee los tres, y todos sus destinos existen.
- **Por qué así.**
  - Refrescar y no reescribir, porque el lenguaje de `DESIGN.md` (estrella polar, reglas) ya estaba acordado en la 119 y en la 155, y la spec pide que describa lo implementado.
  - `/impeccable doctor` solo avisa que falta `buildPath`, una elección que aplica a portadas con generación de imágenes. Este proyecto no las tiene, así que no se registra.
  - Los dos hallazgos no materiales de T6 (#182 y #183) quedan en `Unresolved` de su brief.
- **Registro de puertas** (RNF-07.120.7). Las de esta tarea corrieron el 2026-11-30 sobre `92db54b` más los cambios de T10, que no tocan código. Las demás son las últimas corridas de cada tarea. `120/V` las vuelve a correr sobre el commit final y actualiza esta tabla.

  | Puerta | Comando | Aprobados / fallidos | Fecha | Commit |
  |---|---|---|---|---|
  | Build | `npm run build` | Compila, 0 errores | 2026-11-30 | `92db54b` + T10 |
  | Lint | `npm run lint` | 0 errores, 0 avisos | 2026-11-30 | `92db54b` + T10 |
  | Unitarias e integración | `npm test` | 190 archivos y 6360 pruebas aprobadas, 0 fallidas (153 s) | 2026-11-30 | `92db54b` + T10 |
  | Navegador | `npm run panel:navegador` | 12 archivos y 322 pruebas aprobadas, 0 fallidas (161 s) | 2026-11-30 | `68334ab` + T6 (`9d174ec`) |
  | Modo real | `npm run front:entrega` | 1 archivo y 1 prueba aprobada, dos corridas seguidas | 2026-11-30 | `77b1dfe` + T3 (`68334ab`) |
  | Capturas | `npm run panel:capturas` | 2 archivos y 2 pruebas aprobadas; 120 capturas, 0 con hallazgos de medición | 2026-11-30 | `68334ab` + T6 (`9d174ec`) |
  | Keycloak con M2 | `npm run front:keycloak` | 4 archivos y 7 pruebas aprobadas, 0 fallidas (167 s) | 2026-11-30 | `68334ab` + T6 (`9d174ec`) |
  | Imágenes con humo | `docker compose … up -d --build --wait` y `node scripts/panel-humo.mjs` | 6 de 6 comprobaciones aprobadas | 2026-11-30 | `bd2fec5` |
  | Contrato | `npx --yes @redocly/cli@2.62.1 lint contrato/openapi.yml` y `npm run contrato:test` | Contrato válido (3 avisos). 3613 casos aprobados, 0 fallidos, 28 salteados; 20 de 20 operaciones | 2026-11-30 | `92db54b` + T10 |
  | Specs | `node scripts/spec-check.mjs --rama impl/120-entrega-frontend --base origin/main` | OK, 17 specs (avisos de tamaño de 081, 083 y 125, viejos) | 2026-11-30 | `92db54b` + T10 |

  Verificaciones externas, aparte:
  - Keycloak compartido (T7, RNF-07.120.5): aprobada.
  - Imágenes del commit (T8, RNF-04.120.1): aprobada.
  - Azure (T8, RNF-07.120.6):
    - ítem 2, solo HTTPS: aprobado;
    - ítem 5, nada expuesto: aprobado en lo que se ve sin sesión;
    - ítem 1, la etiqueta `sha-` de la revisión activa: «no ejecutada», hasta que quien despliega la lea;
    - ítems 3 y 4: «no ejecutada», porque piden la contraseña privada de `cliente1` y se verifican a mano.

### Validación · commit `120/V`

- **Puertas sobre el commit final** (`1acd416`, el 2026-11-30; `120/V` solo cambia documentos):

  | Puerta | Comando | Aprobados / fallidos | Duración |
  |---|---|---|---|
  | Build | `npm run build` | Compila, 0 errores | 4 s |
  | Lint | `npm run lint` | 0 errores, 0 avisos | 6 s |
  | Unitarias e integración | `npm test` | 190 archivos y 6360 pruebas aprobadas, 0 fallidas | 155 s |
  | Navegador | `npm run panel:navegador` | Primera corrida: 11 archivos aprobados y 1 fallido (`guardia.test.ts`, 13 pruebas salteadas), porque `listen EADDRINUSE 127.0.0.1:39821` al levantar su panel: el puerto que eligió `puertoLibre` (`pruebas/panel/ayudas/panel-con-m2.ts`) lo tomó otro proceso antes. Ninguna prueba falló. Segunda corrida: 12 archivos y 322 pruebas aprobadas, 0 fallidas | 159 s y 159 s |
  | Modo real con Keycloak | `npm run front:entrega` | 1 archivo y 1 prueba aprobada | 51 s |
  | Keycloak con M2 | `npm run front:keycloak` | 4 archivos y 7 pruebas aprobadas, 0 fallidas | 104 s |
  | Imágenes con humo | `docker compose -p m2-entrega-imagenes --profile panel up -d --build --wait` (puertos 48xxx), `node scripts/panel-humo.mjs --panel http://localhost:48083` y `down -v` | 6 de 6 comprobaciones aprobadas | 16 s |
  | Contrato | `npx --yes @redocly/cli@2.62.1 lint contrato/openapi.yml` y `npm run contrato:test` | Contrato válido (3 avisos). 3566 casos aprobados, 0 fallidos, 28 salteados; 20 de 20 operaciones | 85 s |
  | Specs | `node scripts/spec-check.mjs --rama impl/120-entrega-frontend --base origin/main` | OK, 17 specs | 0 s |

  Verificaciones externas: Keycloak compartido aprobada (T7), imágenes del commit aprobada (T8) y Azure según T8. Todos los entornos quedaron bajados: `docker compose ls` muestra solo el proyecto ajeno de siempre.
- **Criterios de finalización:**
  - El recorrido pasó dos veces seguidas en T3, una en T7 contra el Keycloak compartido y una más acá.
  - Las imágenes levantan y pasan el humo.
  - Las pruebas de modo real y de desarrollo siguen en verde sin cambiar sus datos de prueba.
  - `docs/capturas/` tiene las 60 imágenes, sin datos sensibles (`sinSecretos` en cada captura).
  - La revisión por pantalla está hecha. El hallazgo material está corregido con su prueba y los no materiales están en #182 y #183.
  - Las verificaciones externas están registradas.
  - Los documentos están actualizados.
- **Fuera de alcance:** `git diff origin/main...HEAD` toca solo `panel/` (el hallazgo de T2 y los documentos de diseño), `pruebas/`, `docs/`, `README.md`, `package.json`, `vitest.config.ts` y esta spec. No toca `contrato/`, `src/` ni `migraciones/`.
- **Pendiente sin issue:** la carrera de `puertoLibre` que hizo fallar la primera corrida de navegador. Ya estaba anotada antes de esta spec. Es candidata a un `fix/`.

### Revisión de la PR #184 · commit `120/V`

- **Qué se hizo:** se atendieron los hilos de Codacy en la PR.
  - `pruebas/entorno-real/entorno.ts`: `describirFallaDocker` devuelve tal cual el mensaje de un `FalloEntornoReal`. `ENTORNO.docker` ya lanza ese error con el diagnóstico limpio, y `pruebas/entrega/global.ts` lo volvía a describir: como no tiene `stderr`, el motivo del `docker pull` fallido se perdía y quedaba «Sin salida de error de Docker.».
  - Prueba nueva en `pruebas/panel/unitarias/entorno-real.test.ts`: primero en rojo (`FalloEntornoReal is not a constructor`), después en verde.
  - Formato Markdown: la URL del README entre `<>`, `<alias>` como código en la guía de uso y líneas en blanco alrededor de títulos y listas en esta guía.
- **Lo que no se cambió:**
  - `front:entrega:compartido` y `--env-file`: Node no pisa una variable que ya existe, así que con `ENTREGA_KEYCLOAK=local` exportado en la terminal el script no fuerza el modo compartido. Arreglarlo sin dependencias nuevas obliga a reescribir el script. Se contesta en el hilo.
  - La clave de administración en `pruebas/entorno-real/preparar.ts` es la de un Keycloak descartable de la prueba, el mismo valor de desarrollo que usa `docker-compose.yml` por defecto (RNF-06.8). Se contesta en el hilo.
  - La cuenta con CLIENTE y OPERADOR que recarga en `#/operador` ve «Acceso no permitido». Ya pasaba en `main`: va en #187.
