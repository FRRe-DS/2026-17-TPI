# Spec 120 — Entrega y validación integral del frontend

Estado: implementada
Issue: #120
Etapa: TP3
Responsable: @sandobaitt

## Contexto y objetivo
El frontend de M2 se construyó en cuatro specs:
- **071:** el panel.
- **083:** la sesión real con Keycloak.
- **119:** el rediseño de la parte del cliente.
- **155:** el rediseño del operador y el espacio de evaluación.

Cada una se probó por su lado. Las tres últimas dejaron para #120 el recorrido integral, las capturas finales y la documentación de uso.

Esta spec cierra la entrega del frontend para TP3. No agrega funciones: comprueba el producto de punta a punta y deja evidencia y documentación para quien evalúa. Cubre:
- **Un recorrido End-to-End** (RNF-07, TP3) con Keycloak real, M2 en modo `jwks` y M6 simulado precargado, desde el inicio de sesión hasta el cierre, del cliente y del operador.
- **La regresión** de lo que ya se prueba: la sesión de la spec 083 y el proceso de desarrollo con la evaluación.
- **Una revisión visual agrupada,** con capturas de evidencia y la corrección de los hallazgos que rompen requisitos aprobados.
- **Dos verificaciones externas:** el recorrido contra el Keycloak compartido del consorcio (ADR 080, actualización del 2026-11-30) y el entorno publicado en Azure (#161).
- **La documentación de uso y de implementación del frontend, y el registro de las puertas de verificación.**

M2, su contrato y su base no cambian.

## Usuarios
- **Evaluador de la cátedra:** entra al frontend, lo recorre y necesita una guía para saber cómo entrar, qué probar y qué esperar.
- **Integrante del grupo:** mantiene el frontend y necesita un mapa de qué spec construyó cada parte y cómo verificarla.
- **Cliente y operador:** las mismas personas de las specs 083, 119 y 155, cuyos recorridos se verifican acá.

## Historias de usuario
- HU-1. Como evaluador, quiero una guía con los usuarios de ejemplo y las tareas de cliente y operador para recorrer el frontend sin preguntar cómo se usa.
- HU-2. Como evaluador, quiero capturas de cada pantalla en celular y escritorio, en claro y oscuro, para revisar el diseño sin levantar el entorno.
- HU-3. Como integrante del grupo, quiero una prueba que recorra el producto de punta a punta con Keycloak real para saber, antes de entregar, que las partes funcionan juntas.
- HU-4. Como integrante del grupo, quiero un registro de qué verificaciones corrieron, con qué resultado y cuáles no, para no presentar como probado lo que no se probó.

## Requisitos funcionales

## Requisitos no funcionales
- RNF-07.120.1: EL SISTEMA incluye una prueba en Chrome con Keycloak real (el del compose de este repositorio), M2 en modo `jwks` y M6 simulado precargado en la que, en una misma corrida y sin herramientas de evaluación, `cliente1` inicia sesión, completa su primer perfil, lo edita, crea una dirección, la edita y la elimina con confirmación, guarda preferencias, ve su historial, califica una vez un viaje completado, ve esa calificación en «Mis calificaciones», consulta su estado de cuenta `ACTIVO` y cierra sesión.
- RNF-07.120.2: EL SISTEMA incluye en la misma prueba un recorrido entre roles en el que `cliente2` completa su primer perfil por la interfaz, `operador1` bloquea a `cliente2` confirmando en el diálogo, `cliente2` ve su estado de cuenta `BLOQUEADO` con ese bloqueo vigente, `operador1` levanta el bloqueo con un motivo y `cliente2` vuelve a ver `ACTIVO`.
- RNF-07.120.3: CUANDO se corre la prueba de RNF-07.120.1, EL SISTEMA arranca un entorno propio, con su propio proyecto de compose y sus propios puertos y sin detener ni borrar otros entornos de la máquina, con las bases vacías, en el que `cliente1` no tiene perfil y M6 simulado tiene precargados los viajes de `cliente1` y `cliente2`, de modo que dos corridas seguidas dan el mismo resultado.
- RNF-07.120.4: EL SISTEMA mantiene en verde, sin modificar sus datos de prueba, las pruebas de modo real de la spec 083 (doble rol, sesión vencida, renovación y operador) y las de navegador del proceso de desarrollo (evaluación y demostración en HS256), que ahora corren sobre las pantallas rediseñadas.
- RNF-07.120.5: CUANDO se valida esta spec, EL SISTEMA corre una vez el recorrido de RNF-07.120.1 contra la imagen del Keycloak compartido del consorcio y registra en la guía la fecha, el commit, la imagen usada y el resultado.
- RNF-07.120.6: SI la verificación de RNF-07.120.5, la de RNF-12.120.1 o la de RNF-18.120.1 no se puede correr, ENTONCES EL SISTEMA la registra como «no ejecutada» con el motivo y la fecha, sin darla por aprobada.
- RNF-07.120.8: SI la verificación de RNF-07.120.5, la de RNF-12.120.1 o la de RNF-18.120.1 corre y algún ítem no da lo esperado, ENTONCES EL SISTEMA la registra como «fallida» con lo observado, la fecha y el enlace a un issue abierto para quien puede corregirlo, sin darla por aprobada.
- RNF-07.120.7: CUANDO se valida esta spec, EL SISTEMA registra en la guía cada puerta con su comando, su resultado (casos aprobados y fallidos), la fecha y el commit: build, lint, unitarias e integración, navegador, modo real con Keycloak, Keycloak con M2, contrato y spec-check.
- RNF-15.120.1: EL SISTEMA genera con un comando capturas de cada ruta de cliente, de operador y del espacio de evaluación, con la lista y la cantidad de rutas escritas en la guía, en 360, 768, 1280 y 1440 píxeles, en claro y oscuro, con datos obtenidos de respuestas reales de M2, y guarda en `docs/capturas/` el juego de 360 y 1280 píxeles en los dos temas.
- RNF-15.120.2: EL SISTEMA registra en la guía, por pantalla, la revisión de teclado y foco, axe, contraste, textos de longitud máxima y estados de espera, vacío, error, confirmación, rechazo y recuperación.
- RNF-15.120.3: SI la revisión de RNF-15.120.2 encuentra un hallazgo material (una violación seria o crítica de axe, desplazamiento horizontal, un objetivo táctil de menos de 44 píxeles, contraste por debajo de WCAG AA, un texto cortado sin forma de leerlo completo o un recorrido que no se puede completar), ENTONCES EL SISTEMA lo corrige en esta spec con una prueba que lo cubre; cualquier otro hallazgo queda anotado en la guía y en un issue aparte, que se abre con el acuerdo del responsable.
- RNF-12.120.1: CUANDO se valida esta spec, EL SISTEMA verifica a mano en el entorno publicado en Azure que el panel y M2 responden solo por HTTPS, que se inicia sesión con un usuario de ejemplo y se completa el recorrido principal del cliente, y que no quedan expuestos la base, el control del M6 simulado ni las herramientas de evaluación; el resultado queda en la guía con fecha y commit desplegado.
- RNF-04.120.1: CUANDO se valida esta spec, EL SISTEMA construye las imágenes de M2, del panel y del M6 simulado desde el commit validado con `docker compose -p m2-entrega-imagenes --profile panel up -d --build --wait`, en un proyecto propio y con puertos propios, sin tocar el proyecto por defecto ni otros entornos de la máquina; pasa `scripts/panel-humo.mjs`, lo cierra con `docker compose -p m2-entrega-imagenes down -v` y registra en la guía el comando, el resultado, la fecha y el commit.
- RNF-18.120.1: EL SISTEMA registra en la guía que la etiqueta `sha-` de la imagen que corre en la revisión activa de Azure, leída de Azure y no del historial de despliegues, corresponde al commit verificado en local, sin cambios de código entre los dos entornos.
- RNF-19.120.1: EL SISTEMA no incluye en las capturas, la guía de uso ni el registro de verificación tokens, cookies, códigos de autorización, secretos ni contraseñas reales; solo los usuarios y las contraseñas de desarrollo que ya son públicos en el realm. La contraseña de los usuarios de ejemplo de Azure (`keycloak_demo_password`) no se escribe en ningún archivo del repositorio.
- RNF-20.120.1: EL SISTEMA documenta en `docs/guia-de-uso.md`, para quien evalúa, cómo entrar en local, en Azure y con el Keycloak compartido, los usuarios de ejemplo (en Azure, `cliente1`, `operador1` y `cliente-operador1`, con una contraseña que se pide al grupo por un canal privado), las tareas de cliente y de operador, el espacio de evaluación y qué hacer ante cada falla recuperable, con enlaces a las capturas.
- RNF-20.120.2: EL SISTEMA describe en la Visión general de la guía de esta spec el frontend entero, con la spec de la que sale cada pantalla y el camino de un pedido del navegador a M2, y remite a las guías de las specs 071, 083, 119 y 155 sin repetirlas.
- RNF-20.120.3: EL SISTEMA actualiza `panel/PRODUCT.md`, `panel/DESIGN.md`, el sidecar `panel/.impeccable/design.json` y un brief por superficie en `panel/.impeccable/surfaces/` (cliente, operador y evaluación) para que describan el sistema visual implementado, y actualiza la sección «El panel» del `README.md` para que enlace la guía de uso y la guía de implementación, quitando la mención de que #119 y #120 siguen por separado.

## Contrato y dependencias
- Operaciones del contrato que cubre: ninguna nueva. El recorrido usa las que ya consume el frontend:
  - `crearCliente`, `obtenerCliente` y `actualizarCliente`;
  - `listarDirecciones`, `crearDireccion`, `actualizarDireccion` y `eliminarDireccion`;
  - `obtenerPreferencias` y `guardarPreferencias`;
  - `listarHistorialViajes`;
  - `listarCalificaciones` y `calificarConductor`;
  - `obtenerEstadoCuenta`;
  - `listarBloqueos`, `crearBloqueo` y `levantarBloqueo`.
- Operaciones de otros módulos que consume:
  - **M1, Keycloak.** Para el inicio de sesión, la renovación y el cierre, como en la spec 083. Si no responde, se aplica lo de esa spec.
  - **M6, Viajes.** Por M2, con el M6 simulado precargado en local y el M6 real del despliegue en Azure. Si no responde, M2 da el `503` de RNF-13, y el frontend muestra el error con «Reintentar».
  - **Imagen del Keycloak compartido** (`ghcr.io/lucasbarbagallo/2026-tpi-m1/keycloak`). Solo para la verificación de RNF-07.120.5. Si no se puede bajar o no arranca, se aplica RNF-07.120.6.

## Casos límite
- La prueba se corre dos veces seguidas: la segunda arranca de nuevo con las bases vacías y da el mismo resultado (RNF-07.120.3).
- `cliente1` ya tiene perfil porque el entorno no se limpió: la prueba falla al no encontrar «completar el perfil», y no lo saltea.
- M6 simulado no tiene viajes precargados: el historial queda vacío, no hay viaje para calificar y la prueba falla, sin presentar el estado vacío como recorrido completo.
- **`cliente2` sin perfil.** Con la base vacía, M2 responde `404` al bloquear a un cliente que no existe: por eso `cliente2` completa su perfil por la interfaz antes del bloqueo (RNF-07.120.2), sin herramientas de evaluación.
- **Calificar dos veces.** Calificado el viaje, la pantalla deja de ofrecer «Calificar»; un segundo intento muestra el `409` del contrato y no crea un duplicado (RNF-08).
- **Otros entornos en la máquina.** El panel de desarrollo u otro contenedor ocupan sus puertos: el entorno de la prueba usa los suyos y no los detiene ni los borra (RNF-07.120.3).
- Un objetivo táctil mide 43 píxeles en una sola pantalla: es material y se corrige acá (RNF-15.120.3).
- Un espaciado que no coincide con la maqueta, sin romper ningún requisito: no es material y va a un issue.
- **Azure apagado** para ahorrar crédito: la verificación queda «no ejecutada» con el motivo, y la spec puede cerrarse igual (RNF-07.120.6).
- **El despliegue de Azure no trae usuarios de ejemplo,** porque sin `keycloak_demo_password` el realm de la nube no los incluye: no se puede iniciar sesión, y la verificación queda «no ejecutada» con ese motivo.
- **En Azure, el M6 real no tiene viajes del usuario de ejemplo:** el historial muestra el estado vacío. Se registra así, y el recorrido de Azure sigue sin calificar.
- **Keycloak compartido con otro emisor.** La imagen se levanta sin `KC_HOSTNAME` y el emisor no coincide con el que espera M2: la corrida da `401`. Se registra el motivo, y la prueba se repite con `KC_HOSTNAME`, como indica `docs/probar-m2.md`.
- **Captura con un dato que parece real.** Las capturas usan respuestas de M2 sobre los usuarios de ejemplo, nunca datos escritos a mano presentados como respuesta.

## Fuera de alcance
- Implementar otro flujo de sesión, cambiar el protocolo OIDC o los datos de prueba de la spec 083.
- Diseñar otra identidad visual o rehacer pantallas de las specs 119 y 155, más allá de corregir hallazgos materiales.
- Funciones nuevas, o funciones de otros módulos.
- Los tres puntos de #171, que siguen en su propio issue.
- Desplegar o cambiar la infraestructura de Azure: solo se verifica lo desplegado.
- Automatizar la verificación de Azure o la del Keycloak compartido.
- Cambiar el contrato, el esquema de la base o el realm.
- Habilitar herramientas de evaluación en la app real.

## Criterios de finalización
- La prueba de RNF-07.120.1 y RNF-07.120.2 pasa dos veces seguidas en entornos limpios, sin usar herramientas de evaluación para preparar datos.
- Las imágenes construidas desde el commit validado levantan y pasan la prueba de humo (RNF-04.120.1).
- Las pruebas existentes de modo real (incluido el usuario de doble rol) y de desarrollo siguen en verde sin cambiar sus datos de prueba.
- `docs/capturas/` tiene el juego de 360 y 1280 píxeles en claro y oscuro, el comando regenera el juego completo y ninguna captura contiene datos sensibles.
- La revisión por pantalla está en la guía, y cada hallazgo material está corregido con su prueba o enlazado a su issue si no es material.
- Las verificaciones de Azure y del Keycloak compartido figuran como aprobadas, como «no ejecutadas» con su motivo o como «fallidas» con lo observado y su issue.
- `docs/guia-de-uso.md`, la Visión general de la guía, la sección «El panel» del `README.md`, `panel/PRODUCT.md`, `panel/DESIGN.md`, `panel/.impeccable/design.json` y los briefs de cliente, operador y evaluación están actualizados.
- Las puertas propias están en verde y registradas con sus números: build, lint, unitarias e integración, navegador, modo real, Keycloak con M2, imágenes con humo, contrato y spec-check.

## Decisiones
- **Keycloak del recorrido:** la prueba automática usa el Keycloak del compose de este repositorio, que corre solo, sin depender de otro repositorio ni de internet. Contra la imagen compartida se corre una vez y se registra (RNF-07.120.5). Decidido por @sandobaitt el 2026-11-30.
- **Capturas:** un comando genera las de los cuatro anchos en los dos temas. Se commitean solo las de 360 y 1280 píxeles, para no llenar el repositorio de binarios que se desactualizan con cada cambio visual. Decidido por @sandobaitt el 2026-11-30.
- **Azure:** se verifica a mano lo desplegado por #161, porque es la evidencia de RNF-12 (HTTPS en el entorno publicado) y de RNF-18, que ninguna spec cubría. El issue dejaba fuera «publicar en producción», pero eso se escribió antes del despliegue. Decidido por @sandobaitt el 2026-11-30.
- **Hallazgo material:** lo que rompe un requisito ya aprobado, según la lista de RNF-15.120.3. Se corrige acá; lo demás va a un issue, para no cambiar por la puerta de atrás lo que aprobaron las specs 119 y 155. Decidido por @sandobaitt el 2026-11-30.
- **Documentos:**
  - La guía de uso es un documento nuevo para quien evalúa.
  - La guía de implementación es la Visión general de esta spec, que remite a las guías de las otras specs del frontend.
  - El `README.md` enlaza las dos.
  - Se evita un tercer documento técnico que repita esas guías.

  Decidido por @sandobaitt el 2026-11-30.
- **Verificaciones externas:**
  - Las puertas propias bloquean el cierre.
  - Azure y el Keycloak compartido se intentan y, si no se pueden correr, se registran como «no ejecutada», sin bloquear.
  - Si corren y fallan, se registran como «fallida», con lo observado y un issue para quien puede corregirlo, también sin bloquear: cambiar Azure o el Keycloak compartido está fuera del alcance de esta spec.
  - Así la entrega no depende de crédito de Azure ni de otro repositorio, y tampoco se atribuye una prueba que no corrió.

  Decidido por @sandobaitt el 2026-11-30.
- **Revisión de la PR #175 (Codacy):**
  - Un tercer resultado para las verificaciones externas, «fallida», separado de «no ejecutada» (RNF-07.120.8). No bloquea el cierre, pero deja un issue enlazado. Se descartó que bloquee: la spec dependería de que otro grupo arregle su infraestructura.
  - La etiqueta desplegada se lee de la revisión activa de Azure y no de la última corrida de `desplegar.yml`, que no prueba qué corre: hubo despliegues manuales y varias corridas en un mismo día (RNF-18.120.1).
  - Las imágenes se construyen en el proyecto `m2-entrega-imagenes`, con sus puertos, y no en el proyecto por defecto (RNF-04.120.1).

  Aceptado por @sandobaitt el 2026-11-30.
- **Responsable:** @sandobaitt. Lautaro decidió el 2026-11-28 que el frontend no se asigna a otra persona.

- **Sidecar y brief:** son los términos de Impeccable para `panel/.impeccable/design.json` y los briefs de `panel/.impeccable/surfaces/`. Están sin tocar desde el 2026-10-28 y el único brief apunta al panel de evaluación, así que se regenera el sidecar desde `DESIGN.md` y se deja un brief por superficie (RNF-20.120.3). Aceptado por @sandobaitt el 2026-11-30.
- **Contraseña de Azure:** la guía nombra los usuarios de ejemplo de Azure y dice que la contraseña se pide al grupo por un canal privado; nunca se escribe en el repositorio, por RNF-19. Aceptado por @sandobaitt el 2026-11-30.
- **Misma versión en local y en Azure:** las pruebas construyen el panel como proceso, así que no se puede afirmar «la misma imagen». Se registra que la etiqueta `sha-` desplegada corresponde al commit verificado (RNF-18.120.1), y las imágenes de ese commit se construyen y pasan el humo (RNF-04.120.1, pedido por el issue). Aceptado por @sandobaitt el 2026-11-30.
- **Tamaño:** la spec sigue entera. Si en `/sdd-tasks` pasa de 10 tareas, la documentación (RNF-20.120.1 a 3) va a un issue nuevo, porque depende del estado final y es la parte más separable. Aceptado por @sandobaitt el 2026-11-30.
- **Supuesto, usuarios de ejemplo en Azure:** no sabemos si quien despliega (#161) definió `keycloak_demo_password`; se le pregunta. Si no está, RNF-12.120.1 queda «no ejecutada» (RNF-07.120.6); si la define después, se corre a mano y se actualiza la guía sin tocar la spec.
- **Supuesto, imagen del Keycloak compartido:** es pública en GHCR, porque ya se bajó para #174. Si pasa a privada, RNF-07.120.5 queda «no ejecutada» (RNF-07.120.6).

## Dudas abiertas
