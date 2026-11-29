# Guía — Spec 155 Interfaz rediseñada del operador y espacio de evaluación

## Visión general
Se escribe al validar (T10).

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
