# Plan — Spec 155 Interfaz rediseñada del operador y espacio de evaluación

## Resumen
Todo el trabajo es en el cliente del panel (`panel/cliente/src/`), sus pruebas (`pruebas/panel/`, `pruebas/front-keycloak/`) y su documentación (`panel/DESIGN.md`, `panel/PRODUCT.md`). M2, su contrato y su base no cambian, y no se agregan paquetes npm (RNF-02.155.1).

1. **Operador:** la pantalla de bloqueos suma una ficha con el nombre del cliente. Bloquear y levantar pasan por el `DialogoConfirmar` que ya usa Direcciones, con un resumen de lo que se va a hacer. La `Idempotency-Key` del bloqueo se renueva cuando M2 respondió y se conserva cuando no respondió.
2. **Evaluación:** en el modo de desarrollo, Detalle técnico, Otro módulo, M6 simulado y Demostración salen del menú de la app y pasan a un espacio propio, con la misma barra lateral en gris grafito. Al pie de la barra de la app hay un acceso «Evaluación», y en el espacio de evaluación un enlace «Volver a la app». El modo real no cambia: no ve el acceso ni las rutas de evaluación, y Detalle técnico sigue sin enlace (spec 083).

## Estructura
| Archivo | Qué hace | Requisitos |
|---|---|---|
| `estilos/variables.css` | Tokens del espacio de evaluación, en claro y oscuro: `--evaluacion`, `--evaluacion-hover`, `--evaluacion-texto`, `--evaluacion-suave`, `--evaluacion-regla`, `--evaluacion-activo` y `--evaluacion-activo-texto`, los mismos papeles que `--lateral-*` en gris grafito | RNF-15.155.2, RNF-15.155.3 |
| `logica/menu.ts` | `menuDe(rol)` devuelve solo lo de la app (el SERVICIO no tiene grupo de app). `herramientasDe(rol)`: Otro módulo para el SERVICIO, y Detalle técnico, M6 simulado y Demostración para todos. `esEvaluacion(pantalla)` dice si una pantalla es del espacio de evaluación. `entradaDeEvaluacion(rol)` es la primera herramienta del rol | RNF-15.155.2, RNF-12.155.1 |
| `componentes/menu-lateral.tsx` + CSS | Una sola barra con dos variantes. En la app: los grupos de `menuDe` y, solo en el modo de desarrollo, «Evaluación» al pie, sobre el selector de tema. En evaluación: clase grafito, la etiqueta «Evaluación», `herramientasDe(rol)` y «Volver a la app» (que no aparece para el SERVICIO). La variante sale de `esEvaluacion(ruta.pantalla)` y de `modoReal`. El menú del teléfono, Escape, el foco y el selector de tema son los de la 119 en las dos variantes | RNF-15.155.2, RNF-15.155.3, RNF-12.155.1 |
| `logica/bloqueos.ts` | Funciones puras nuevas: `nombreParaConfirmar(perfil, clienteId)` (nombre y apellido, o el UUID si no hay perfil), `resumenDeBloqueo(campos)` (motivo y «hasta el …» o «hasta que se levante»), `m2Respondio(error)` (hubo respuesta de M2: no es `sinRespuesta` y trae un `problem+json`, con `type` distinto de `about:blank`), `sePuedeReintentarBloqueo(error)` y `sePuedeReintentarLevantamiento(error)`, y `mensajeDeBloqueo` separado por operación | RF-2.6.155.3, RF-2.6.155.6 a RF-2.6.155.9 |
| `pantallas/operador.tsx` + CSS | `BloqueosDelCliente` suma la carga de `obtenerCliente`. La identidad del cliente va arriba de `FichaDeCuenta`, con nombre y apellido recortados con «…» por CSS. `NuevoBloqueo` y el levantamiento usan `DialogoConfirmar`, y los dos se registran en la guardia de la 119 | RF-2.6.83.2, RF-2.6.155.1 a RF-2.6.155.9, RNF-15.155.1, RNF-19.155.1 |
| `componentes/dialogo-confirmar.tsx` + CSS | Dos props opcionales, sin cambios para quien no las pasa. `campo`: un control dentro del diálogo, fuera de `aria-describedby`, que recibe el foco al abrir en lugar de «Cancelar». `sePuedeReintentar`: si devuelve `false` para el error, el botón de confirmar no pasa a «Reintentar» y queda solo «Cancelar». El resumen se muestra completo, con salto de línea (`overflow-wrap: anywhere`) | RF-2.6.155.3, RF-2.6.155.4, RF-2.6.155.7, RNF-15.155.1 |
| `pantallas/otro-modulo.tsx`, `detalle-tecnico.tsx`, `m6-simulado.tsx`, `demostracion.tsx` + CSS | No cambia lo que hacen. Se ajusta su composición para el espacio de evaluación, si hace falta para el contraste o para los 44 px | RNF-15.155.3, RNF-07.155.1 |
| `panel/DESIGN.md`, `panel/PRODUCT.md` | El espacio de evaluación (grafito, acceso y regreso), la ficha del operador y los diálogos; la separación entre la app y la evaluación | RNF-20.155.1 |

`rutas.ts` y `permisos-reales.ts` no cambian: las rutas son las mismas, `inicioDe('SERVICIO')` ya es `otro-modulo`, y el modo real ya rechaza las rutas de evaluación con «Acceso no permitido».

## Contrato
No se agrega ninguna operación. El operador usa `obtenerCliente` (admite OPERADOR con `clientes:read`, el mismo scope que ya pide `listarBloqueos`), `obtenerEstadoCuenta`, `listarBloqueos`, `crearBloqueo` con `Idempotency-Key` y `levantarBloqueo`. Otro módulo sigue con `obtenerEstadoCuenta` como SERVICIO. Los códigos de RF-2.6.155.6 y RF-2.6.155.7 son los del contrato: `crearBloqueo` no tiene `409`, y su `422` es la clave repetida con otro cuerpo o una regla del bloqueo; `levantarBloqueo` no tiene `422`. `npm run contrato:test` no cambia, porque M2 no cambia.

## Datos
No hay base. No se guarda nada nuevo en el navegador. El UUID consultado sigue en el estado de React de la pantalla, no en la URL (RNF-19.155.1). El nombre del cliente consultado no se publica en `perfil-actual`, así que el encabezado sigue mostrando el nombre del operador o su identificador.

## Lógica
### Ficha del operador
```
al consultar clienteId:
  perfil = usarCarga(obtenerCliente(clienteId))
  cuenta = usarCarga(obtenerEstadoCuenta(clienteId))
  historial = usarCarga(listarBloqueos(clienteId, pagina))
si cuenta es 404:  «No hay un cliente con ese UUID.», sin formulario      # como hoy
si no:
  identidad: si perfil cargó, nombre y apellido; si falló, el UUID con su error y «Reintentar»   # RF-2.6.155.2
  FichaDeCuenta(cuenta), formulario de bloqueo, historial                  # siguen aunque falle el perfil
```
La ficha nunca muestra `telefono`, `fechaNacimiento` ni otros campos del perfil, aunque `obtenerCliente` los traiga (RF-2.6.155.1, RNF-19.155.1).

### Bloquear
```
«Bloquear cliente» (submit): validarBloqueo; si hay errores, foco al campo y nada más
                             si no, abrir el diálogo con nombreParaConfirmar y resumenDeBloqueo
Cancelar:   cerrar; los campos quedan como estaban; la clave no cambia (no se usó)      # RF-2.6.155.5
Confirmar:  accion.enviar(campos) con clave.obtener()
  éxito:    clave.descartar() (como hoy); campos vacíos; cerrar; recargar cuenta e historial   # RF-2.6.83.2
  fallo con m2Respondio(error):
            clave.descartar(): el próximo envío lleva una clave nueva                   # RF-2.6.155.8
            el diálogo muestra el error; «Reintentar» solo si sePuedeReintentarBloqueo (5xx)
  fallo sin respuesta:
            la clave se conserva; el diálogo muestra el error y «Reintentar», que repite el pedido con
            los mismos datos y la misma clave; los campos del formulario quedan deshabilitados
            mientras dure esta fase, también si se cierra el diálogo, y el formulario ofrece
            «Reintentar», que vuelve a abrir el diálogo con lo mismo                    # RF-2.6.155.9
```
El descarte va en el `ejecutar` de `NuevoBloqueo`: atrapa el error, llama a `clave.descartar()` si `m2Respondio`, y lo vuelve a lanzar. `crearAccion` (`logica/estados.ts`) no cambia, así que calificar, el primer perfil y las direcciones siguen como hoy. El bloqueo de los campos se termina con un éxito, o al salir de la pantalla o consultar otro cliente. En los dos últimos casos el formulario se desmonta y la clave se descarta (`usarClaveDeIdempotencia`).

### Levantar
```
«Levantar» en un bloqueo vigente: abrir el diálogo con el motivo del bloqueo y el campo «Motivo del levantamiento» (foco al campo)
Cancelar:   cerrar sin llamar a M2; el motivo escrito se descarta; el foco vuelve al botón «Levantar»   # RF-2.6.155.5
Confirmar:  validarLevantamiento; si hay error, junto al campo y sin llamar a M2                     # RF-2.6.155.4
            si no, levantarBloqueo
  éxito:    cerrar; recargar; foco al subtítulo «Historial de bloqueos», porque el botón ya no existe
  fallo:    el error en el diálogo; ante 404 o 409, recargar (como hoy); «Reintentar» solo si
            sePuedeReintentarLevantamiento (5xx o sin respuesta)                               # RF-2.6.155.7
```
`levantarBloqueo` no lleva `Idempotency-Key`: es un `PATCH`, y levantar dos veces da `409`, así que no duplica nada.

### Cambios sin guardar
`NuevoBloqueo` llama a `usarGuardia(campos distintos de BLOQUEO_NUEVO)`, y el diálogo de levantamiento a `usarGuardia(motivo no vacío)` mientras está abierto (RNF-15.155.1, RNF-15.119.4). Con el diálogo abierto, el menú queda debajo del `<dialog>` modal, así que no se puede tocar. «Atrás» sí pasa por la guardia, y su diálogo se apila arriba del de levantamiento. Consultar otro UUID no es una navegación y no pasa por la guardia, como hoy.

### Espacio de evaluación
```
variante = !modoReal && esEvaluacion(ruta.pantalla) ? 'evaluacion' : 'app'
app:        menuDe(rol); si !modoReal y herramientasDe(rol) no está vacío: «Evaluación» → enlace(entradaDeEvaluacion(rol))
evaluacion: etiqueta «Evaluación»; herramientasDe(rol); si menuDe(rol) no está vacío: «Volver a la app» → enlace(inicioDe(rol))
```
El SERVICIO entra por `inicioDe` a Otro módulo, que ya es de evaluación. Como no tiene grupo de app, no ve «Volver a la app». El CONDUCTOR conserva su grupo de app («Perfil de un cliente», que da `403`) y ve las tres herramientas generales. En el modo real, `menuDe` ya no tiene «Herramientas», así que el filtro de `menu-lateral.tsx` desaparece. La regla queda igual: en el modo real no hay enlace a ninguna herramienta.

## Integraciones
Ninguna nueva. Todo pedido va a M2 por el proxy del panel, con el tiempo máximo y el `504` del panel de hoy (spec 071). Esa respuesta del proxy es la que `m2Respondio` trata como «sin respuesta». Otro módulo y el M6 simulado siguen como están.

## Decisiones
- **Clave de idempotencia:** el descarte va en `NuevoBloqueo` y no en `crearAccion`. Así cambia solo el bloqueo, como pide la spec, y las otras altas siguen con la regla de hoy (RF-2.5.15 en calificar). Alternativa descartada: cambiar `crearAccion` para todas, que es una decisión de otras specs.
- **Qué cuenta como respuesta de M2:** un `problem+json` con su `type`. Un `504` del panel, un tiempo agotado, una conexión que no abre o un cuerpo que no es `problem+json` (HTML de un proxy) cuentan como «sin respuesta», porque M2 pudo haber guardado. Alternativa descartada: mirar solo `sinRespuesta`, que trataría un `502` con HTML como una respuesta de M2.
- **El diálogo es `DialogoConfirmar`, con dos props opcionales,** y no un componente nuevo: la spec pide no crear otros. Sin esas props, Direcciones, la guardia y la sección base se ven igual.
- **Foco después de levantar:** va al subtítulo «Historial de bloqueos», con `tabIndex={-1}`, porque el botón «Levantar» desaparece cuando el bloqueo deja de estar vigente. Al cancelar, `<dialog>` devuelve solo el foco al botón que lo abrió, y la prueba de navegador lo comprueba.
- **Una sola barra lateral con dos variantes,** en lugar de un componente para la evaluación. Así el menú del teléfono, Escape, el foco, el selector de tema y la guardia valen para los dos espacios (RNF-15.155.3) sin copiar código.
- **«Evaluación» lleva a la primera herramienta del rol** (Otro módulo para el SERVICIO, Detalle técnico para los demás). No hay una pantalla índice de evaluación, porque sería una ruta nueva sin contenido.

## Pruebas
- **Unitarias** (`pruebas/panel/unitarias/`):
  - `menu.test.ts`:
    - `menuDe` sin herramientas en los cuatro roles, y el SERVICIO sin grupo;
    - `herramientasDe` por rol;
    - `esEvaluacion` para las cuatro herramientas y para el resto de las pantallas;
    - `entradaDeEvaluacion`.
  - `bloqueos.test.ts`:
    - `nombreParaConfirmar` con perfil, sin perfil y con 100 + 100 caracteres;
    - `resumenDeBloqueo` con fecha y sin ella;
    - `m2Respondio` con `400`, `422` y `503` de M2, con el `504` del panel, sin conexión y con un `502` con HTML;
    - las dos funciones de reintento y los mensajes por operación.
  - `contraste.test.ts`: los tokens `--evaluacion-*` con al menos 4,5:1 en claro y oscuro.
  - `dialogo-confirmar` en `componentes.test.ts`: el foco va al campo cuando lo hay, y sin `sePuedeReintentar` sigue el comportamiento de hoy.
- **Integración** (`pruebas/panel/integracion/`, con M2 real y su base en contenedor):
  - `pantalla-operador.test.ts`:
    - ficha con nombre y apellido, sin teléfono ni fecha de nacimiento;
    - `obtenerCliente` caído con el estado cargado: el UUID, el error, «Reintentar» y los bloqueos operables;
    - el `404` de hoy;
    - bloquear con el diálogo: cancelar no pide nada y deja los campos, confirmar crea un solo bloqueo;
    - un `422` y después una corrección: clave nueva, sin `422`, comprobado en los encabezados del pedido;
    - un tiempo agotado: misma clave al reintentar, campos deshabilitados y un solo bloqueo en la base;
    - levantar con el diálogo: motivo vacío sin pedido, éxito con recarga, y `409` de un bloqueo ya levantado que recarga sin «Reintentar».
  - `panel.test.ts`, o una prueba nueva `espacio-evaluacion.test.ts`:
    - la barra de la app sin herramientas y con «Evaluación» al pie;
    - el espacio de evaluación con su etiqueta, las herramientas del rol y «Volver a la app»;
    - el SERVICIO entra directo, sin «Volver a la app»;
    - el CONDUCTOR ve las tres herramientas.
  - Las pruebas de hoy de las cuatro herramientas siguen en verde.
- **Navegador** (`pruebas/panel/navegador/`):
  - `rediseno.test.ts` suma Operador con un cliente consultado y las cuatro herramientas dentro del espacio de evaluación. En los cuatro anchos y los dos temas comprueba:
    - que no hay desplazamiento horizontal;
    - que los controles miden 44 px;
    - que axe no marca violaciones serias ni críticas.
  - Una prueba nueva, `operador.test.ts`, comprueba:
    - nombre y apellido de 100 caracteres: recortados en la ficha y completos en el diálogo, sin desbordar a 360 px;
    - diálogo con teclado: el foco entra, Escape cancela y el foco vuelve al botón;
    - motivo de 500 caracteres sin desborde;
    - con un motivo escrito, ir a otra sección pide confirmación.
  - `menu-tema.test.ts` suma el menú del teléfono y el selector de tema en el espacio de evaluación.
- **Modo real** (`pruebas/front-keycloak/`): el operador ve el nombre del cliente y bloquea a través del diálogo. No aparece «Evaluación». `#/demostracion` da «Acceso no permitido», y Detalle técnico no tiene enlace.
- **Contrato:** `npm run contrato:test` sin cambios.
- Las pruebas de las specs 071, 072, 083 y 119 siguen en verde. Si una busca un texto que cambió (el grupo «Herramientas» o el formulario de levantar en la fila), se ajusta en la misma tarea.

## Trazabilidad
| Requisito | Dónde se cubre |
|---|---|
| RF-2.6.83.2 | `operador.tsx` (ficha, bloquear, levantar, recarga); integración del operador y modo real |
| RF-2.6.155.1 | `operador.tsx` (identidad con `obtenerCliente`); integración del operador |
| RF-2.6.155.2 | `operador.tsx` (perfil caído, el resto operable); integración del operador |
| RF-2.6.155.3 | `nombreParaConfirmar`, `resumenDeBloqueo`, `DialogoConfirmar`; unitarias, integración y navegador (nombre completo) |
| RF-2.6.155.4 | Levantamiento con `campo` en `DialogoConfirmar`; integración del operador |
| RF-2.6.155.5 | Cancelar en los dos diálogos; integración (sin pedido y campos conservados) |
| RF-2.6.155.6 | `mensajeDeBloqueo`, `sePuedeReintentarBloqueo`; unitarias e integración (`422`) |
| RF-2.6.155.7 | `sePuedeReintentarLevantamiento`, recarga ante `404` y `409`; unitarias e integración (`409`) |
| RF-2.6.155.8 | `m2Respondio` y el descarte en `NuevoBloqueo`; unitarias e integración (clave nueva tras un `422`) |
| RF-2.6.155.9 | Clave conservada y campos deshabilitados sin respuesta; integración (tiempo agotado, un solo bloqueo) |
| RNF-02.155.1 | Solo `panel/`, `pruebas/` y la spec; revisión del diff en la validación |
| RNF-07.155.1 | Unitarias, integración y navegador de arriba; `rediseno.test.ts` en cuatro anchos y dos temas |
| RNF-12.155.1 | `menu.ts` y `menu-lateral.tsx` (sin acceso ni herramientas en el modo real); `permisos-reales.ts` de hoy; modo real |
| RNF-15.155.1 | Composición de la 119 en `operador.tsx`, `usarGuardia` en los formularios, teclado en los diálogos; navegador |
| RNF-15.155.2 | `menu.ts`, `menu-lateral.tsx`, tokens `--evaluacion-*`; integración del espacio de evaluación |
| RNF-15.155.3 | Misma barra con menú del teléfono y selector de tema; `contraste.test.ts` y navegador |
| RNF-19.155.1 | UUID en el estado de React, ficha sin otros datos, nombre fuera de `perfil-actual`; integración del operador |
| RNF-20.155.1 | `panel/DESIGN.md`, `panel/PRODUCT.md` y guía |

## Dudas abiertas
Ninguna.
