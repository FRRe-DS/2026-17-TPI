# Plan — Spec 120 Entrega y validación integral del frontend

## Resumen
No cambian M2, su contrato, su base ni las pantallas, salvo para corregir un hallazgo material (RNF-15.120.3). No se agregan paquetes npm: alcanzan `playwright-core`, `axe-core` y `vitest`. El trabajo es de pruebas, evidencia y documentación:

1. **Entorno real parametrizable.** Lo que hoy levanta el proyecto `front-keycloak` (Keycloak, M2 en `jwks`, M6 simulado precargado y el panel en su imagen, con `docker-compose.front.yml`) pasa a una función con nombre de proyecto, puertos y Keycloak (`propio` o `compartido`). `front-keycloak` la usa con sus valores de hoy, así que ni sus datos ni sus puertos cambian (RNF-07.120.4).
2. **Recorrido de entrega.** Es un proyecto de Vitest nuevo, `entrega` (`npm run front:entrega`), con su propio entorno (`m2-entrega`) que arranca de cero en cada corrida. Una sola prueba recorre `cliente1` de punta a punta y después el ida y vuelta entre `operador1` y `cliente2` (RNF-07.120.1 a 3).
3. **Capturas.** Es otro proyecto, `capturas` (`npm run panel:capturas`). Saca las pantallas de la app y del operador en el modo real y las del espacio de evaluación en el modo de desarrollo, en cuatro anchos y dos temas. Mide cada pantalla (axe, desplazamiento, objetivos de 44 px) y copia a `docs/capturas/` el juego de 360 y 1280 (RNF-15.120.1, RNF-15.120.2).
4. **Verificaciones externas.** Son una corrida del recorrido con la imagen del Keycloak compartido (`npm run front:entrega:compartido`, RNF-07.120.5) y una lista de control manual para Azure (RNF-12.120.1, RNF-18.120.1). Las dos se registran en la guía y pueden quedar «no ejecutada» (RNF-07.120.6) o «fallida» con su issue (RNF-07.120.8).
5. **Documentación.** Son `docs/guia-de-uso.md`, la sección «El panel» del `README.md`, `PRODUCT.md`, `DESIGN.md`, el sidecar y los briefs de Impeccable, y la Visión general de la guía (RNF-20.120.1 a 3).

## Estructura
| Archivo | Qué hace | Requisitos |
|---|---|---|
| `pruebas/entorno-real/entorno.ts` (nuevo, sale de `pruebas/front-keycloak/entorno.ts`) | `crearEntorno({ proyecto, puertos: { panel, keycloak, m2 }, keycloak: 'propio' \| 'compartido', vidaDelAccesoS? })` devuelve `{ origen, realm, env, compose, docker, preparar }`. `describirFallaDocker` queda igual: tapa secretos con los valores de ese entorno | RNF-07.120.3, RNF-07.120.4, RNF-19.120.1 |
| `pruebas/entorno-real/preparar.ts` (nuevo, sale de `pruebas/front-keycloak/global.ts`) | `preparar(entorno)` copia el realm a una carpeta temporal, ajusta `redirectUris`, `webOrigins` y `post.logout.redirect.uris` de `m2-front` al origen del entorno, aplica `vidaDelAccesoS` si se pasó, escribe el override de compose y hace `down -v`, `up -d --build --wait`. Devuelve el `cerrar` (`down -v` y borrar la carpeta). Con `compartido`, el override es el de Integraciones y no se monta ningún realm | RNF-07.120.3, RNF-07.120.5 |
| `pruebas/front-keycloak/entorno.ts`, `global.ts` | Pasan a ser `crearEntorno({ proyecto: 'm2-front-keycloak', puertos: 28083/28080/28082, keycloak: 'propio', vidaDelAccesoS: 40 })` y `preparar` de ese entorno. Siguen exportando `PROYECTO`, `ORIGEN`, `REALM`, `compose`, `docker` y `envFront`, así que las pruebas de `front-keycloak` no cambian | RNF-07.120.4 |
| `pruebas/front-keycloak/navegador.ts` | `ingresar(pagina, nombre, origen = ORIGEN)` y `completar` reciben el origen. Sin esa opción hacen lo de hoy | RNF-07.120.4 |
| `pruebas/entrega/entorno.ts` (nuevo) | El entorno `m2-entrega` (panel 38083, Keycloak 38080, M2 38082, Keycloak `propio`, vida del acceso del realm) o, con `ENTREGA_KEYCLOAK=compartido`, el entorno `m2-entrega-compartido` (panel 8083, Keycloak 38180, M2 38182) | RNF-07.120.3, RNF-07.120.5 |
| `pruebas/entrega/global.ts` (nuevo) | `preparar` del entorno elegido. Con `compartido`, antes comprueba que el puerto 8083 esté libre y que la imagen se pueda bajar. Si no, falla con un mensaje que dice qué falta, para registrarlo como «no ejecutada» | RNF-07.120.5, RNF-07.120.6 |
| `pruebas/entrega/vigia.ts` (nuevo, puro sobre `Page`) | `vigilar(pagina)` junta errores de JavaScript, violaciones de CSP y pedidos a herramientas de evaluación (`/control/` del M6 simulado y `/panel/demo/`), como `viajes.test.ts`; `/panel/config` y `/api/v1/` son de la app y no cuentan. `sinSecretos(pagina, sesion)` comprueba que el texto y los atributos visibles no tengan un JWT (`eyJ….….…`), el valor de la cookie `m2_sesion` ni `code=` en la URL | RNF-07.120.1, RNF-19.120.1 |
| `pruebas/entrega/recorrido.test.ts` (nuevo) | La prueba del recorrido (ver Lógica) | RNF-07.120.1, RNF-07.120.2, RNF-07.120.3 |
| `pruebas/capturas/app.test.ts` (nuevo) | Con el entorno `m2-capturas` (panel 38283, Keycloak 38280, M2 38282, `propio`): prepara datos por la API del panel con la sesión real y saca las capturas de la app y del operador (ver Lógica) | RNF-15.120.1, RNF-15.120.2, RNF-19.120.1 |
| `pruebas/capturas/evaluacion.test.ts` (nuevo) | Con `levantarPanelConM2` y `prepararCliente` de `pruebas/panel/ayudas/`, en modo de desarrollo: capturas de Otro módulo, Detalle técnico, M6 simulado y Demostración | RNF-15.120.1, RNF-15.120.2 |
| `pruebas/capturas/capturar.ts` (nuevo) | `capturar(pagina, pantalla)`: en cada tema y ancho, espera dos cuadros y el fin de las animaciones (como `medirEnAnchosYTemas`), mide con `desbordeHorizontal`, `controlesChicos` y `violacionesAxe`, llama a `sinSecretos` y guarda `<pantalla>-<ancho>-<tema>.png` de página completa en `panel/dist/capturas/`. Suma la medición a `panel/dist/capturas/revision.json`. Al terminar el proyecto, `copiarJuego()` copia a `docs/capturas/` los de 360 y 1280 | RNF-15.120.1, RNF-15.120.2, RNF-19.120.1 |
| `vitest.config.ts` | Dos proyectos fuera de `npm test`: `entrega` (`pruebas/entrega/**`, `globalSetup` `pruebas/entrega/global.ts`, `fileParallelism: false`, `testTimeout` 300 000, `hookTimeout` 600 000) y `capturas` (`pruebas/capturas/**`, `globalSetup` el del entorno `m2-capturas` y `pruebas/ayudas/global.ts`) | RNF-07.120.1, RNF-15.120.1 |
| `package.json` | Tres scripts: `front:entrega` (`npm run panel:build && vitest run --project entrega`), `front:entrega:compartido` (lo mismo con `ENTREGA_KEYCLOAK=compartido`) y `panel:capturas` (`npm run panel:build && vitest run --project capturas`) | RNF-07.120.1, RNF-07.120.5, RNF-15.120.1 |
| `docs/capturas/` (nuevo) | 15 pantallas × 2 anchos (360 y 1280) × 2 temas = 60 PNG | RNF-15.120.1 |
| `docs/guia-de-uso.md` (nuevo) | La guía para quien evalúa (ver Documentación) | RNF-20.120.1, RNF-19.120.1 |
| `README.md` | La sección «El panel» enlaza la guía de uso, la guía de implementación y las capturas, y nombra los tres comandos. Se quita la frase de la línea 13 sobre #119 y #120 | RNF-20.120.3 |
| `panel/PRODUCT.md`, `panel/DESIGN.md`, `panel/.impeccable/design.json`, `panel/.impeccable/surfaces/*.md` | Describen el sistema implementado. Hay un brief por superficie: `cliente-app-real.md` (reemplaza a `cliente-src-app-tsx.md`), `operador.md` y `evaluacion.md` | RNF-20.120.3 |
| `specs/120-entrega-frontend/guia.md` | La revisión por pantalla, el registro de puertas y de verificaciones externas, y la Visión general | RNF-07.120.5 a 7, RNF-12.120.1, RNF-15.120.2, RNF-18.120.1, RNF-20.120.2, RNF-04.120.1 |
| `panel/cliente/src/**` | Solo si la revisión encuentra un hallazgo material, con su prueba en `pruebas/panel/` o `pruebas/front-keycloak/` | RNF-15.120.3 |

## Contrato
No se agrega ni cambia ninguna operación. El recorrido usa las que el frontend ya consume (spec, Contrato y dependencias). Los códigos que mira la prueba son los del contrato:
- `201` en `crearCliente`, `crearDireccion`, `calificarConductor` y `crearBloqueo`;
- `200` en `actualizarCliente`, `actualizarDireccion`, `guardarPreferencias` y `levantarBloqueo`;
- `204` en `eliminarDireccion`;
- `409 /errores/calificacion-duplicada` en el segundo intento de calificar.

`npm run contrato:test` no cambia y se corre como puerta (RNF-07.120.7).

## Datos
No hay base nueva ni cambios de esquema.

**Entornos y datos de prueba:**
- Cada entorno usa su propio proyecto de compose, con volúmenes propios. `preparar` hace `down -v` antes y después, así que las bases (M2 y Keycloak) arrancan vacías en cada corrida (RNF-07.120.3).
- El M6 simulado precarga los viajes de `cliente1`, `cliente2` y `cliente-operador1` con `M6_CLIENTES_PRECARGA` de `docker-compose.front.yml`, que no cambia. Los ids de esos viajes salen de `idsDeEjemplo(sub)` (`panel/m6-simulado/ids.js`).
- Los entornos nunca tocan el proyecto por defecto (`2026-17-tpi`) ni contenedores ajenos. El `down -v` va siempre con el proyecto, y `-p` antes del subcomando: `docker compose -p <proyecto> down -v` (regla de esta máquina).

**Lo que deja cada corrida en `panel/dist/capturas/`** (ignorado por `dist/` en `.gitignore`): 120 PNG y `revision.json`, con una entrada por pantalla, ancho y tema: `desborde`, `controlesChicos`, `axeGraves` y `axeContraste`. En `docs/capturas/` se reemplazan los 60 PNG del juego commiteado.

## Lógica
### Recorrido de entrega (`pruebas/entrega/recorrido.test.ts`)
```
antes: chrome; vigia por contexto; viajes = idsDeEjemplo(cliente1.sub)

cliente1 (contexto nuevo, 1280 × 800):
  ingresar(origen de entrega)
  «Completar perfil» tiene que aparecer; si sale «Hola, …», falla con «cliente1 ya tenía perfil: el entorno no se limpió»
  completar el primer perfil → POST /clientes 201 → «Hola, Cliente»                            # crearCliente
  Mi perfil: cambiar el teléfono, guardar → PATCH 200; recargar la pantalla y ver el teléfono nuevo   # actualizarCliente
  Direcciones: crear «Casa» → 201 y aparece; editar a «Casa nueva» → 200 y aparece;
               eliminar → diálogo de confirmación → «Eliminar» → 204 y ya no está                # direcciones
  Preferencias: elegir valores, guardar → 200; recargar y verlos                                  # guardarPreferencias
  Historial: aparecen viajes.completado y viajes.enCurso; si está vacío, falla con «M6 simulado sin viajes precargados»
  Calificar viajes.completado: puntaje 5 y comentario → POST 201                                  # calificarConductor
  Historial de nuevo: viajes.completado dice «Calificado» y no ofrece «Calificar»
  ir directo a #/calificar/{viajes.completado} y enviar → 409, se ve «Ya calificaste este viaje.»   # caso límite, RNF-08
  Mis calificaciones: hay exactamente una, la del viaje completado, con puntaje 5                 # listarCalificaciones
  Estado de cuenta: «ACTIVO», sin bloqueos vigentes                                                # obtenerEstadoCuenta
  Cerrar sesión → vuelve «Iniciar sesión con Keycloak»; /auth/sesion ya no da sesión
  vigia: sin errores de JavaScript, sin CSP, sin pedidos a evaluación; sinSecretos en cada pantalla

entre roles (tres contextos, en este orden):
  cliente2: ingresar; «Completar perfil» tiene que aparecer; completar → 201                       # RNF-07.120.2, caso límite
  operador1: ingresar; Operador: UUID de cliente2 → identidad «Cliente Prueba»;
             motivo «Bloqueo de la entrega» → «Bloquear cliente» → diálogo → «Bloquear» → 201      # crearBloqueo
  cliente2: recargar Estado de cuenta → «BLOQUEADO», con el motivo «Bloqueo de la entrega» vigente  # obtenerEstadoCuenta
  operador1: «Levantar» ese bloqueo → diálogo con motivo «Fin de la prueba» → 200; el historial lo muestra levantado
  cliente2: recargar Estado de cuenta → «ACTIVO»
```
- Cada paso espera la respuesta HTTP que dispara su botón (`waitForResponse` con método y camino) y compara el código. Así, un fallo dice qué operación falló, no solo que faltó un texto.
- Los textos de los botones y los encabezados son los que ya usan las pruebas de `front-keycloak` y de `pruebas/panel/navegador/`. Si alguno no existe en la pantalla real, la tarea lo toma de la pantalla y no inventa uno.
- La prueba no usa `pagina.route` ni llama a herramientas de evaluación. Todo pasa por el panel con la sesión real.
- **Dos corridas seguidas** (RNF-07.120.3): `npm run front:entrega && npm run front:entrega`. Como `preparar` borra los volúmenes, la segunda vuelve a encontrar «Completar perfil» y un solo viaje calificable.

### Capturas (`pruebas/capturas/`)
```
pantallas de la app (modo real, app.test.ts):
  preparación, con la sesión real y por la API del panel (fetch desde la página, con su cookie y su Origin):
    cliente1: crearCliente (valores de longitud máxima de RNF-15.120.2), dos direcciones, preferencias,
              calificarConductor del completado
    operador1: crearBloqueo de cliente1, para que Estado de cuenta e historial de bloqueos no salgan vacíos
  capturar: ingresar (sin sesión), completar-perfil (cliente2, sin perfil), inicio, perfil, direcciones, preferencias,
            historial, calificar (en curso no; el completado de cliente2), calificaciones, estado-cuenta (cliente1, bloqueado),
            operador (operador1, cliente1 consultado)
pantallas de evaluación (modo de desarrollo, evaluacion.test.ts):
  levantarPanelConM2 + prepararCliente; capturar otro-modulo (SERVICIO), detalle-tecnico, m6-simulado, demostracion
al final: copiarJuego() → docs/capturas/ (360 y 1280, claro y oscuro)
```
- Son 15 pantallas: las 14 rutas de `rutas.ts` y «Completar perfil», que es la puerta del primer perfil y no una ruta.
- El tema se pone con `data-tema`, como `medirEnAnchosYTemas`, para no dejar una elección guardada.
- La captura es de página completa, con `animations: 'disabled'` y `caret: 'hide'`, para que dos corridas den imágenes comparables.
- Si una medición da un hallazgo, la prueba no falla: lo anota en `revision.json` y lo reporta al final. La regla de qué es material es de RNF-15.120.3, y esta corrida produce la evidencia para decidirlo. Lo que sí hace fallar la corrida es `sinSecretos` (RNF-19.120.1).
- Los datos de «longitud máxima» son los mismos valores máximos que usa `clienteConEjemplo(panel, cambios)` en las pruebas de la 119, para no inventar otros.

### Revisión por pantalla (guía, RNF-15.120.2 y RNF-15.120.3)
La guía tiene una tabla de 15 filas (pantallas) por 7 columnas: teclado y foco, axe, contraste, textos máximos, estados, hallazgos y destino. Cada celda dice de dónde sale el resultado:
- **Axe, contraste, desplazamiento y 44 px:** de `revision.json`, la corrida de capturas de ese commit.
- **Teclado y foco:** de las pruebas que ya lo recorren (`recorrerConTeclado` en `rediseno.test.ts`, foco de diálogos en `operador.test.ts` de `front-keycloak` y de `pruebas/panel/navegador/`). Donde ninguna lo cubre, de una revisión a mano con Tab, Mayús+Tab, Escape y Enter, anotada como «a mano».
- **Estados** (espera, vacío, error, confirmación, rechazo y recuperación): de `estados.test.ts`, `guardia.test.ts` y `operador.test.ts`, con el nombre del caso. Un estado que ninguna prueba cubre se revisa a mano y se anota.
- **Textos máximos:** de las capturas con los datos de longitud máxima.

Los hallazgos se clasifican con la lista de RNF-15.120.3:
```
material → se corrige en esta spec: primero una prueba que falla (en pruebas/panel/navegador/ o front-keycloak/), después el arreglo
otro     → fila en la guía con «issue a abrir»; se abren al final, con el acuerdo del responsable
```

### Keycloak compartido (RNF-07.120.5, RNF-07.120.6)
```
npm run front:entrega:compartido
  global: ¿8083 libre? ¿docker pull de la imagen? si no → error «no ejecutada: <motivo>»
  mismo recorrido.test.ts, contra el entorno m2-entrega-compartido
guía: fecha, commit, imagen con su digest (docker image inspect), resultado: aprobada, «no ejecutada» con el motivo o «fallida» con lo observado y su issue
```
Si da `401` porque el emisor no coincide, se registra el motivo. Se revisa que el override tenga `KC_HOSTNAME` y `KC_HOSTNAME_PORT` (caso límite de la spec) y se repite una vez.

### Azure (RNF-12.120.1, RNF-18.120.1), lista de control manual
1. **Qué está desplegado:** se lee la imagen de la revisión activa de cada aplicación (M2 y panel) en Azure, con `az containerapp show --query "properties.template.containers[].image"` o desde el portal. Acá no hay `az`, así que se le pide a quien despliega (#161), con captura o salida del comando. La última corrida de `desplegar.yml` (`gh run list --workflow desplegar.yml`) sirve solo como referencia, porque no prueba qué corre. La etiqueta `sha-xxxxxxx` se compara con el commit validado en local:
   - si coinciden, RNF-18.120.1 queda aprobada;
   - si no coinciden, queda «fallida» con las dos etiquetas y un issue para quien despliega (RNF-07.120.8);
   - si nadie puede leer la revisión activa, queda «no ejecutada» con el motivo (RNF-07.120.6).
2. **Solo HTTPS:** `curl -sI http://<panel>` y `http://<m2>` redirigen a `https` o no responden; `curl -sI https://…/salud-panel` y `https://<m2>/health` dan `200`.
3. **Inicio de sesión:** con `cliente1` y la contraseña privada, que se pide a quien despliega y no se escribe en ningún archivo. Si no hay usuarios de ejemplo, el ítem queda «no ejecutada» y se anota el motivo.
4. **Recorrido principal del cliente:** perfil, una dirección, preferencias, historial (si está vacío, se anota «estado vacío del M6 real») y estado de cuenta. Sin calificar si no hay viaje completado.
5. **Nada expuesto:**
   - la base: el puerto de PostgreSQL no responde desde afuera;
   - el control del M6 simulado: `/control/estado` da `404`;
   - las herramientas de evaluación: `#/otro-modulo`, `#/m6-simulado` y `#/demostracion` dicen «Acceso no permitido», y `/panel/demo/estado` da `404`.
6. Todo queda en la guía con fecha, commit, etiqueta y el resultado de cada ítem, sin tokens, cookies ni contraseñas (RNF-19.120.1).
7. **Resultado de cada ítem:** aprobado, «no ejecutada» si no se pudo correr (RNF-07.120.6) o «fallida» si corrió y no dio lo esperado (RNF-07.120.8). Una «fallida» lleva lo observado y el enlace a un issue abierto para quien despliega. No bloquea el cierre, porque cambiar Azure está fuera del alcance.

### Documentación (RNF-20.120.1 a 3)
**`docs/guia-de-uso.md`**, para quien evalúa, con estas secciones:
1. Qué es y qué se puede hacer.
2. Entrar en local (`docker compose -f docker-compose.yml -f docker-compose.front.yml --env-file ejemplo-front-keycloak.env up -d --build --wait`, como en `docs/probar-m2.md`).
3. Entrar en Azure (la URL, los tres usuarios y «la contraseña se pide al grupo»).
4. Con el Keycloak compartido (remite a `docs/probar-m2.md`).
5. Usuarios de ejemplo de desarrollo.
6. Tareas del cliente.
7. Tareas del operador.
8. El espacio de evaluación (modo de desarrollo, `npm run panel`).
9. Qué hacer ante cada falla recuperable (sesión vencida, M6 sin respuesta y «Reintentar», cambios sin guardar, bloqueo incierto).
10. Las capturas.

**Visión general de `guia.md`:** las 15 pantallas con la spec que construyó cada una, el camino de un pedido (navegador → servidor del panel con la cookie `m2_sesion` → token del lado del servidor → M2 → M6), y enlaces a las guías de 071, 083, 119 y 155 en lugar de repetirlas.

**Diseño:** se corren `/impeccable doctor` y `/impeccable document` sobre `panel/`, que regeneran el frontmatter de `DESIGN.md` y el sidecar desde el código. Después se revisa a mano que `PRODUCT.md` y `DESIGN.md` describan el espacio de evaluación grafito y la identidad del operador de la 155. Los briefs se escriben con el formato del que ya existe (`Scope`, `Direction contract`).

## Integraciones
| Dependencia | Cómo se usa | Si falla |
|---|---|---|
| Keycloak propio (`quay.io/keycloak/keycloak:26.8.2`, en compose) | El servicio `keycloak` de siempre, con el realm de `keycloak/` copiado y ajustado a los puertos del entorno | `compose up --wait` falla; `describirFallaDocker` muestra el error sin secretos y la corrida falla. Es una puerta propia y bloquea el cierre |
| Keycloak compartido (`ghcr.io/lucasbarbagallo/2026-tpi-m1/keycloak:latest`, Keycloak 23.0.6) | Un override del servicio `keycloak`: `image`, `command: !reset []` (la imagen ya hace `start-dev --import-realm` con su realm adentro), `volumes: !reset []`, `depends_on: !reset {}` y `environment: !override` con `KC_HOSTNAME=localhost`, `KC_HOSTNAME_PORT=<puerto>`, `KC_HOSTNAME_STRICT_HTTPS=false`, `KC_HTTP_ENABLED=true`, `KC_HEALTH_ENABLED=true` y las credenciales de administración de desarrollo. El healthcheck pasa a `/health/ready` en el 8080, porque la 23 no tiene el puerto de administración 9000 | «No ejecutada» con el motivo (RNF-07.120.6): no se baja, no arranca, 8083 está ocupado o el realm no tiene a `cliente1` |
| M2 (imagen del repo, `jwks`) | Por el panel, con el emisor del Keycloak del entorno | Si responde `5xx`, el paso falla con la operación y el código |
| M6 simulado (imagen del repo, precarga) | Por M2, con el token de servicio de `grupo-17` (spec 125) | Si el historial sale vacío, la prueba falla con «M6 simulado sin viajes precargados» (caso límite) |
| Azure | A mano, con `curl` y el navegador | «No ejecutada» con el motivo: apagado, sin usuarios de ejemplo o sin acceso |

Ninguna llamada nueva de M2 a otro módulo, así que RNF-13 no cambia. Los tiempos de espera de las pruebas son los de `front-keycloak` (15 s por paso).

## Decisiones
- **Un entorno parametrizable en lugar de copiar el de `front-keycloak`.** Copiarlo duplicaría el tapado de secretos de `describirFallaDocker` y el ajuste del realm, y los dos se separarían con el tiempo. El riesgo es tocar el arnés de la 083. Se cubre con `npm run front:keycloak` en verde como hecho de la tarea, sin cambiar sus puertos, su proyecto ni su vida de acceso de 40 s (RNF-07.120.4). Alternativa descartada: sumar el recorrido al proyecto `front-keycloak`. Sus archivos comparten un entorno, y `sesion.test.ts` y `viajes.test.ts` ya completan el perfil de `cliente1` y califican su viaje, así que el recorrido no podría arrancar con `cliente1` sin perfil (RNF-07.120.3).
- **El recorrido es una sola prueba, en orden.** La spec pide «una misma corrida», y cada paso depende del anterior (no se califica sin perfil). Partirla en `it` sueltos que dependen del orden escondería esa dependencia.
- **Capturas de la app en modo real y de la evaluación en modo de desarrollo.** El modo real es el producto que se entrega (sin la franja de evaluación al pie de la barra). La evaluación solo existe en desarrollo (spec 155, RNF-12.155.1). Alternativa descartada: todo en desarrollo. Es más simple, pero las capturas de la app mostrarían el acceso a Evaluación, que el evaluador no ve en la app real.
- **Los datos de las capturas se preparan por la API del panel con la sesión real.** Pasar por la interfaz repetiría el recorrido y haría las capturas más lentas y frágiles. Pedirle tokens a Keycloak con otro cliente agregaría un camino que el frontend no usa. Así, los datos son respuestas reales de M2 (RNF-15.120.1) sin herramientas de evaluación.
- **La corrida de capturas mide pero no falla por un hallazgo**, salvo por un secreto. Qué es material lo decide la regla de RNF-15.120.3 con la evidencia completa. Si fallara en el primer hallazgo, no habría capturas para revisar el resto.
- **Página completa, en PNG.** El evaluador revisa la pantalla entera sin levantar el entorno (HU-2). Las capturas de `panel/.impeccable/review/` pesan entre 40 y 90 KB, así que los 60 PNG del juego commiteado rondan los 4 MB.
- **Puertos propios por entorno** (`28xxx` de `front-keycloak`, `38xxx` de entrega, `382xx` de capturas, `381xx` del compartido), para que no choquen entre sí ni con el panel de desarrollo (8083) ni con `big-brain` (8081). La excepción es el compartido, que necesita 8083 porque `m2-front` del realm compartido solo acepta volver ahí (`docs/probar-m2.md`, Keycloak compartido).

## Pruebas
| Prueba | Comando | Qué comprueba | Requisitos |
|---|---|---|---|
| Recorrido de entrega | `npm run front:entrega` (dos veces seguidas) | El recorrido de `cliente1` y el ida y vuelta entre roles, desde bases vacías | RNF-07.120.1 a 3, casos límite |
| Recorrido con el compartido | `npm run front:entrega:compartido` | Lo mismo con la imagen compartida | RNF-07.120.5, RNF-07.120.6 |
| Modo real de la 083 y la 155 | `npm run front:keycloak` | Doble rol, sesión vencida, renovación, operador; sin cambios en sus datos | RNF-07.120.4 |
| Navegador de desarrollo | `npm run panel:navegador` | Evaluación y demostración en HS256 sobre el rediseño | RNF-07.120.4 |
| Capturas y medición | `npm run panel:capturas` | 120 PNG, `revision.json` y 60 en `docs/capturas/`, sin secretos | RNF-15.120.1, RNF-15.120.2, RNF-19.120.1 |
| Pruebas de hallazgos materiales | según el caso, en `pruebas/panel/navegador/` o `pruebas/front-keycloak/` | Cada hallazgo corregido tiene una prueba que antes fallaba | RNF-15.120.3 |
| Unitarias e integración | `npm test` | Lo de siempre; un arreglo de lógica pura suma su unitaria | RNF-07.120.7 |
| Keycloak con M2 | `npm run keycloak:test` | Lo de siempre | RNF-07.120.7 |
| Imágenes | `docker compose -p m2-entrega-imagenes --profile panel up -d --build --wait` con `M2_PUERTO=48082`, `PANEL_PUERTO=48083`, `PANEL_PUERTO_BD=45433`, `M6_PUERTO_CONTROL=43007`, `M6_REAL_PUERTO=43016` y `KEYCLOAK_PUERTO=48080`; `node scripts/panel-humo.mjs --panel http://localhost:48083`; al final, `docker compose -p m2-entrega-imagenes down -v` | Las imágenes del commit validado levantan y el panel está sano, sin tocar el proyecto por defecto | RNF-04.120.1 |
| Contrato | `npx --yes @redocly/cli@2.62.1 lint contrato/openapi.yml` y `npm run contrato:test` | Sin cambios en el contrato ni en el servicio | RNF-07.120.7 |
| Build, lint y spec-check | `npm run build`, `npm run lint`, `node scripts/spec-check.mjs` | Lo de siempre | RNF-07.120.7 |

**El registro de puertas en la guía** (RNF-07.120.7) es una tabla con puerta, comando, aprobados y fallidos (de la salida de Vitest o de la herramienta), fecha y commit. Las externas van aparte, con «aprobada», «no ejecutada» y el motivo, o «fallida» con lo observado y su issue.

## Cobertura de requisitos
| Requisito | Dónde |
|---|---|
| RNF-07.120.1 | `pruebas/entrega/recorrido.test.ts` (cliente1), `vigia.ts`, entorno `m2-entrega` |
| RNF-07.120.2 | `recorrido.test.ts` (entre roles) |
| RNF-07.120.3 | `pruebas/entorno-real/preparar.ts` (`down -v` antes y después, proyecto y puertos propios); dos corridas seguidas |
| RNF-07.120.4 | `front-keycloak` sobre el entorno parametrizable sin cambiar sus datos; `npm run front:keycloak` y `npm run panel:navegador` |
| RNF-07.120.5 | `front:entrega:compartido`, override del compartido; registro en la guía |
| RNF-07.120.6 | `pruebas/entrega/global.ts` (mensaje de «no ejecutada»); lista de Azure; registro en la guía |
| RNF-07.120.8 | Lista de Azure, ítem 7; registro de la corrida compartida; issue enlazado en la guía |
| RNF-07.120.7 | Registro de puertas en la guía |
| RNF-15.120.1 | `pruebas/capturas/`, `capturar.ts`, `docs/capturas/` |
| RNF-15.120.2 | `revision.json` y la tabla de revisión de la guía |
| RNF-15.120.3 | Clasificación de hallazgos; corrección con su prueba; filas «issue a abrir» |
| RNF-12.120.1 | Lista de control de Azure, ítems 2 a 5 |
| RNF-18.120.1 | Lista de control de Azure, ítem 1 (revisión activa leída de Azure) |
| RNF-04.120.1 | Puerta de imágenes con humo |
| RNF-19.120.1 | `sinSecretos` en el recorrido y en cada captura; `describirFallaDocker`; la contraseña de Azure fuera del repositorio |
| RNF-20.120.1 | `docs/guia-de-uso.md` |
| RNF-20.120.2 | Visión general de `guia.md` |
| RNF-20.120.3 | `PRODUCT.md`, `DESIGN.md`, sidecar, briefs y `README.md` |

## Tamaño
Estimación para `/sdd-tasks`, de 20 a 30 minutos cada una:
1. Entorno parametrizable, con `front-keycloak` en verde.
2. Recorrido de `cliente1`.
3. Recorrido entre roles y las dos corridas.
4. Capturas de la app en modo real, con medición.
5. Capturas de evaluación y copia a `docs/capturas/`.
6. Revisión por pantalla y corrección de hallazgos materiales.
7. Keycloak compartido.
8. Azure.
9. Guía de uso y `README.md`.
10. Documentos de diseño.

La validación (puertas, imágenes con humo y Visión general) queda fuera de esas diez. Son 10, el tope, así que según la decisión de Tamaño de la spec no hace falta separar la documentación. El riesgo es la tarea 6: si la revisión encuentra más hallazgos materiales de los que entran en una tarea, se para y se decide con el responsable si se suma una tarea o se separan los documentos (tareas 9 y 10) en otro issue.
