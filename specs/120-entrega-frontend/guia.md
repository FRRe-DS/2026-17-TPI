# Guía — Spec 120 Entrega integral del frontend

## Visión general
Se escribe al validar (`120/V`).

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
