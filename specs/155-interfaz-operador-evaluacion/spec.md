# Spec 155 — Interfaz rediseñada del operador y espacio de evaluación

Estado: implementada
Issue: #155
Etapa: TP3
Responsable: @sandobaitt

## Contexto y objetivo
La spec 119 rediseña con la identidad bordó y marfil la parte del cliente del panel: paleta, tipografía, tema, barra lateral, menú del teléfono, encabezado y aviso de cambios sin guardar. Las pantallas del operador y las herramientas de evaluación toman esa paleta, pero su composición quedó para esta spec. #119 se dividió en dos el 2026-11-28 porque superaba el límite de 10 tareas.

Esta spec cubre dos cosas:
- **Operador:** la pantalla de bloqueos, con una ficha que identifica al cliente por su nombre y confirmaciones explícitas para bloquear y levantar.
- **Evaluación:** un espacio propio en el modo de desarrollo para Detalle técnico, Otro módulo, M6 simulado y Demostración, separado de la app como pide la spec 083.

Cubre también RNF-15.83.1 de la spec 083 en lo que toca a las pantallas de operador y evaluación, como pide el issue: lo hacen RNF-15.155.1, RNF-15.155.2 y RNF-15.155.3.

M2, su contrato y su base no cambian. Depende de la spec 119: usa su sistema visual, su marco y su aviso de cambios sin guardar, sin crear otros.

## Usuarios
- **Operador:** busca un cliente por su UUID, revisa su estado y sus bloqueos, y crea o levanta bloqueos. Entra con Keycloak (modo real) o con una identidad simulada (modo de desarrollo).
- **Persona con los roles CLIENTE y OPERADOR:** pasa de un espacio al otro con el selector de la spec 083, que la 119 ubica en el encabezado.
- **Evaluador o integrante del grupo:** en el modo de desarrollo, usa las herramientas para mirar pedidos, simular otro módulo y M6, y correr la demostración.

## Historias de usuario
- HU-1. Como operador, quiero ver el nombre del cliente que busqué para no bloquear a la persona equivocada.
- HU-2. Como operador, quiero confirmar cada bloqueo y cada levantamiento viendo un resumen para no hacer uno por error.
- HU-3. Como evaluador, quiero las herramientas en un espacio aparte para distinguir de un vistazo qué es de la app y qué es interno.

## Requisitos funcionales
- RF-2.6.83.2: CUANDO un OPERADOR consulta un UUID, EL SISTEMA muestra los datos permitidos del cliente y sus bloqueos, permite crear o levantar bloqueos con confirmación y motivo, y actualiza el estado mostrado tras una operación exitosa.
- RF-2.6.155.1: CUANDO un OPERADOR consulta un UUID, EL SISTEMA muestra en la ficha el `nombre` y el `apellido` que devuelve `obtenerCliente`, el estado de cuenta de `obtenerEstadoCuenta` y el historial paginado de `listarBloqueos`, y no muestra teléfono, fecha de nacimiento, direcciones, preferencias ni viajes.
- RF-2.6.155.2: SI `obtenerCliente` falla y `obtenerEstadoCuenta` responde, ENTONCES EL SISTEMA muestra la ficha sin el nombre, con el error y «Reintentar» en su lugar, y sigue permitiendo operar sobre los bloqueos.
- RF-2.6.155.3: CUANDO el OPERADOR completa el formulario de bloqueo y elige «Bloquear», EL SISTEMA abre un diálogo con el nombre del cliente (o su UUID si no se pudo obtener), el motivo y la fecha de fin o «hasta que se levante», y llama a `crearBloqueo` solo si confirma, con la `Idempotency-Key` del formulario.
- RF-2.6.155.10: EL SISTEMA muestra en el diálogo de RF-2.6.155.3 el nombre y el apellido completos, con salto de línea, sin recortarlos.
- RF-2.6.155.4: CUANDO el OPERADOR elige «Levantar» en un bloqueo vigente, EL SISTEMA abre un diálogo con el motivo del bloqueo y un campo para el motivo del levantamiento, y llama a `levantarBloqueo` solo si confirma con un motivo válido.
- RF-2.6.155.5: SI el OPERADOR cancela uno de los diálogos de RF-2.6.155.3 o RF-2.6.155.4, ENTONCES EL SISTEMA no llama a M2 y conserva lo escrito en el formulario de bloqueo.
- RF-2.6.155.6: SI M2 rechaza un bloqueo (`400`, `404`, `422` distinto del de clave reutilizada, `500` o `503`), ENTONCES EL SISTEMA lo muestra en el diálogo con el mensaje de M2 y nunca informa éxito.
- RF-2.6.155.7: SI M2 rechaza un levantamiento (`400`, `404`, `409` de bloqueo ya levantado o ya vencido, `500` o `503`), ENTONCES EL SISTEMA lo muestra en el diálogo con el mensaje de M2, nunca informa éxito y, ante `404` o `409`, vuelve a pedir el estado y los bloqueos y deja solo «Cancelar»; ante `400`, deja corregir el motivo y volver a confirmar.
- RF-2.6.155.8: SI `crearBloqueo` falla con un `4xx` distinto del `422` de clave reutilizada y de los `401` y `403` de RF-2.6.155.13, ENTONCES EL SISTEMA muestra el error en el diálogo con solo «Cancelar», que vuelve al formulario editable, y el próximo envío conserva la `Idempotency-Key`, porque M2 no guardó nada y no dejó la clave reservada.
- RF-2.6.155.12: SI `crearBloqueo` responde `422` `/errores/idempotencia-reutilizada`, ENTONCES EL SISTEMA cierra el diálogo, descarta la `Idempotency-Key`, vuelve a pedir el estado y los bloqueos y muestra en el formulario, donde hoy aparece «Bloqueo registrado.», el aviso «Ya había un bloqueo registrado con esta clave: revisá el historial antes de registrar otro.»
- RF-2.6.155.9: SI `crearBloqueo` falla con un `5xx`, queda sin respuesta (tiempo agotado o sin conexión) o responde bien pero su respuesta no se puede leer, ENTONCES EL SISTEMA conserva la `Idempotency-Key`, deshabilita los campos del formulario y solo permite reintentar con los mismos datos, porque M2 pudo haber registrado el bloqueo (RNF-08).
- RF-2.6.155.13: CUANDO termina un reintento de RF-2.6.155.9, EL SISTEMA vuelve a habilitar los campos si recibe un éxito o un `4xx` distinto de `401` y `403`, y los mantiene deshabilitados si recibe un `401`, un `403`, un `5xx`, ninguna respuesta o una respuesta que no se puede leer, porque M2 comprueba la sesión antes que la clave y el primer intento pudo haberse guardado.
- RF-2.6.155.11: MIENTRAS los campos están deshabilitados por RF-2.6.155.9 y no se espera la respuesta de un reintento, EL SISTEMA permite cerrar el diálogo con «Cancelar» o Escape y muestra en el formulario el aviso «El bloqueo pudo haberse registrado: reintentá con los mismos datos.» con un botón «Reintentar» que vuelve a abrir el diálogo y recibe el foco al cerrarlo.

## Requisitos no funcionales
- RNF-02.155.1: EL SISTEMA cambia solo el panel (`panel/`) y sus pruebas (`pruebas/panel/` y `pruebas/front-keycloak/`): no modifica `contrato/`, `src/` ni `migraciones/`, y no agrega paquetes npm.
- RNF-07.155.1: EL SISTEMA verifica esta spec con pruebas unitarias de su lógica, pruebas de integración de la pantalla del operador y del espacio de evaluación, y pruebas de navegador en 360, 768, 1280 y 1440 píxeles, en claro y oscuro, sin desplazamiento horizontal, con controles de al menos 44 px y sin violaciones serias o críticas de axe en Operador, Detalle técnico, Otro módulo, M6 simulado y Demostración; las pruebas de las specs 071, 072, 083 y 119 siguen en verde, salvo las que comprueban el grupo «Herramientas» del menú, el formulario de levantar dentro de la fila o un bloqueo sin diálogo de confirmación (por ejemplo, `navegador/estados.test.ts` y `front-keycloak/sesion.test.ts`), que se reescriben con la regla nueva (plan, Pruebas).
- RNF-12.155.1: MIENTRAS el panel funciona en modo real, EL SISTEMA no muestra el acceso «Evaluación» ni registra las rutas de Otro módulo, M6 simulado y Demostración, que siguen solo en el proceso de desarrollo (RNF-12.83.7 de la spec 083); Detalle técnico queda como lo dejó la spec 083: sin enlace en la barra lateral, se abre solo por su dirección.
- RNF-15.155.1: EL SISTEMA aplica a la pantalla del operador la barra lateral bordó, el encabezado y los componentes de la spec 119, con el aviso de cambios sin guardar (RNF-15.119.4) en el formulario de bloqueo y en el diálogo de levantamiento.
- RNF-15.155.6: SI el operador busca un UUID distinto del cliente consultado teniendo cambios sin guardar en el formulario de bloqueo (incluida la fase de RF-2.6.155.9), ENTONCES EL SISTEMA pide confirmación con el aviso de RNF-15.119.4 y, si cancela, conserva el cliente actual y lo escrito.
- RNF-15.155.4: EL SISTEMA hace que los diálogos de bloqueo y levantamiento se usen con teclado como el de eliminar direcciones: el foco entra al diálogo, no se puede cancelar mientras espera la respuesta de M2 y, si un error quita o deshabilita el botón de confirmar, el foco pasa a «Cancelar».
- RNF-15.155.5: CUANDO se cierra un diálogo de bloqueo o de levantamiento, EL SISTEMA lleva el foco al primero de estos destinos que esté en pantalla y habilitado: el campo con error, si la validación al confirmar falló; el botón que abrió el diálogo; el «Reintentar» del formulario, en la fase de RF-2.6.155.11; «Bloquear cliente», en el diálogo de bloqueo; y, por último, el título de la sección («Bloquear al cliente» o «Historial de bloqueos»), que siempre lo acepta, para que nunca quede en el cuerpo de la página.
- RNF-15.155.2: MIENTRAS el panel funciona en modo de desarrollo, EL SISTEMA muestra al pie de la barra lateral un acceso «Evaluación» que abre un espacio con su propia barra lateral en gris grafito, la etiqueta «Evaluación», las herramientas que corresponden a la identidad simulada y un enlace «Volver a la app».
- RNF-15.155.3: EL SISTEMA mantiene en el espacio de evaluación el selector de tema, el menú del teléfono de RNF-15.119.1 y un contraste de texto de al menos 4,5:1 en claro y oscuro.
- RNF-19.155.1: EL SISTEMA no pone en la URL el UUID consultado por el operador ni datos del cliente, y no muestra en la ficha datos personales que no sean el nombre y el apellido.
- RNF-20.155.1: EL SISTEMA documenta en `panel/DESIGN.md` el espacio de evaluación y la pantalla del operador, y en `panel/PRODUCT.md` la separación entre la app y la evaluación.

## Contrato y dependencias
- Operaciones del contrato que usa el panel (ya implementadas en M2, sin cambios): `obtenerCliente`, `obtenerEstadoCuenta`, `listarBloqueos`, `crearBloqueo` (con `Idempotency-Key`) y `levantarBloqueo` en el operador; Otro módulo usa `obtenerEstadoCuenta` con el rol SERVICIO.
- Operaciones de otros módulos que consume: ninguna. M6 simulado y Demostración usan el M6 simulado del panel, como hoy.
- Depende de la spec 119 (#156): sistema visual, marco, encabezado y aviso de cambios sin guardar.

## Casos límite
- El UUID no corresponde a ningún cliente: `obtenerCliente` y `obtenerEstadoCuenta` responden `404`; la ficha dice «No hay un cliente con ese UUID.» y no ofrece bloquear, como hoy.
- `obtenerCliente` falla pero el estado y los bloqueos cargan: la ficha muestra el UUID en lugar del nombre, con «Reintentar», y el diálogo de bloqueo nombra al cliente por su UUID (RF-2.6.155.2, RF-2.6.155.3).
- Nombre y apellido de 100 caracteres cada uno: la ficha los recorta con puntos suspensivos, con el nombre completo disponible para lectores de pantalla; el diálogo los muestra completos con salto de línea (RF-2.6.155.10). Ninguno desborda a 360 píxeles.
- Motivo de 500 caracteres en el resumen del diálogo: se muestra completo con salto de línea, sin desbordar.
- Dos operadores levantan el mismo bloqueo: el segundo recibe `409`; el diálogo lo dice y la lista se actualiza (RF-2.6.155.7).
- El operador confirma un bloqueo, M2 no responde y reintenta: se reutiliza la misma `Idempotency-Key` con los mismos datos y queda un solo bloqueo (RF-2.6.155.9).
- M2 rechaza un bloqueo (por ejemplo, `422` por una fecha ya vencida), el operador corrige la fecha y vuelve a confirmar: va con la misma `Idempotency-Key` y M2 lo registra, porque el rechazo no dejó la clave reservada (RF-2.6.155.8).
- M2 responde `503` a un bloqueo, pero su base llegó a confirmarlo: los campos quedan deshabilitados y el reintento, con la misma clave y los mismos datos, devuelve el bloqueo ya registrado, sin duplicarlo (RF-2.6.155.9).
- Después de un tiempo agotado, el reintento recibe un `422` porque la fecha de fin venció mientras tanto: los campos vuelven a habilitarse para corregirla (RF-2.6.155.13).
- La fecha de fin vence con el diálogo abierto: al confirmar se vuelve a validar y el diálogo se cierra con el error junto al campo, sin llamar a M2.
- El operador cierra el diálogo de levantar con un motivo escrito: se descarta sin preguntar, como un «Cancelar» de Direcciones.
- La sesión vence con un diálogo abierto (`401`): se maneja como hoy en la spec 083 y nunca se informa éxito.
- Cuenta sin bloqueos vigentes: se ofrece bloquear y la lista muestra el historial (o «Este cliente nunca tuvo bloqueos.», como hoy).
- El operador escribió un motivo y navega a otra sección: se aplica el aviso de cambios sin guardar de la 119.
- Identidad simulada SERVICIO: entra directo al espacio de evaluación, en Otro módulo, porque es su única pantalla; «Volver a la app» no aparece porque no tiene pantallas de app.
- Identidad simulada CONDUCTOR: el espacio de evaluación muestra las herramientas generales (Detalle técnico, M6 simulado, Demostración), como hoy.
- Se abre por URL una ruta de Otro módulo, M6 simulado o Demostración en modo real: «Acceso no permitido», como en la 083. Detalle técnico sí abre (RNF-12.155.1).
- Sin sesión (Ingresar): no aparece «Evaluación».
- Con los campos sin guardar o deshabilitados por RF-2.6.155.9, el operador busca un UUID distinto del consultado: el sistema pide confirmación con el aviso de RNF-15.119.4; si cancela, conserva el cliente actual, el formulario (incluida su `Idempotency-Key` pendiente) y el texto escrito en el buscador; si confirma, carga el nuevo cliente y descarta lo anterior (el historial del cliente anterior muestra si el bloqueo quedó registrado).
- El operador busca el mismo UUID que ya está consultando con cambios sin guardar en el formulario de bloqueo: el formulario no se desmonta, así que no pide confirmación ni descarta lo escrito.
- M2 rechaza un levantamiento con `400`: el diálogo muestra el error, conserva el motivo escrito y deja corregirlo y volver a confirmar.
- El operador reabre el diálogo desde el «Reintentar» del formulario y el reintento termina (éxito, `4xx` distinto de `401` y `403`, o el `422` de clave reutilizada): ese «Reintentar» ya no existe, así que el foco va a «Bloquear cliente» (RNF-15.155.5).
- Levantar recibe `404` o `409`: la lista se recarga y el «Levantar» que abrió el diálogo desaparece; al cerrar el diálogo, el foco va a «Historial de bloqueos» (RNF-15.155.5).
- En el modo real, la sesión vence (`401`) con el diálogo de bloqueo abierto: el panel deshabilita todos los botones de acción, así que al cerrarlo el foco va al título «Bloquear al cliente» (RNF-15.155.5).
- Un reintento desde la fase de RF-2.6.155.11 recibe `401` o `403` (la sesión venció o perdió el permiso): los campos siguen deshabilitados y se maneja la sesión como en la spec 083 (RF-2.6.155.13).

## Fuera de alcance
- Búsqueda de clientes por nombre y tabla general de clientes: el contrato no las tiene.
- Mostrar al operador teléfono, fecha de nacimiento, direcciones, preferencias o viajes del cliente.
- Cambiar qué hacen las herramientas de evaluación (casos de la demostración, control del M6 simulado, consultas de otro módulo): solo cambia su presentación y su ubicación.
- Recorrido integral, capturas finales y documentación de uso: #120.
- Cambios en M2, en su contrato o en su base, y paquetes npm nuevos.

## Criterios de finalización
- La pantalla del operador muestra nombre, apellido, estado y bloqueos, y bloquear y levantar pasan por un diálogo con resumen; cancelar no llama a M2.
- En el modo de desarrollo, «Evaluación» abre su espacio grafito con las herramientas según la identidad y «Volver a la app»; en el modo real no aparece.
- Las pruebas de navegador pasan en 360, 768, 1280 y 1440 píxeles, en claro y oscuro, para Operador y las cuatro herramientas.
- Reintentar un bloqueo sin respuesta o con `5xx` usa la misma `Idempotency-Key` y los mismos datos y no lo duplica; después de un `4xx` que no sea `401` ni `403` el formulario se puede corregir.
- `npm test`, `npm run panel:navegador`, `npm run front:keycloak`, lint, build y `node scripts/spec-check.mjs` en verde, incluidas las pruebas de las specs 071, 072, 083 y 119.
- `panel/DESIGN.md` y `panel/PRODUCT.md` describen el operador y el espacio de evaluación.

## Decisiones
- La ficha del operador muestra nombre, apellido, estado de cuenta y bloqueos. Decidido por Lautaro el 2026-11-28: el nombre sirve para confirmar que es la persona correcta, y lo demás no hace falta para decidir un bloqueo (RNF-19). Alternativas descartadas: el perfil completo, que muestra datos personales que la tarea no usa, y dejarla como hoy, que obliga a bloquear conociendo solo un UUID.
- Bloquear y levantar pasan por un diálogo con resumen, el que ya se usa para eliminar direcciones. Al levantar, el motivo se escribe dentro del diálogo, en un solo paso. Decidido por Lautaro el 2026-11-28. Alternativa descartada: confirmar solo al bloquear.
- El espacio de evaluación es aparte, con barra lateral grafito y acceso «Evaluación» al pie de la barra de la app, como en la maqueta de #119. Decidido por Lautaro el 2026-11-28: separa lo interno de la app, como pide el issue y como separó la 083. Alternativa descartada: mantener el grupo «Herramientas» en el mismo menú.
- Las herramientas siguen dependiendo de la identidad simulada, como hoy: Otro módulo necesita el rol SERVICIO y M6 simulado carga los viajes del cliente de la sesión. Cambiar eso sería cambiar qué hacen, y queda fuera de alcance.
- El UUID consultado sigue en el estado de la pantalla y no en la URL, como hoy (RNF-19.155.1).
- La `Idempotency-Key` del bloqueo sigue la regla de hoy: se conserva ante un error y se descarta tras un éxito. Ante un `5xx`, un tiempo agotado o una respuesta ilegible, los campos se deshabilitan y solo se reintenta con los mismos datos; ante un `4xx` quedan editables. Decidido por Lautaro el 2026-11-29, corrigiendo lo del mismo día después de la revisión del plan: M2 borra la reserva de la clave cuando un alta falla (`src/bd/idempotencia.ts`), así que corregir con la misma clave no da `422`; y un `5xx` puede llegar aunque la base confirmó (`src/bd/transaccion.ts`), así que cambiar los datos ahí podría dar `422` o duplicar. Alternativa descartada: renovar la clave ante un `4xx`, que no cambia nada en M2.
- Con los campos deshabilitados, «Cancelar» y Escape cierran el diálogo, y el formulario ofrece «Reintentar» con el aviso de que el bloqueo pudo haberse registrado. Decidido por Lautaro el 2026-11-29: con M2 caído, el operador no queda atrapado en el diálogo. Alternativa descartada: no dejar cerrar el diálogo hasta un reintento que termine.
- Cerrar el diálogo de levantar descarta el motivo escrito sin preguntar; la guardia lo protege solo al navegar. Decidido por Lautaro el 2026-11-29: cancelar es una decisión explícita, como en Direcciones. Alternativa descartada: pedir otra confirmación dentro del diálogo.
- El diálogo muestra el nombre completo, con salto de línea, y solo la ficha lo recorta. Decidido por Lautaro el 2026-11-29: el diálogo existe para confirmar que es la persona correcta (HU-1), y un nombre recortado puede esconder la diferencia.
- En el modo real, Detalle técnico queda como lo dejó la spec 083 (083/T13 oculta el grupo «Herramientas»): sin enlace en la barra lateral y sin espacio de evaluación, solo por su dirección. Decidido por Lautaro el 2026-11-29: no cambia nada del modo real, y un espacio aparte con una sola herramienta no tiene sentido. Alternativa descartada: agregar el enlace al pie de la barra, que lo mostraría a cualquier usuario real.
- Ante un `4xx` corregible al bloquear, el diálogo muestra el error con solo «Cancelar», que vuelve al formulario editable con la misma clave (RF-2.6.155.8); un levantamiento con `400` deja corregir el motivo en el diálogo, y uno con `404` o `409` deja solo «Cancelar» (RF-2.6.155.7). Delegado por Lautaro el 2026-11-29, tras la segunda y la tercera revisión: el error se lee donde se confirmó, y nunca se ofrece volver a mandar lo que M2 ya no puede aceptar.
- El `422` de clave reutilizada tiene su propio requisito (RF-2.6.155.12) y su aviso en el formulario. Con RF-2.6.155.9 no debería pasar, porque los campos no cambian mientras la clave pudo quedar guardada; queda cubierto por si M2 lo responde igual. Delegado por Lautaro el 2026-11-29.
- Un `401` o `403` en un reintento desde la fase de RF-2.6.155.11 no destraba los campos (RF-2.6.155.13). Delegado por Lautaro el 2026-11-29, tras la tercera revisión: M2 comprueba la autenticación antes que la idempotencia, así que ese rechazo no prueba que el primer intento no se haya guardado.
- El foco al cerrar un diálogo sigue el orden de RNF-15.155.5, que termina en un título que siempre acepta el foco. Delegado por Lautaro el 2026-11-29, tras la tercera revisión: `<dialog>` devuelve el foco al elemento que lo abrió, y si ya no existe, el teclado queda en el cuerpo de la página.
- Las reglas nuevas llevan `.155.`; RF-2.6.83.2 se conserva tal como lo dejó la división del PR #118.
- Buscar otro UUID con cambios sin guardar en el formulario de bloqueo (observación 2 de #171) pasa por la guardia de RNF-15.119.4 (RNF-15.155.6), incluida la fase `incierto` de RF-2.6.155.9 para no descartar por accidente una `Idempotency-Key` pendiente de reintento; buscar el mismo UUID ya consultado no pregunta porque no desmonta el formulario. Alternativa descartada: dejar el cambio de cliente sin guardia o permitir descartar la clave en `incierto` sin confirmar.

## Dudas abiertas
Ninguna.
