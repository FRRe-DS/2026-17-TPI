# Guía — Spec 155 Interfaz rediseñada del operador y espacio de evaluación

## Visión general
- **Qué se construyó.** La pantalla del operador pasa al diseño bordó y marfil de la spec 119. Arriba de la ficha muestra a quién se consulta (solo nombre y apellido), y bloquear o levantar pasan por un diálogo de confirmación que no pierde el foco ni duplica el alta si M2 no contesta. Las cuatro herramientas de evaluación salen del menú de la app y pasan a un espacio propio, con la barra en gris grafito, que en el modo real no existe. M2 no cambia: todo el trabajo está en `panel/` y en sus pruebas.
- **Recorrido: el operador bloquea a un cliente y M2 no contesta.**
  1. `Operador` (`pantallas/operador.tsx`) guarda el UUID buscado en su estado de React, no en la URL (RNF-19.155.1). `BloqueosDelCliente` pide a la vez `obtenerCliente`, `obtenerEstadoCuenta` y `listarBloqueos`, cada uno con su `usarCarga`. Del perfil se queda solo con `nombreDelCliente` (`logica/bloqueos.ts`), que `IdentidadDelCliente` dibuja recortado con «…».
  2. En `NuevoBloqueo`, «Bloquear cliente» llama a `pedir()` del controlador `crearBloqueoNuevo` (`logica/bloqueo-nuevo.ts`, a través de `hooks/usar-bloqueo-nuevo.ts`). Si `validarBloqueo` pasa, la fase va a `confirmando` y se abre `DialogoConfirmar` con `nombreParaConfirmar` completo y `resumenDeBloqueo`.
  3. «Bloquear» llama a `confirmar()`: vuelve a validar (la fecha pudo vencer), pasa a `esperando` y manda `crearBloqueo` con la `Idempotency-Key` de `usarClaveDeIdempotencia`. El servidor del panel reenvía el `POST /api/v1/clientes/{id}/bloqueos` a M2 (`panel/servidor/proxy.ts`).
  4. M2 no responde (o da un `5xx`, o un `2xx` ilegible): `falloDeBloqueo` dice `incierto`. El diálogo muestra el error y «Reintentar». Si la persona cierra, los campos quedan deshabilitados con «El bloqueo pudo haberse registrado: reintentá con los mismos datos.» y un «Reintentar» que reabre el diálogo.
  5. `reintentar()` manda lo mismo con la misma clave y sin validar. M2 devuelve el bloqueo ya guardado o lo crea: un solo bloqueo (RNF-08). El éxito descarta la clave, vacía los campos, avisa «Bloqueo registrado.» y `alCrear()` recarga la cuenta y el historial (RF-2.6.83.2).
  6. Al cerrar el diálogo, `destinoDelFoco` (`logica/foco.ts`) elige el primero en pantalla y habilitado de RNF-15.155.5: campo con error, botón que abrió, «Reintentar» del formulario, «Bloquear cliente» y el título «Bloquear al cliente».
- **Mapa** (archivos de `panel/cliente/src/` salvo que se diga otra cosa):

  | Archivo | Responsabilidad | Requisito |
  |---|---|---|
  | `estilos/variables.css`, `componentes/menu-lateral.tsx` + CSS, `logica/menu.ts` | Tokens grafito, la barra en dos variantes, «Evaluación» y «Volver a la app» | RNF-15.155.2, RNF-15.155.3, RNF-12.155.1 |
  | `componentes/identidad-del-cliente.tsx` + CSS, `logica/bloqueos.ts` (`nombreDelCliente`) | A quién se consulta, solo nombre y apellido, y su falla | RF-2.6.155.1, RF-2.6.155.2, RNF-19.155.1 |
  | `logica/bloqueo-nuevo.ts`, `hooks/usar-bloqueo-nuevo.ts` | Fases del alta, la clave y la fase incierta | RF-2.6.155.3, RF-2.6.155.5 a RF-2.6.155.13 |
  | `componentes/dialogo-confirmar.tsx` + CSS | El diálogo: foco al entrar, sin cancelar mientras espera, «Cancelar» si el error quita o deshabilita la acción, campo opcional | RNF-15.155.4, RF-2.6.155.4 |
  | `logica/foco.ts` | El destino del foco al cerrar | RNF-15.155.5 |
  | `pantallas/operador.tsx` + CSS, `componentes/formulario.tsx` | La pantalla: identidad, alta y levantamiento con diálogo, la guardia (incluye cambio de cliente) | RF-2.6.83.2, RF-2.6.155.1 a RF-2.6.155.13, RNF-15.155.1, RNF-15.155.6 |
  | `pruebas/panel/navegador/rediseno.test.ts`, `operador.test.ts`, `menu-tema.test.ts` | Anchos, temas, axe, 44 px, teclado y foco en el navegador | RNF-07.155.1 |
  | `pruebas/front-keycloak/operador.test.ts` | El modo real con `operador1` | RNF-12.155.1, RNF-15.155.4, RNF-15.155.5 |
  | `panel/DESIGN.md`, `panel/PRODUCT.md` | Lo construido, documentado | RNF-20.155.1 |

- **Decisiones clave** (spec y plan, Decisiones):
  - El alta va en un controlador puro (`crearBloqueoNuevo`), probado sin DOM. Se descartó agregar jsdom o testing-library (RNF-02.155.1).
  - La fase `incierto` traba los campos en vez de generar una clave nueva: cambiar el cuerpo con una clave que M2 pudo guardar daría `422` o un duplicado.
  - El diálogo muestra el nombre completo y solo la ficha lo recorta: confirmar existe para ver que es la persona correcta (Lautaro, 2026-11-29).
  - El foco al cerrar se mueve a mano: `<dialog>` lo devolvería a un botón que ya no existe o está deshabilitado.
  - «Evaluación» lleva a la primera herramienta del rol; no hay pantalla índice.
- **Conceptos.**
  - Idempotencia con `Idempotency-Key`: el mismo pedido con la misma clave devuelve la misma respuesta, y otro cuerpo con esa clave da `422`.
  - `<dialog>` modal con `showModal()`: atrapa el foco, Escape dispara `cancel` y el panel lo maneja para no separar el estado de React del del diálogo.
  - Variables CSS redefinidas por una clase: `.evaluacion` cambia cada `--lateral-*` por su `--evaluacion-*` y la barra no necesita reglas propias.
  - `route.fetch()` y `route.abort()` de Playwright: M2 guarda el alta pero la respuesta no llega, así se fabrica el caso incierto de verdad.
- **Cómo probarlo.**
  1. `docker compose --profile panel up -d --build --wait` y abrir `http://localhost:8083`.
  2. En «Entrar con un rol», «Entrar como OPERADOR»; buscar el UUID de un cliente creado con «Entrar como cliente nuevo».
  3. Bloquear y confirmar en el diálogo. Para ver la fase incierta, en las herramientas del navegador poner la red en «Offline» antes de confirmar.
  4. «Evaluación», al pie de la barra, abre el espacio grafito; «Volver a la app» regresa.
  5. Pruebas: `npm test`, `npm run panel:navegador` y `npm run front:keycloak`.
- **Preguntas de comprobación.**
  1. ¿Por qué un `5xx` al bloquear traba los campos y un `400` no?
  2. ¿Qué pasa con la clave si, en la fase incierta, el reintento recibe un `401`?
  3. ¿Por qué el título «Bloquear al cliente» lleva `tabIndex={-1}`?
  4. ¿Dónde se decide que en el modo real no aparece «Evaluación», y qué prueba lo comprueba?
  5. ¿Por qué el UUID consultado vive en el estado de React y no en el hash?

## Tareas

### T1 — Tokens grafito y menú separado de las herramientas · commit `155/T1`
- Qué cambió:
  - `panel/cliente/src/estilos/variables.css`: siete tokens nuevos, `--evaluacion`, `--evaluacion-hover`, `--evaluacion-texto`, `--evaluacion-suave`, `--evaluacion-regla`, `--evaluacion-activo` y `--evaluacion-activo-texto`, en el claro (`:root`) y en el oscuro (`:root[data-tema='oscuro']`). Tienen los mismos papeles que los `--lateral-*` de la 119, pero en gris grafito. Todavía nada los usa: la barra grafito llega en T2.
  - `panel/cliente/src/logica/menu.ts`:
    - `menuDe(rol)` devuelve solo el menú de la app. Ya no tiene el grupo «Herramientas», y el SERVICIO devuelve `[]`, porque su única pantalla, Otro módulo, es una herramienta.
    - `herramientasDe(rol)` (nueva): para el SERVICIO, Otro módulo («Consultar estado de cuenta») y después Detalle técnico, M6 simulado y Demostración; para los otros tres roles, solo esas tres; sin sesión, `[]`.
    - `esEvaluacion(pantalla)` (nueva): verdadera para las cuatro herramientas. Acepta también `raiz` y `no-encontrada`, porque T2 la llama con `ruta.pantalla`.
    - `entradaDeEvaluacion(rol)` (nueva): la primera herramienta del rol. Es adonde va a llevar el acceso «Evaluación» de T2.
  - `panel/cliente/src/componentes/menu-lateral.tsx`: arma la lista de grupos con `menuDe(rol)` y, solo en el modo de desarrollo, suma al final un grupo «Herramientas» con `herramientasDe(rol)`. Desaparece el filtro por título que tenía en la línea 75 para el modo real.
- Por qué así:
  - El plan pide separar la app de la evaluación (RNF-15.155.2) sin dejar ninguna pantalla sin enlace entre tareas. Por eso el grupo «Herramientas» sigue apareciendo en la barra de desarrollo hasta que T2 lo reemplace por el espacio grafito. Ya no sale de `menuDe`, sino de `herramientasDe`.
  - En el modo real la barra queda igual que antes (RNF-12.155.1): `menuDe` no trae herramientas, y `herramientasDe` no se consulta. Antes se lograba filtrando el grupo por su título; ahora no hace falta filtrar nada.
  - El SERVICIO pierde su grupo «Otro módulo». En desarrollo sigue viendo «Consultar estado de cuenta», primera del grupo «Herramientas», y su inicio sigue siendo `otro-modulo` (`rutas.ts:90`), que no cambia.
  - Los grises: el fondo es un gris azulado oscuro en los dos temas, y el elemento activo es claro en el tema claro y medio en el oscuro, como la bordó. Los contrastes calculados son de 7,8:1 a 15:1, todos por encima de 4,5:1 (RNF-15.155.3).
- Cómo se conecta: `MenuLateral` lo sigue montando `Marco` en los dos modos, con `rol`, `ruta` y `modoReal`. `inicioDe` y `permiteRutaReal` no cambian.
- Tests:
  - `pruebas/panel/unitarias/menu.test.ts`:
    - Se reescriben cinco pruebas de la 072, la 083 y la 119 que esperaban herramientas en `menuDe`. Sus títulos nuevos son: «el CLIENTE ve su cuenta, empezando por Inicio (spec 119, T6), sin las herramientas (spec 155)»; «el OPERADOR ve los bloqueos; el SERVICIO, ningún grupo; el CONDUCTOR, el perfil (spec 155)»; «la pantalla de inicio de %s está en su menú o en sus herramientas, y «Ingresar» no»; «toda pantalla, salvo «Calificar» (se llega desde el historial), está en algún menú o en las herramientas de algún rol»; y «la «Demostración» está en las herramientas de los cuatro roles y no sin sesión (spec 072, T14; spec 155)».
    - «ninguna etiqueta se repite» mira también dentro de las herramientas.
    - Nuevas: ningún rol tiene «Herramientas» en `menuDe`; `herramientasDe` por rol y sin sesión; ninguna herramienta repite una pantalla del menú de la app; `esEvaluacion` para todas las pantallas, la raíz y una ruta no encontrada; `entradaDeEvaluacion` para los cuatro roles.
  - `pruebas/panel/unitarias/otro-modulo.test.ts:23-31`: «Consultar estado de cuenta» está en `herramientasDe('SERVICIO')` y `menuDe('SERVICIO')` es `[]`.
  - `pruebas/panel/unitarias/contraste.test.ts`: suma los pares de la barra grafito con los mismos papeles que la bordó. Exige 4,5:1 para el texto sobre el fondo y sobre el hover, para `--evaluacion-suave` sobre el fondo y para el texto del elemento activo; exige 3:1 para el texto como anillo de foco. `--evaluacion-regla` queda como decorativo.
  - `npm test` (6213), `npm run panel:navegador` (298), `npm run front:keycloak` (5), lint y build en verde. Ninguna prueba de navegador dependía del grupo «Otro módulo» del SERVICIO.
- Para mirar con atención:
  - El grupo «Herramientas» que dibuja `menu-lateral.tsx` en desarrollo es provisorio. T2 lo saca de la barra de la app y lo deja solo en la variante grafito, con el acceso «Evaluación» al pie.
  - `esEvaluacion` convierte `ruta.pantalla` a `Pantalla` para consultar el conjunto. Con `raiz` o `no-encontrada` el resultado es `false`, y la prueba lo cubre.

### T2 — Barra lateral con la variante de evaluación · commit `155/T2`
- Qué cambió:
  - `panel/cliente/src/componentes/menu-lateral.tsx`:
    - Calcula `enEvaluacion`: con sesión, en el modo de desarrollo y en una pantalla para la que `esEvaluacion` es verdadera. El `<aside>` lleva `data-espacio="app"` o `"evaluacion"` y, en evaluación, la clase grafito.
    - En la app dibuja `menuDe(rol)`. En evaluación dibuja un solo grupo «Herramientas» con `herramientasDe(rol)` y, debajo de la marca, la etiqueta «Evaluación».
    - Al pie, sobre el selector de tema, va un enlace que cambia de espacio: «Evaluación» hacia `entradaDeEvaluacion(rol)` desde la app, o «Volver a la app» hacia `inicioDe(rol)` desde la evaluación. Este último no aparece si `menuDe(rol)` está vacío, que es el caso del SERVICIO. Los dos usan el mismo `alElegir` que las secciones, así cierran el menú del teléfono.
    - En el modo real `herramientas` queda vacío, así que no hay variante grafito ni enlace al pie, y Detalle técnico abierto por su dirección muestra la barra de la app.
  - `menu-lateral.module.css`:
    - `.evaluacion` redefine los siete `--lateral-*` con los `--evaluacion-*` de T1. Todas las demás reglas de la barra siguen iguales.
    - `.espacio` es la etiqueta: queda debajo de la marca en la notebook y entre la marca y «Menú» en el teléfono.
    - `.cambio` es el enlace del pie: mide como un elemento del menú y lleva borde, para que se lea como un cambio de espacio y no como una sección.
- Por qué así:
  - Redefinir los tokens en la clase, en lugar de copiar las reglas en grafito, deja un solo juego de reglas para las dos barras. El contraste lo garantizan los pares de `contraste.test.ts` de T1. Así el menú del teléfono, Escape, el foco y el selector de tema valen igual en los dos espacios (RNF-15.155.3, plan, Decisiones).
  - `data-espacio` no tiene estilo. Sirve para que las pruebas sepan en qué variante está la barra sin depender del nombre de clase que genera CSS Modules.
  - En el espacio de evaluación el grupo conserva el título «Herramientas». La etiqueta «Evaluación» ya nombra el espacio, y el título del grupo dice qué son sus enlaces.
  - Los íconos del pie (una grilla y una flecha) son trazos propios, como los del menú de la 119.
- Cómo se conecta: `Marco` monta `MenuLateral` igual que antes, con `rol`, `ruta` y `modoReal`. `inicioDe` y `marcadaEn` no cambian, y la herramienta actual se marca con `aria-current` como cualquier sección.
- Tests:
  - `pruebas/panel/integracion/espacio-evaluacion.test.ts` (nuevo) dibuja `MenuLateral` estático y comprueba:
    - en la app, con CLIENTE, OPERADOR y CONDUCTOR: «Evaluación» hacia Detalle técnico, después de las secciones y antes del selector de tema, y ningún otro enlace a herramientas;
    - con cada una de las cuatro herramientas, la variante de evaluación;
    - el CLIENTE en evaluación: la etiqueta, las tres herramientas, la actual marcada y «Volver a la app» hacia Inicio, sin su cuenta;
    - el OPERADOR vuelve a sus bloqueos y el CONDUCTOR a su perfil, con las tres herramientas generales;
    - el SERVICIO: Otro módulo primero y sin «Volver a la app»;
    - en el modo real, ni «Evaluación» ni herramientas, y Detalle técnico con la barra de la app;
    - sin sesión, solo «Ingresar».
  - `pruebas/panel/navegador/menu-tema.test.ts` suma un bloque para el espacio de evaluación:
    - a 1280 px, «Evaluación» lleva a Detalle técnico con el fondo de la barra igual al de `--evaluacion`, y «Volver a la app» lleva a Inicio con otro fondo;
    - a 360 px, «Menú» despliega las herramientas, «Volver a la app» y el selector de tema, sin las secciones de la cuenta, y Escape lo cierra y devuelve el foco a «Menú»;
    - a 360 px, elegir una herramienta cierra el menú y deja el foco en el título de la pantalla nueva;
    - el tema oscuro dentro del espacio, con la barra todavía en grafito.
  - `npm test` (6230), `npm run panel:navegador` (302), `npm run front:keycloak` (5), lint y build en verde.
- Para mirar con atención:
  - La primera prueba de navegador fallaba a veces: después de un clic en el menú, `esperarPantalla` daba por cargada la pantalla anterior, porque un cambio de hash no reinicia `networkidle`. Es la misma trampa que anota la guía de la 119 (T3). Ahora espera el título nuevo, y pasó tres veces seguidas.
  - **Fallo intermitente sin identificar:** una corrida de `npm test` dio `1 failed | 6229 passed` y no guardé la salida. Las dos siguientes, con salida guardada, dieron 6230 en verde. Ninguna prueba unitaria ni de integración depende de la barra salvo `espacio-evaluacion.test.ts`, que pasó en todas las corridas. Es el mismo tipo de fallo suelto que anotan `docs/guias/136-pruebas-inestables.md` y la guía de la 119.

### T3 — Lógica de la confirmación y de los errores · commit `155/T3`
- Qué cambió (`panel/cliente/src/logica/bloqueos.ts`, todo puro):
  - `nombreParaConfirmar(perfil, clienteId)`: el nombre y el apellido completos, separados por un espacio y sin los espacios de los extremos. Sin perfil, el UUID. Recibe solo `nombre` y `apellido`, no el perfil entero (RNF-19.155.1).
  - `resumenDeBloqueo(campos)`: `{ motivo, vigencia }`. El motivo va sin los espacios de los extremos; la vigencia es «Hasta el 2026-12-31 23:59» o «Hasta que se levante».
  - `falloDeBloqueo(error)`: `'corregible'` para un `4xx` con respuesta; `'incierto'` para todo lo demás (sin respuesta, incluido el `504` del panel; un `5xx`; un `2xx` que no se pudo leer).
  - `trasFalloDeLevantamiento(error)`: `'reintentar'` sin respuesta o con un `5xx`, `'corregir'` con un `400` y `'cancelar'` en el resto. Su tipo, `TrasElError`, es el que T6 usa para la prop `trasElError` de `DialogoConfirmar`.
  - `AVISO_CLAVE_REUTILIZADA`: el texto literal de RF-2.6.155.12. `mensajeDeBloqueo` lo devuelve para el `422` `/errores/idempotencia-reutilizada`, en lugar del texto anterior («Este bloqueo ya se registró con otros datos…»).
- Por qué así:
  - El nombre no se recorta porque el diálogo sirve para confirmar que es la persona correcta (RF-2.6.155.10, Decisiones de la spec).
  - La fecha del resumen es la del campo `datetime-local`, en la hora del operador, y no el instante UTC que viaja a M2: es lo que el operador escribió y lo que confirma. La lista de bloqueos sigue mostrando la hora UTC con `textoDeVigencia` (`logica/cuenta.ts`), como hoy.
  - `falloDeBloqueo` decide por el código y no por el `type`, porque casi todos los errores de M2 son `about:blank` (plan, Decisiones). El `422` de clave reutilizada también sale «corregible»: su rama propia la mira antes el controlador de T5.
  - `trasFalloDeLevantamiento` reemplaza a `sePuedeReintentar` de `pantallas/operador.tsx:36`, que T7 elimina. Da lo mismo para «Reintentar» y suma la diferencia entre corregir (`400`) y cancelar (`404`, `409`).
- Cómo se conecta: todavía nada las usa. `nombreParaConfirmar` y `resumenDeBloqueo` los dibuja el diálogo de T6; `falloDeBloqueo` lo usa el controlador de T5; `trasFalloDeLevantamiento`, el diálogo de levantar de T7.
- Tests:
  - `pruebas/panel/unitarias/bloqueos.test.ts`:
    - el nombre con perfil, sin perfil y con 100 + 100 caracteres;
    - el resumen con fecha, sin fecha y con un motivo de 500 caracteres;
    - `falloDeBloqueo` con `400`, `401`, `403`, `404` y `422` (también el de clave reutilizada) como corregibles, y con `500`, `503`, el `504` del panel, sin conexión y un `201` ilegible como inciertos;
    - `trasFalloDeLevantamiento` con `400`, `404`, los dos `409`, `503` y sin conexión;
    - el aviso literal, también a través de `mensajeDeBloqueo`. El caso de la línea 103 pasa a esperar ese texto.
  - `pruebas/panel/integracion/pantalla-operador.test.ts:230`: el `422` de clave reutilizada contra M2 real da el aviso nuevo.
  - `npm test` (6252), lint y build en verde. No corrí `panel:navegador` ni `front:keycloak`: la tarea no toca pantallas y ninguna prueba de navegador busca el texto anterior.
- Para mirar con atención:
  - La falta de conexión y el `504` del panel llegan con el mismo error: `m2NoResponde` sirve para el `504`, el tiempo agotado y la conexión que no se abrió. Por eso la prueba «sin conexión» usa ese mismo error.
  - Un `2xx` ilegible al levantar da `'cancelar'`, como dice el plan y como hacía `sePuedeReintentar`. El levantamiento pudo aplicarse, y el diálogo no recarga la lista en ese caso. Es raro (M2 respondió bien y el cuerpo no se pudo leer), pero queda anotado por si T7 quiere recargar también ahí.

### T4 — Identidad del cliente en la ficha · commit `155/T4`
- Qué cambió:
  - `panel/cliente/src/logica/bloqueos.ts`: tipo `NombreDelCliente` y función `nombreDelCliente(perfil)`, que se queda solo con `nombre` y `apellido`. `nombreParaConfirmar` pasa a recibir ese mismo tipo.
  - `panel/cliente/src/componentes/identidad-del-cliente.tsx` + `.module.css` (nuevos): `IdentidadDelCliente` recibe `clienteId`, el `estado` de una carga y `alReintentar`, y dibuja:
    - con el perfil: la etiqueta «Cliente consultado» y, debajo, nombre y apellido en una sola línea, con «…» por CSS (`white-space: nowrap`, `text-overflow: ellipsis`). El texto completo queda en el DOM;
    - si falló: el UUID en su lugar, el error de M2 con «No se pudo obtener el nombre del cliente.» y «Reintentar», dentro de un `role="alert"`;
    - mientras carga: «Cargando…» con `aria-busy`, del alto del nombre, para que la ficha no salte cuando llega.
  - `panel/cliente/src/pantallas/operador.tsx`: `BloqueosDelCliente` carga el perfil con `usarCarga` y lo pasa por `nombreDelCliente` antes de guardarlo, y dibuja la identidad arriba de `FichaDeCuenta`. No la dibuja si la cuenta dio `404`, porque la ficha ya dice «No hay un cliente con ese UUID.».
  - `panel/cliente/src/pantallas/operador.module.css`: `.operador` y `.cliente` pasan a `grid-template-columns: minmax(0, 1fr)`.
- Por qué así:
  - El perfil entero no entra al estado de React: la carga ya devuelve solo nombre y apellido (RF-2.6.155.1, RNF-19.155.1). Así el teléfono y la fecha de nacimiento no se pueden dibujar ni por error.
  - La carga del perfil no depende de `version`: bloquear o levantar no cambia el nombre, y no hace falta volver a pedirlo.
  - El perfil tiene su propia carga y su propio «Reintentar». Si falla, la ficha, el formulario y el historial siguen como hoy (RF-2.6.155.2), porque lo que decide si se muestran sigue siendo la cuenta.
  - El nombre no se publica para el encabezado: `perfil-actual` es el nombre de quien usa el panel, y acá es el del cliente consultado.
  - Una línea con «…» en lugar de dos con `line-clamp`: es lo más simple que no desborda, y el diálogo de bloqueo de T6 muestra el nombre entero (RF-2.6.155.10).
  - `minmax(0, 1fr)`: con una columna implícita `auto`, cada grilla de la cadena (`.cliente` dentro de `.operador`) calcula su ancho mínimo con el contenido, y la línea sin cortes del nombre podría estirarlas a 360 px. Lo puse por ese razonamiento, sin probar antes la variante sin él; la prueba de valores máximos confirma que así no desborda.
- Cómo se conecta: `NuevoBloqueo` todavía no usa el nombre. En T6, `BloqueosDelCliente` le pasa `perfil.estado.datos` (o `undefined` si no cargó) para `nombreParaConfirmar`.
- Tests:
  - `pruebas/panel/unitarias/bloqueos.test.ts`: `nombreDelCliente` con el perfil entero devuelve exactamente `{ nombre, apellido }`.
  - `pruebas/panel/unitarias/componentes.test.ts`, bloque nuevo de `IdentidadDelCliente`:
    - con el perfil entero, nombre y apellido sin teléfono ni fecha de nacimiento, y sin «Reintentar» ni alerta;
    - con 100 + 100 caracteres, los dos completos en el HTML y sin «…» escrito, y el CSS con `text-overflow: ellipsis`;
    - si falló, el UUID, «M2 no responde», `role="alert"` y «Reintentar» habilitado;
    - mientras carga, `aria-busy` sin «Reintentar» ni UUID;
    - ni `operador.tsx` ni el componente mencionan `perfil-actual`.
  - `pruebas/panel/integracion/pantalla-operador.test.ts`, con M2 real: el OPERADOR lee el perfil ajeno y `nombreDelCliente` deja solo nombre y apellido; el perfil de un UUID que no existe da `404`, como la cuenta. La prueba del `404` de la cuenta sigue igual.
  - `npm test` (6260), `npm run panel:navegador` (302), `npm run front:keycloak` (5), lint, build y `panel:build` en verde.
  - La prueba de valores máximos de `navegador/estados.test.ts` ya consultaba como operador un cliente con nombre y apellido de 100 caracteres en los cuatro anchos: ahora pasa por la identidad y sigue sin desborde horizontal.
- Para mirar con atención:
  - `sesion.test.ts:40` de `front-keycloak` cuenta como «perfil propio» todo pedido a `/api/v1/clientes/0be00000…`. El cliente que consulta el operador ahí es `d0b00000…`, así que el pedido nuevo de la identidad no entra en ese filtro. Si alguien cambia esos UUID, la prueba va a fallar por la identidad.
  - Con M2 detenido, la pantalla del operador muestra ahora dos «Reintentar» (identidad y cuenta) en lugar de uno. La prueba de `navegador/estados.test.ts` ya los toca de a uno.
  - T8 mide el recorte a 360 px con su prueba propia; esta tarea no la adelanta.

### T5 — Controlador del alta de un bloqueo · commit `155/T5`
- Qué cambió:
  - `panel/cliente/src/logica/bloqueo-nuevo.ts` (nuevo), sin React:
    - `crearBloqueoNuevo({ crear, alCrear, clave, ahora })` implementa las fases del plan: `editando`, `confirmando`, `esperando`, `rechazado`, `incierto` (con el diálogo abierto o cerrado) y `hecho`. Sus métodos son `cambiar`, `pedir`, `cancelar`, `reabrir`, `confirmar`, `reintentar` y `detener`.
    - El estado es `{ fase, campos, erroresDeCampo, dialogoAbierto, camposTrabados, error?, aviso? }`. `camposTrabados` es verdadero en `incierto` y mientras espera un reintento; `aviso` es «Bloqueo registrado.» (`AVISO_BLOQUEO_REGISTRADO`) en `hecho` o el aviso de RF-2.6.155.12 en `editando`.
    - `accionDelDialogo(estado)` da el `EstadoAccion` que recibe `DialogoConfirmar`, y `trasElErrorDelAlta(estado)` da `'reintentar'` en `incierto` y `'cancelar'` en `rechazado`. Las dos son para T6.
  - `panel/cliente/src/hooks/usar-bloqueo-nuevo.ts` (nuevo): conecta el controlador con `useSyncExternalStore` y con `usarClaveDeIdempotencia`, usa las opciones del último render y, con la sesión vencida del modo real (`ContextoSesionEditable`), `confirmar` y `reintentar` no llaman a M2, como `usarAccion`. Ninguna pantalla lo usa todavía.
  - `panel/cliente/src/logica/estados.ts`: exporta `comoErrorDeApi` y `esCancelacion`, que el controlador usa igual que `crearAccion`. No cambia lo que hacen.
- Por qué así:
  - `cambiar` y `pedir` solo valen en `editando` y `hecho`. En `incierto` no hacen nada, y eso es lo que traba los campos (RF-2.6.155.9): ni la pantalla puede mandar otro cuerpo con la clave que M2 pudo haber guardado.
  - El `422` de clave reutilizada se mira antes que la regla de los `4xx`, también en un reintento: descarta la clave, recarga y vuelve a `editando` con el aviso y lo escrito (RF-2.6.155.12). Conservar lo escrito deja revisar el historial antes de decidir.
  - Un `401` o un `403` solo cuentan como «corregibles» en el primer intento. En un reintento dejan `incierto`, porque M2 mira la sesión antes que la clave y no dicen nada del primer intento (RF-2.6.155.13).
  - Un error que no es de M2 (un fallo del panel) sale como `estado: 0` y cae en `incierto`: si no se sabe qué pasó, se traba.
  - Después del primer `pedir`, los errores de campo se recalculan al escribir, como hacía `NuevoBloqueo` con `intentado`.
  - El estado no lleva `error` ni `aviso` cuando no hay: así las pruebas distinguen «sin error» de «error vacío».
- Cómo se conecta: T6 reemplaza en `NuevoBloqueo` el `usarAccion` de hoy por `usarBloqueoNuevo({ crear: (campos, clave, senal) => api.crearBloqueo(clienteId, cuerpoDeBloqueo(campos), clave, { senal }), alCrear })`.
- Tests:
  - `pruebas/panel/unitarias/bloqueo-nuevo.test.ts` (nuevo, 43 casos), con un `crear` simulado y un reloj inyectado:
    - editar, pedir con errores (sin llamar) y con datos válidos (diálogo abierto, sin llamar);
    - `cancelar` desde el diálogo deja lo escrito y la clave, y mientras espera no cancela;
    - `confirmar` manda los campos con la clave; un segundo `confirmar` mientras espera no llama otra vez; con la fecha vencida en el diálogo, vuelve a `editando` con el error y sin llamar; fuera del diálogo no hace nada;
    - un éxito descarta la clave, vacía los campos, avisa y recarga; el siguiente bloqueo va con otra clave;
    - `400`, `401`, `403`, `404` y `422` llevan a `rechazado`; `cancelar` vuelve a editar y el próximo envío lleva la misma clave;
    - el `422` de clave reutilizada en el primer intento y en un reintento, y que el envío siguiente va con clave nueva;
    - `500`, `503`, sin respuesta, un `201` ilegible y un error del panel llevan a `incierto`; ahí `cambiar` y `pedir` no tienen efecto; cerrar y reabrir; con el diálogo cerrado no se reintenta;
    - `reintentar` manda lo mismo con la misma clave, no vuelve a validar, no se cancela mientras espera; `401` y `403` lo dejan `incierto`, otra respuesta incierta también, y otro `4xx` destraba;
    - `detener` cancela el pedido y no avisa más; el estado conserva el mismo objeto si nada cambió;
    - `accionDelDialogo` y `trasElErrorDelAlta` para cada fase.
  - `pruebas/panel/integracion/pantalla-operador.test.ts`: la copia `formulario()` se reemplazó por `alta()`, que arma el controlador como lo va a armar la pantalla. Con M2 real:
    - confirmar crea un solo bloqueo, avisa y recarga;
    - dos `confirmar` seguidos mandan un solo pedido (antes «dos toques seguidos»);
    - la respuesta perdida (`504` después de que M2 guardó) traba los campos y el reintento va con la misma clave (antes con `crearAccion`);
    - un `503` después de que M2 guardó: el reintento recibe el mismo `bloqueoId` y queda una sola fila;
    - un `422` de fecha vencida (el panel la aceptó con el reloj atrasado 48 horas), la corrección sin fecha va con la misma clave y M2 la registra.
  - `npm test` (6306), lint, build y `panel:build` en verde. No corrí `panel:navegador` ni `front:keycloak`: ninguna pantalla cambia.
- Para mirar con atención:
  - Escribí la prueba unitaria antes del código, pero no la corrí en rojo hasta tener el módulo. La corrí después apartando `bloqueo-nuevo.ts`: falla porque no encuentra el módulo, y con él pasan los 43 casos.
  - El `tsc` de `tsconfig.json` de la raíz marca errores de tipos en 20 archivos de prueba que ya estaban en `main`. Ninguno es de esta tarea, y no es un check de CI (`npm run build` usa `tsconfig.build.json`).

### T6 — Bloquear con diálogo · commit `155/T6`
- Qué cambió:
  - `componentes/dialogo-confirmar.tsx`: tres props opcionales.
    - `mensajeDelError`: la frase de la pantalla encima del error de M2.
    - `textoEsperando`: el texto del botón mientras espera («Bloqueando…»).
    - `trasElError`: `'reintentar'` (lo de siempre, y el valor por defecto), `'corregir'` (el botón conserva el verbo de la acción, para T7) o `'cancelar'` (sin botón de confirmar, y el foco pasa a «Cancelar», RNF-15.155.4).
  - `componentes/formulario.tsx`: `Campo` acepta `deshabilitado`; `Formulario` acepta `refDelTitulo` (su `<h2>` con `tabIndex={-1}`) y `refReintentar`.
  - `componentes/error-de-m2.tsx` acepta `refReintentar`, y `componentes/boton-accion.tsx` acepta `ref` (React 19 lo deja pasar como prop). Las dos sirven para llevar el foco al «Reintentar» del formulario y a «Bloquear cliente».
  - `logica/foco.ts` (nuevo): `destinoDelFoco(candidatos)` da el primero que está en la página, se ve y no está deshabilitado; si ninguno, el último. No toca el DOM: recibe objetos con `isConnected`, `checkVisibility`, `focus` y, si son controles, `disabled`.
  - `logica/bloqueo-nuevo.ts`: `pedir()` devuelve los errores que encontró (para llevar el foco al campo) y suma `AVISO_ALTA_INCIERTA`, el texto de RF-2.6.155.11.
  - `pantallas/operador.tsx`, `NuevoBloqueo`:
    - usa `usarBloqueoNuevo` en lugar de `usarAccion` y `usarClaveDeIdempotencia`, y recibe de `BloqueosDelCliente` el nombre cargado en T4;
    - «Bloquear cliente» valida y abre «Confirmar el bloqueo», con el cliente (`nombreParaConfirmar`), el motivo y el fin (`resumenDeBloqueo`) en una lista que parte las palabras largas;
    - el diálogo recibe `accionDelDialogo` y `trasElErrorDelAlta`; en `incierto`, su botón dice «Reintentar» y llama a `reintentar`;
    - en `incierto` los campos y «Bloquear cliente» quedan deshabilitados; con el diálogo cerrado, el formulario muestra el error de M2 con el aviso de RF-2.6.155.11 y un «Reintentar» que lo vuelve a abrir;
    - la región `aria-live` de debajo del formulario dice «Bloqueo registrado.» o el aviso de RF-2.6.155.12;
    - se registra en la guardia mientras los campos difieren de `BLOQUEO_NUEVO`;
    - al cerrarse el diálogo, un efecto lleva el foco con `destinoDelFoco` a: el campo con error, quien abrió el diálogo, el «Reintentar» del formulario, «Bloquear cliente» y el título «Bloquear al cliente».
  - `pantallas/operador.module.css`: `.resumen`, la lista del diálogo.
- Por qué así:
  - El efecto del foco corre después del de `DialogoConfirmar`, que es su hijo: `<dialog>` ya devolvió el foco a quien lo abrió, y el efecto lo corrige solo si ese destino ya no sirve (RNF-15.155.5).
  - El «Reintentar» del formulario usa el bloque de error de siempre (`Formulario` con `error`, `mensajeDelError` y `alReintentar`) para verse como los demás errores. Por eso hacía falta llegar a su botón con `refReintentar`.
  - En `incierto`, el diálogo también muestra el aviso de RF-2.6.155.11 como frase del error, porque `mensajeDeBloqueo` no tiene texto para un `5xx` ni para la falta de respuesta.
  - El botón del formulario ya no espera: mientras M2 contesta, el diálogo modal tapa el formulario y el «Bloqueando…» está en el diálogo. Así no hay dos botones «Bloqueando…».
  - El aviso de RF-2.6.155.12 va en la misma región `aria-live` que «Bloqueo registrado.», como pide el requisito.
- Cómo se conecta: el levantamiento todavía usa el formulario dentro de la fila y `sePuedeReintentar`; T7 lo pasa a `DialogoConfirmar` con `campo` y `trasElError={trasFalloDeLevantamiento(...)}`.
- Tests:
  - `pruebas/panel/navegador/operador.test.ts` (nuevo, escrito antes del código: 9 de 10 en rojo; el del encabezado ya pasaba por T4):
    - el nombre de 100 + 100 caracteres y el motivo de 500 en el diálogo, sin desborde a 360 px;
    - el foco en «Cancelar» al abrir; Escape cierra sin `POST`, con lo escrito y el foco en «Bloquear cliente»; «Cancelar» también;
    - «Bloqueando…» y «Cancelar» deshabilitados mientras espera, y después «Bloqueo registrado.»;
    - un `400` fabricado con `route.fulfill`: el error en el diálogo, solo «Cancelar» con el foco, y al cancelar el formulario editable;
    - una respuesta perdida (`route.fetch()` y `abort`): campos y «Bloquear cliente» deshabilitados, el aviso y «Reintentar» con el foco; el reintento real va con la misma clave y M2 tiene un solo bloqueo;
    - reabrir desde ese «Reintentar» y recibir un `400`: al cancelar, campos editables y el foco en «Bloquear cliente»;
    - la fecha que vence con el diálogo abierto (`page.clock.setFixedTime`): sin `POST`, el diálogo se cierra y el foco va al campo con el error;
    - con un motivo escrito, «Evaluación» pide confirmación y cancelar deja lo escrito;
    - la identidad muestra al cliente, el encabezado sigue con `operador-1` y la URL no lleva el UUID.
  - `pruebas/panel/unitarias/componentes.test.ts`: `DialogoConfirmar` sin las props nuevas, en espera, inactivo y fallido, se compara carácter por carácter con lo que dibujaba antes de esta tarea (volcado al empezarla); además `textoEsperando`, `mensajeDelError`, los tres `trasElError`, `Campo` deshabilitado, `refDelTitulo` y `BotonAccion` con `ref`.
  - `pruebas/panel/unitarias/foco.test.ts` (nuevo): `destinoDelFoco` con objetos simulados.
  - `pruebas/panel/unitarias/bloqueo-nuevo.test.ts`: `pedir` devuelve los errores.
  - Reescritas para confirmar en el diálogo: `navegador/estados.test.ts` («bloquear avisa «Bloqueo registrado.»…») y `front-keycloak/sesion.test.ts:45`.
  - `npm test` (6322), `npm run panel:navegador` (312), `npm run front:keycloak` (5), lint y build en verde.
- Para mirar con atención:
  - En la corrida completa de `panel:navegador`, `demostracion.test.ts` no arrancó por `EADDRINUSE`: `puertoLibre()` de `ayudas/panel-con-m2.ts` suelta el puerto antes de escuchar, y otro archivo que corre en paralelo puede tomarlo en el medio. Sola pasó (17). Es de las ayudas, no de esta spec, y no lo toqué; cuenta como una inestabilidad más para `docs/guias/136-pruebas-inestables.md`.
  - Un `<dialog>` cerrado sigue en el DOM con su texto: en las pruebas, el nombre y el aviso se buscan dentro de la región o del formulario, no en toda la página.

### T7 — Levantar con diálogo y motivo · commit `155/T7`
- Qué cambió:
  - `componentes/dialogo-confirmar.tsx` + CSS: acepta `campo`, que va entre el mensaje y los botones. Con él, «Cancelar» pierde el `autoFocus` y, al abrir, el foco va al primer control del campo. Sin `campo` se dibuja igual que antes (la comparación literal de T6 lo sigue comprobando).
  - `pantallas/operador.tsx`:
    - «Levantar» abre un solo `DialogoConfirmar` «Levantar el bloqueo», con el motivo del bloqueo y el campo «Motivo del levantamiento». El formulario ya no está dentro de la fila: `FilaDeBloqueo` solo tiene su botón y `FormularioDeLevantar` desapareció;
    - el diálogo dice «Levantando…» mientras espera y usa `mensajeDeBloqueo` como frase del error;
    - `trasElError` es `trasFalloDeLevantamiento(error)`: «Reintentar» ante un `5xx` o sin respuesta, «Levantar» para corregir ante un `400`, y solo «Cancelar» ante `404` y los dos `409`, que además recargan la cuenta y el historial;
    - un motivo inválido se marca junto al campo, con el foco ahí, y no se pide nada; «Cancelar» o Escape descartan lo escrito;
    - al cerrar, el foco va con `destinoDelFoco` al «Levantar» que abrió el diálogo (su `ref` lo pasa la fila) o al título «Historial de bloqueos» (`tabIndex={-1}`); después de un éxito va directo al título;
    - con el diálogo abierto y un motivo escrito, se registra en la guardia;
    - se eliminó `sePuedeReintentar`, y con ella el bloque de error que había entre el formulario de bloqueo y el historial;
    - la región `aria-live` del levantamiento solo lee «Bloqueo levantado.»: el error ya está en el diálogo, con `role="alert"`.
  - `pantallas/operador.module.css`: sin `.errorAlLevantar`; el motivo del bloqueo en el diálogo usa la `.resumen` de T6.
- Por qué así:
  - Un solo diálogo para todas las filas, con el bloqueo elegido en el estado: la fila puede desaparecer al recargar sin llevarse el diálogo ni su error.
  - El botón del diálogo llama siempre a validar y mandar lo que hay en el campo. Tras un `5xx` eso es lo mismo que repetir el pedido; tras un `400`, manda lo corregido. Levantar no lleva clave: es un `PATCH`, y repetirlo da `409`.
  - Un `2xx` que no se pudo leer también recarga, como anotó T3: el levantamiento pudo aplicarse, y la lista dice la verdad. El diálogo deja solo «Cancelar», igual que antes.
  - El éxito manda el foco al título sin probar el «Levantar» primero: ese botón está por desaparecer con la recarga, pero en el render en que se cierra el diálogo puede seguir conectado.
- Cómo se conecta: `NuevoBloqueo` (T6) no cambia. T8 suma el diálogo de levantar a las pruebas de anchos, temas y axe de `rediseno.test.ts`.
- Tests:
  - `pruebas/panel/navegador/operador.test.ts` suma siete casos, escritos antes del código (los siete en rojo):
    - el motivo del bloqueo en el diálogo, el foco en el campo, Escape sin `PATCH`, el foco de vuelta en «Levantar», y al reabrir el campo vacío;
    - ningún campo dentro de las filas, y un motivo vacío marcado junto al campo sin pedir nada;
    - motivos de 500 caracteres, el del bloqueo y el del levantamiento, sin desborde a 360 px;
    - «Levantando…» deshabilitado, «Bloqueo levantado.», sin «Levantar» en la lista y el foco en «Historial de bloqueos»;
    - un `400` fabricado: «Cancelar» y «Levantar», el campo editable, y lo corregido llega a M2;
    - un `409` real (otro operador lo levantó con el diálogo abierto): «Ese bloqueo ya estaba levantado.», solo «Cancelar» con el foco, la lista recargada y el foco en «Historial de bloqueos» al cerrar;
    - «atrás» con el diálogo abierto y un motivo escrito: la guardia pregunta, y al cancelar siguen el diálogo y lo escrito.
  - `pruebas/panel/unitarias/componentes.test.ts`: `campo` va entre el mensaje y los botones, fuera de la descripción del diálogo, y sin `autofocus` en «Cancelar».
  - `navegador/estados.test.ts` («Cancelar» al levantar no pide nada a M2) pasó sin cambios: busca los botones por su nombre, y el formulario de la fila no aparecía en la prueba. `pantalla-operador.test.ts` prueba los dos `409` contra la API y tampoco cambió.
  - `npm test` (6323), `npm run panel:navegador` (319), `npm run front:keycloak` (5), lint y build en verde.
- Para mirar con atención:
  - El aviso «Bloqueo levantado.» es una región aparte de la de «Bloqueo registrado.», como antes: las dos acciones pueden avisar en la misma pantalla.

### T8 — Pruebas de navegador del rediseño · commit `155/T8`
- Qué cambió:
  - `pruebas/panel/navegador/rediseno.test.ts`: el bloque «operador y evaluación», que solo pedía contraste (RNF-15.119.8), pasa a las mismas comprobaciones que las pantallas del cliente. En 360, 768, 1280 y 1440 px, en claro y en oscuro, verifica que no hay desplazamiento horizontal, que los controles miden al menos 44 px y que axe no marca violaciones serias ni críticas. El contraste es una de ellas.
    - Operador con el cliente de `prepararCliente` consultado (identidad, ficha, formulario y un bloqueo vigente), y después con cada diálogo abierto: «Confirmar el bloqueo» y «Levantar el bloqueo». Ninguno se confirma.
    - Las cuatro herramientas comprueban además que están en el espacio de evaluación (`data-espacio="evaluacion"`). Otro módulo se abre con el rol SERVICIO; las demás, con el cliente.
    - `medirEnCadaAncho` junta las tres comprobaciones; `terminarEntrada` espera la transición de entrada del diálogo antes de medir.
  - `pruebas/panel/navegador/operador.test.ts`, bloque «identidad del cliente y URL»:
    - a 360 px, nombre y apellido de 100 + 100 caracteres sin espacios: el texto se recorta con `text-overflow: ellipsis` en una sola línea, no pasa del borde de la ventana, no hay desborde y el texto completo sigue en el DOM;
    - en un recorrido completo (consultar, bloquear y levantar), ninguna URL del marco principal ni `history.state` llevan el UUID consultado.
- Por qué así:
  - El caso de la 119 que solo medía contraste quedaba de más: el contraste ya es una violación seria de axe, así que las comprobaciones nuevas lo incluyen.
  - Los diálogos se miden en los cuatro anchos sin cerrarlos: cambiar el tamaño de la ventana no los cierra, y así cada uno se abre una sola vez por tema.
  - La URL se sigue con `framenavigated` desde la primera carga, y no solo al final como en T6: así un hash con el UUID, aunque se reemplace después, también hace fallar la prueba.
- Cómo se conecta: completa RNF-07.155.1 en el navegador. El menú del teléfono y el selector de tema dentro del espacio de evaluación ya los prueba `menu-tema.test.ts` desde T2.
- Tests:
  - Primera corrida, 3 en rojo, las tres por la prueba y no por el panel:
    - «Cancelar» y «Bloquear» medían 43 px. El diálogo se medía durante su entrada desde `scale(0.96)`, y `--control` vale 44 px. Ahora se espera `getAnimations()` antes de medir.
    - Contar las líneas con `Range.getClientRects()` daba 2 en una sola línea. Ahora se divide el alto por el `line-height` resuelto en píxeles.
  - No hizo falta tocar el CSS de ninguna herramienta.
  - Las dos pruebas juntas: 61 en verde. `npm test` (6323), `npm run panel:navegador` (321: dos casos más en `operador.test.ts`; `rediseno.test.ts` cambia diez casos por diez), lint, build y spec-check en verde.
- Para mirar con atención:
  - Cualquier medida de un diálogo recién abierto tiene que esperar su transición de entrada: los anchos y altos salen un 4 % más chicos.

### T9 — Modo real del operador y de la evaluación · commit `155/T9`
- Qué cambió:
  - `pruebas/front-keycloak/operador.test.ts` (nuevo), contra Keycloak, M2 y el panel de `docker-compose.front.yml`:
    - `cliente3` completa su perfil («Cliente Prueba», con `completar`), así el operador tiene a quién consultar. Ninguna otra prueba del proyecto usa a `cliente3`;
    - `operador1` lo consulta, ve «Cliente Prueba» en la región «Cliente consultado» y también en el diálogo, confirma el bloqueo (`201`), recibe «Bloqueo registrado.» y encuentra el motivo en la región «Bloqueos»;
    - la barra no tiene «Evaluación» ni enlaces a las cuatro herramientas;
    - `#/otro-modulo`, `#/m6-simulado` y `#/demostracion` dan «Acceso no permitido»; `#/detalle-tecnico` abre con su título y sin enlace en la barra;
    - con el diálogo de bloqueo abierto, un `401` fabricado con `route.fulfill` vence la sesión. El error aparece en el diálogo, «Bloquear cliente» queda deshabilitado y, al cerrar con Escape, el foco queda en el título «Bloquear al cliente».
- Por qué así:
  - Un archivo aparte de `sesion.test.ts`, que ya prueba el doble rol y la sesión: este solo sigue al operador. `fileParallelism: false` hace que los dos compartan Keycloak sin pisarse.
  - El `401` se fabrica, como pide la tarea: hacer vencer la sesión real con el diálogo abierto obligaría a cerrar la sesión en el servidor y esperar la consulta siguiente, y esta prueba es del foco, no de la sesión, que ya prueba `sesion.test.ts`.
  - Se usa Escape y no «Cancelar» del diálogo: es la forma de cerrar que no depende de que el botón siga habilitado con la sesión vencida.
- Cómo se conecta: completa RNF-12.155.1 y RNF-15.155.5 en el modo real; el de desarrollo ya lo probaron `operador.test.ts` (T6, T7 y T8) y `espacio-evaluacion.test.ts` (T2). No cambió código del panel.
- Tests:
  - Primera corrida en rojo por la prueba: el motivo sale dos veces, en el estado de cuenta (bloqueo vigente) y en el historial, y `getByText` encontraba dos elementos. Ahora se busca dentro de la región «Bloqueos».
  - `npm run front:keycloak` (6: uno más que en T7), `npm test` (6323), lint, build y spec-check en verde. `panel:navegador` no se volvió a correr: el panel no cambió desde T8 (321).
- Para mirar con atención:
  - En el modo real, el motivo de un bloqueo vigente aparece en la ficha y en el historial: cualquier búsqueda por texto tiene que acotarse a una región.

### T10 — Documentación y cierre · commit `155/T10`
- Qué cambió:
  - `panel/DESIGN.md`:
    - el encabezado del archivo suma los siete `evaluacion*` (valores del claro) y los componentes `menu-evaluacion-elemento` y `menu-evaluacion-elemento-actual`;
    - «Overview» deja de decir que la composición del operador y la evaluación queda para #155 y describe lo que hay;
    - «Colors» suma los `--evaluacion-*` con sus valores en claro y oscuro, su papel y cómo `.evaluacion` los mapea sobre los `--lateral-*`;
    - «Layout» suma la identidad del cliente (hasta 48rem);
    - «Components» suma «Identidad del cliente» (recorte con «…», solo nombre y apellido, carga y falla) y «Diálogos de confirmación»: los dos diálogos, los errores, la fase incierta con los campos deshabilitados y el aviso, el orden del foco al cerrar y la guardia de cambios sin guardar;
    - «Navigation» suma el espacio de evaluación (acceso, etiqueta, herramientas por rol, «Volver a la app») y el modo real.
  - `panel/PRODUCT.md`: «Capabilities and Constraints» suma la separación entre la app y la evaluación, en desarrollo y en modo real, y lo que ve el operador. El principio 4 suma el espacio propio de la evaluación.
- Por qué así:
  - Los valores salen de `estilos/variables.css`, que sigue siendo la fuente normativa; cada afirmación sobre los componentes se comprobó contra el código (por ejemplo, la variante `peligro` y el orden de los botones de `dialogo-confirmar.tsx`).
- Cómo se conecta: cierra RNF-20.155.1. RNF-02.155.1: `git diff origin/main --stat` no toca `contrato/`, `src/`, `migraciones/` ni `package.json`.
- Tests: sin código nuevo. `npm test` (6323), `npm run panel:navegador` (321), `npm run front:keycloak` (6), lint, build y spec-check en verde; `git diff origin/main --name-only -- contrato src migraciones package.json` vacío.

### Correcciones de la validación · commit `155/V`
La revisión independiente (subagente `reviewer`, sobre `a8f1ac5`) aprobó con menores. Se corrigió:
- **I1, foco con la sesión vencida en un reintento (RNF-15.155.4).** En el modo real, si un alta incierta (`503`) se reintenta y M2 responde `401`, el controlador sigue en `incierto` y el diálogo dibuja «Reintentar». Pero `fuente.vencer()` deja `ContextoSesionEditable` en falso y `BotonAccion` se deshabilita. El foco, que estaba en ese botón mientras esperaba, quedaba en el cuerpo de la página.
  - `componentes/dialogo-confirmar.tsx`: lee `ContextoSesionEditable` y lleva el foco a «Cancelar» también cuando el error deja el botón de confirmar deshabilitado (`confirmarInutil`), no solo cuando lo quita.
  - `pruebas/front-keycloak/operador.test.ts`: caso nuevo, un `503` y un `401` en el reintento. Escrito antes del arreglo, en rojo: el foco quedaba en `body`. Comprueba además que, al cerrar, el foco va al título «Bloquear al cliente». El perfil de `cliente3` pasa a un `beforeAll`, así cada caso se puede correr solo.
- **I3, RF-2.6.155.2 sin prueba de navegador.** `pruebas/panel/navegador/operador.test.ts` suma un caso que corta `GET /api/v1/clientes/{id}` con un `503`. La identidad muestra el UUID, «No se pudo obtener el nombre del cliente.» y ningún nombre; el diálogo nombra al cliente por su UUID; el bloqueo se registra; y el «Reintentar» de la identidad trae el nombre. Pasó en la primera corrida: lo que faltaba era la cobertura, no el código. Chrome anota en la consola el `503` fabricado, y es el único error que el caso acepta.
- **M1:** `panel/DESIGN.md` suma el `5xx` a lo que abre la fase incierta, y el foco a «Cancelar» con el botón deshabilitado.

Quedan como deuda, sin cambio de código:
- **M2.** `NuevoBloqueo` solo se monta mientras la cuenta no está en error (`operador.tsx`). Con el alta en `incierto` cerrado, si al levantar otro bloqueo falla la recarga de la cuenta, el formulario se desmonta y pierde la clave y la traba; al recargar vuelve vacío. Hacen falta dos fallas seguidas, y el historial muestra si el primer alta quedó registrada. Arreglarlo cambia cuándo se monta el formulario, con más riesgo que el caso.
- **M3.** El aviso del `422` de clave reutilizada (RF-2.6.155.12) se prueba en el controlador y en la integración, no en el navegador.
- **M4.** Algunas pruebas débiles, sin falsos verdes sobre lo principal: la búsqueda de `perfil-actual` en el código fuente, la comparación del HTML de `DialogoConfirmar` con clases de CSS Modules con hash, «conserva el mismo objeto» en `bloqueo-nuevo.test.ts` y el foco tras Escape, que también daría el `<dialog>` nativo.

Verificación final: `npm test` 6323, `panel:navegador` 322 y `front:keycloak` 7 en verde, con lint, build y `spec-check --rama` también en verde, y sin cambios en `contrato/`, `src/`, `migraciones/` ni `package.json`. En la corrida completa, `demostracion.test.ts` volvió a dar el `EADDRINUSE` de `puertoLibre()` (ya anotado en T6); corrido solo, pasaron sus 17 casos.

### T11 — Confirmar al buscar otro cliente con cambios sin guardar · commit `155/T11`

- Qué cambió:
  - `panel/cliente/src/pantallas/operador.tsx`: `Operador` pasa un manejador `buscar` a `BuscarCliente` en lugar de `setClienteId` directo. Si `nuevoId === clienteId`, retorna sin hacer nada; si es otro UUID, llama a `guardia.salir(() => setClienteId(nuevoId))`.
- Por qué así:
  - `NuevoBloqueo` ya se registra en `guardia` mientras sus campos difieren de `BLOQUEO_NUEVO` (incluida la fase `incierto` de RF-2.6.155.9, donde `motivo` sigue no vacío). Usar `guardia.salir` reutiliza el diálogo existente «Hay cambios sin guardar» de la spec 119 sin crear otro estado ni otro diálogo.
  - Si el operador busca el mismo UUID ya consultado, `BloqueosDelCliente` no cambia su `key`, así que no pierde lo escrito ni necesita confirmación.
- Cómo se conecta: `GuardiaDeNavegacion` escucha `guardia` (`useSyncExternalStore`); al confirmar «Salir sin guardar», ejecuta `setClienteId(nuevoId)`, desmonta `BloqueosDelCliente` anterior (limpiando su registro en la guardia y su clave) y monta el nuevo cliente; al cancelar, conserva el cliente actual y lo escrito.
- Tests:
  - `pruebas/panel/navegador/operador.test.ts` (escritos antes del código, en rojo; luego 25/25 en verde):
    - con motivo escrito, buscar otro UUID abre «Hay cambios sin guardar»; cancelar conserva cliente actual, motivo y el UUID en el buscador; confirmar carga el nuevo cliente y vacía el formulario;
    - en fase `incierto` (`route.fetch()` + `abort`), buscar otro UUID pide confirmación y cancelar conserva los campos trabados y reintenta con la misma `Idempotency-Key`;
    - con motivo escrito, buscar el mismo UUID no abre la guardia y conserva lo escrito.
- Para mirar con atención:
  - Si se busca el mismo UUID después de un error, `buscar` sigue siendo un no-op como antes (para recargar un cliente ya seleccionado están los botones «Reintentar» de cada sección).
