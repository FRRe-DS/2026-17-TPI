# Plan — Spec 155 Interfaz rediseñada del operador y espacio de evaluación

## Resumen
Todo el trabajo es en el cliente del panel (`panel/cliente/src/`), sus pruebas (`pruebas/panel/`, `pruebas/front-keycloak/`) y su documentación (`panel/DESIGN.md`, `panel/PRODUCT.md`). M2, su contrato y su base no cambian, y no se agregan paquetes npm (RNF-02.155.1).

1. **Operador:**
   - La pantalla de bloqueos suma la identidad del cliente.
   - Bloquear y levantar pasan por el `DialogoConfirmar` que ya usa Direcciones, con un resumen de lo que se va a hacer.
   - El alta de un bloqueo pasa a un controlador puro en `logica/`, que se prueba contra M2 real. Ese controlador traba los campos cuando M2 pudo haber guardado.
2. **Evaluación:** en el modo de desarrollo, Detalle técnico, Otro módulo, M6 simulado y Demostración salen del menú de la app y pasan a un espacio propio. Usa la misma barra lateral, en gris grafito, con «Evaluación» al pie de la barra de la app y «Volver a la app» dentro del espacio. El modo real no cambia: no hay acceso ni rutas de evaluación, y Detalle técnico sigue sin enlace (spec 083).

## Estructura
| Archivo | Qué hace | Requisitos |
|---|---|---|
| `estilos/variables.css` | Tokens del espacio de evaluación en claro y oscuro (`--evaluacion`, `--evaluacion-hover`, `--evaluacion-texto`, `--evaluacion-suave`, `--evaluacion-regla`, `--evaluacion-activo`, `--evaluacion-activo-texto`), con los mismos papeles que `--lateral-*` en gris grafito | RNF-15.155.2, RNF-15.155.3 |
| `logica/menu.ts` | `menuDe(rol)` devuelve solo la app; el SERVICIO no tiene grupo. `herramientasDe(rol)` devuelve Otro módulo solo para el SERVICIO y después Detalle técnico, M6 simulado y Demostración; con `undefined` (sin sesión) devuelve `[]`. `esEvaluacion(pantalla)` y `entradaDeEvaluacion(rol)`, que es la primera herramienta del rol | RNF-15.155.2, RNF-12.155.1 |
| `componentes/menu-lateral.tsx` + CSS | Una sola barra con dos variantes, según `esEvaluacion(ruta.pantalla)` y `modoReal`. En la app: `menuDe` y, solo en desarrollo y con sesión, «Evaluación» al pie, sobre el selector de tema. En evaluación: la clase grafito, la etiqueta «Evaluación», `herramientasDe(rol)` y «Volver a la app», que no aparece si `menuDe(rol)` está vacío. El menú del teléfono, Escape, el foco y el selector de tema son los de la 119 en las dos | RNF-15.155.2, RNF-15.155.3, RNF-12.155.1 |
| `logica/bloqueos.ts` | Funciones puras nuevas: `nombreParaConfirmar(perfil, clienteId)`, `resumenDeBloqueo(campos)` (motivo y «hasta el …» o «hasta que se levante»), `falloDeBloqueo(error)` (`'corregible'` para un `4xx`; `'incierto'` para `sinRespuesta`, un `5xx` o un `2xx` que no se pudo leer), `trasFalloDeLevantamiento(error)` (`'reintentar'` para un `5xx` o sin respuesta, `'corregir'` para un `400`, `'cancelar'` para el resto). `mensajeDeBloqueo` ya cubre los dos `409` del levantamiento; su texto del `422` de clave reutilizada pasa a ser el aviso de RF-2.6.155.12, «Ya había un bloqueo registrado con esta clave: revisá el historial antes de registrar otro.» | RF-2.6.155.3, RF-2.6.155.6 a RF-2.6.155.9, RF-2.6.155.12 |
| `logica/foco.ts` (nuevo, puro) | `destinoDelFoco(candidatos)`: el primero que está en pantalla (`isConnected` y `checkVisibility()`, así un campo dentro de un `<dialog>` cerrado no cuenta) y no está deshabilitado. Recibe la lista en el orden de RNF-15.155.5 y no depende de React | RNF-15.155.5 |
| `logica/bloqueo-nuevo.ts` (nuevo, puro) | El controlador del alta, sin React, como `crearConfirmacion`. Tiene las fases, la clave y el pedido a M2 (ver Lógica). Lo usan `NuevoBloqueo` y la prueba de integración | RF-2.6.155.3, RF-2.6.155.5, RF-2.6.155.6, RF-2.6.155.8, RF-2.6.155.9, RF-2.6.155.11, RF-2.6.155.12, RF-2.6.155.13, RF-2.6.83.2 |
| `hooks/usar-bloqueo-nuevo.ts` (nuevo) | Conecta el controlador con React (`useSyncExternalStore`) y con `usarClaveDeIdempotencia`, que descarta la clave al desmontar | RF-2.6.155.9 |
| `componentes/identidad-del-cliente.tsx` + CSS (nuevo) | Presentación estática: nombre y apellido recortados con «…» por CSS (el texto completo queda en el DOM para los lectores), o el UUID con el error y «Reintentar» | RF-2.6.155.1, RF-2.6.155.2, RNF-19.155.1 |
| `pantallas/operador.tsx` + CSS | `BloqueosDelCliente` suma la carga de `obtenerCliente` y la `IdentidadDelCliente` arriba de `FichaDeCuenta`. `Operador` pasa la búsqueda de un UUID distinto por `guardia.salir`. `NuevoBloqueo` usa `usarBloqueoNuevo` y `DialogoConfirmar`. El levantamiento pasa de la fila a un `DialogoConfirmar` con campo. Los dos se registran en la guardia de la 119. Los títulos «Bloquear al cliente» y «Historial de bloqueos» llevan `tabIndex={-1}`. La función `sePuedeReintentar` de la línea 36 se elimina en T7, cuando el levantamiento pasa a `trasFalloDeLevantamiento` | RF-2.6.83.2, RF-2.6.155.1 a RF-2.6.155.13, RNF-15.155.1, RNF-15.155.4, RNF-15.155.5, RNF-15.155.6 |
| `componentes/dialogo-confirmar.tsx` | Cuatro props opcionales, sin cambios para quien no las pasa: `campo` (un control dentro del diálogo, fuera de `aria-describedby`, que recibe el foco al abrir en lugar de «Cancelar»), `mensajeDelError` (el texto que se pasa a `ErrorDeM2`), `textoEsperando` (lo que dice el botón mientras espera; hoy «Enviando…» para todos, y el operador pasa «Bloqueando…» y «Levantando…», como sus botones de hoy) y `trasElError(error)`, que devuelve `'reintentar'` (como hoy: el botón pasa a «Reintentar»), `'corregir'` (el botón conserva su verbo para volver a enviar lo corregido) o `'cancelar'` (queda solo «Cancelar», que recibe el foco: RNF-15.155.4). Por defecto es `'reintentar'`. El resumen ya hace salto de línea (`overflow-wrap: anywhere` en `.mensaje`) | RF-2.6.155.4, RF-2.6.155.6, RF-2.6.155.7, RF-2.6.155.8, RF-2.6.155.10, RNF-15.155.4 |
| `componentes/formulario.tsx` | `Campo` acepta `deshabilitado` (opcional, falso por defecto). `Formulario` acepta `refDelTitulo` (opcional): si se pasa, su `<h2>` lleva `tabIndex={-1}` y ese ref, para ser el último destino del foco de «Bloquear al cliente»; sin la prop se dibuja igual que hoy | RF-2.6.155.9, RNF-15.155.5 |
| `pantallas/otro-modulo.tsx`, `detalle-tecnico.tsx`, `m6-simulado.tsx`, `demostracion.tsx` + CSS | No cambia lo que hacen. Solo se ajusta el CSS si hace falta para el contraste o los 44 px dentro del espacio de evaluación | RNF-15.155.3, RNF-07.155.1 |
| `panel/DESIGN.md`, `panel/PRODUCT.md` | El espacio de evaluación (grafito, acceso y regreso), la identidad del cliente y los diálogos; la separación entre la app y la evaluación | RNF-20.155.1 |

`rutas.ts` y `permisos-reales.ts` no cambian: las rutas son las mismas, `inicioDe('SERVICIO')` ya es `otro-modulo`, y el modo real ya rechaza Otro módulo, M6 simulado y Demostración con «Acceso no permitido» y deja pasar Detalle técnico. Tampoco cambian `api/errores.ts` ni `api/m2.ts`: `falloDeBloqueo` usa el código y `sinRespuesta`, que ya existen.

## Contrato
No se agrega ninguna operación. El operador usa:
- `obtenerCliente`, que admite OPERADOR con `clientes:read` (el mismo scope que ya pide `listarBloqueos`) y no le exige ser el dueño;
- `obtenerEstadoCuenta`;
- `listarBloqueos`;
- `crearBloqueo`, con `Idempotency-Key`;
- `levantarBloqueo`.

Otro módulo sigue con `obtenerEstadoCuenta` como SERVICIO.

Los códigos de RF-2.6.155.6 y RF-2.6.155.7 son los del contrato: `crearBloqueo` no tiene `409`, y `levantarBloqueo` no tiene `422` y tiene dos `409` (ya levantado y ya vencido). `npm run contrato:test` no cambia, porque M2 no cambia.

## Datos
No hay base, ni datos nuevos en el navegador. El UUID consultado sigue en el estado de React, no en la URL (RNF-19.155.1). El nombre del cliente consultado no se publica en `perfil-actual`, así que el encabezado sigue con el del operador o su identificador.

Lo que el plan supone de M2, verificado en su código:
- Un alta que falla no deja reservada la clave: el `ROLLBACK` la borra (`src/bd/idempotencia.ts`).
- Un `503` puede llegar aunque la base confirmó, porque el `COMMIT` puede fallar después (`src/bd/transaccion.ts`).
- Por eso, un `4xx` es seguro para corregir y un `5xx` no lo es.

## Lógica
### Identidad del cliente
```
al consultar clienteId (sin cambios en cuenta e historial):
  perfil = usarCarga(obtenerCliente(clienteId))
si cuenta es 404:  «No hay un cliente con ese UUID.», sin formulario      # como hoy
si no:
  IdentidadDelCliente: nombre y apellido si cargó; si falló, el UUID, el error y «Reintentar»   # RF-2.6.155.2
  FichaDeCuenta, formulario de bloqueo e historial siguen, aunque falle el perfil
```
`IdentidadDelCliente` recibe solo `nombre` y `apellido`, nunca el perfil entero (RF-2.6.155.1, RNF-19.155.1).

### Alta de un bloqueo (`logica/bloqueo-nuevo.ts`)
```
fases: editando | confirmando | esperando | rechazado | incierto(dialogoAbierto) | hecho
estado: { fase, campos, error?, erroresDeCampo? }

cambiar(campos):  solo en editando o hecho (en hecho vuelve a editando)
pedir():          validarBloqueo(campos); si hay errores, quedan en erroresDeCampo y sigue editando
                  si no, confirmando                                     # RF-2.6.155.3
cancelar():       confirmando o rechazado → editando: nada a M2, campos intactos, misma clave   # RF-2.6.155.5
                  incierto(abierto) → incierto(cerrado)                  # RF-2.6.155.11
reabrir():        incierto(cerrado) → incierto(abierto)
confirmar():      solo desde confirmando (un segundo toque no hace nada: un solo pedido, RNF-08);
                  vuelve a validar (la fecha pudo vencer con el diálogo abierto);
                    si falla: editando, con el error junto al campo y sin llamar a M2
                  esperando: crear(campos, clave.obtener())
  éxito:          clave.descartar(); campos vacíos; hecho con el aviso «Bloqueo registrado.» (como hoy); alCrear() recarga   # RF-2.6.83.2
  fallo 422 /errores/idempotencia-reutilizada (se mira antes que las demás ramas, también en reintentar()):
                  clave.descartar(); alCrear(); editando con el aviso de RF-2.6.155.12; el diálogo se cierra
  fallo, falloDeBloqueo = 'corregible' (otro 4xx):
                  rechazado: el diálogo sigue abierto con el error y solo «Cancelar»; la clave se conserva   # RF-2.6.155.8
  fallo, falloDeBloqueo = 'incierto' (5xx, sin respuesta, 2xx ilegible):
                  incierto(abierto) con error; campos deshabilitados; la clave se conserva   # RF-2.6.155.9
reintentar():     solo desde incierto(abierto): esperando con los mismos campos y la misma clave, sin volver a validar
                  (si validara, una fecha vencida destrabaría los campos con una clave que M2 pudo guardar)
                  un 401 o 403 deja incierto(abierto) con el error (M2 mira la sesión antes que la clave)
                  un 5xx, sin respuesta o un 2xx ilegible deja incierto(abierto) con el error
                  otro 4xx va a rechazado y de ahí a editando (RF-2.6.155.13); un éxito, a hecho
```
La clave sigue la regla de hoy (se conserva ante un error y se descarta tras un éxito), así que `crearAccion` y las otras altas no cambian. Lo nuevo es la fase `incierto`, que traba los campos para que no se mande otro cuerpo con una clave que M2 pudo haber guardado. Así se evita el `422` de clave reutilizada o un duplicado con una clave nueva (RNF-08). La fase termina con un reintento que recibe un éxito o un `4xx` distinto de `401` y `403` (RF-2.6.155.13), o al desmontarse el formulario (salir de la pantalla o consultar otro cliente), que descarta la clave.

En la pantalla:
- En `confirmando`, `esperando`, `rechazado` e `incierto(abierto)`, el diálogo muestra `nombreParaConfirmar` completo y `resumenDeBloqueo` (RF-2.6.155.10).
- En `incierto(cerrado)`, el formulario muestra el aviso de RF-2.6.155.11 y su «Reintentar», que llama a `reabrir()`. Al cerrar el diálogo en esa fase, el foco va a ese botón, porque «Bloquear cliente» queda deshabilitado y `<dialog>` lo devolvería a `body`.
- El diálogo recibe un `EstadoAccion` armado desde la fase: `confirmando` → `inactiva`; `esperando` → `esperando`; `rechazado` e `incierto(abierto)` → `fallida` con el error. En `editando`, `incierto(cerrado)` y `hecho`, el diálogo está cerrado.
- `trasElError` del diálogo da `'reintentar'` si `falloDeBloqueo(error)` es `'incierto'` o si la fase sigue en `incierto` (el `401` o `403` de un reintento), y `'cancelar'` si no. En `incierto(abierto)`, su botón llama a `reintentar()`, no a `confirmar()`.
- El foco al cerrar sigue el orden de RNF-15.155.5. `NuevoBloqueo` lo mueve a mano después del render en que el diálogo se cierra, con `destinoDelFoco([campo con error, botón que abrió, «Reintentar» del formulario, «Bloquear cliente», título «Bloquear al cliente»])`. Hace falta porque `<dialog>` lo devolvería al botón que lo abrió aunque ya no exista (el «Reintentar» del formulario, después de `reabrir`) o esté deshabilitado (en el modo real, tras un `401`, `fuente.vencer()` deshabilita todo `BotonAccion`, `boton-accion.tsx:38`).
- El controlador recibe `ahora` (un reloj inyectable, `new Date` por defecto) para validar la fecha. Así la prueba de integración puede pasar una fecha que el panel acepta y M2 ya considera vencida.

### Levantar
```
«Levantar» en un bloqueo vigente: DialogoConfirmar con el motivo del bloqueo y campo «Motivo del levantamiento» (foco al campo)
Cancelar o Escape: cerrar sin llamar a M2; el motivo escrito se descarta; el foco vuelve a «Levantar»   # RF-2.6.155.5
Confirmar: validarLevantamiento; si hay error, junto al campo y sin llamar a M2                         # RF-2.6.155.4
           si no, levantarBloqueo (usarAccion, sin clave: es un PATCH y levantar dos veces da 409)
  éxito:   cerrar; recargar; foco al subtítulo «Historial de bloqueos» (el botón ya no existe)
  fallo:   el error en el diálogo con mensajeDeBloqueo; trasElError = trasFalloDeLevantamiento:
           5xx o sin respuesta: «Reintentar»; 400: el motivo sigue en el campo y «Levantar» vuelve a validar y enviar;
           404 o 409 (ya levantado o ya vencido): recargar y solo «Cancelar»                        # RF-2.6.155.7
  al cerrar: destinoDelFoco([«Levantar» que lo abrió, título «Historial de bloqueos»])                        # RNF-15.155.5
             (un error de validación no cierra este diálogo, así que no hay campo con error afuera)
```
Si un levantamiento sin respuesta se aplicó y el reintento recibe `409` «ya estaba levantado», el mensaje de hoy alcanza: la lista recargada muestra quién lo levantó.

### Cambios sin guardar
- `NuevoBloqueo` llama a `usarGuardia(campos distintos de BLOQUEO_NUEVO)`.
- El diálogo de levantamiento llama a `usarGuardia(motivo no vacío)` mientras está abierto (RNF-15.155.1, RNF-15.119.4).
- Con un diálogo modal abierto, el menú queda inerte. «Atrás» sí pasa por la guardia, y su diálogo se apila arriba.
- Consultar un UUID distinto del `clienteId` actual pasa por `guardia.salir(() => setClienteId(nuevoId))`: si hay cambios sin guardar o campos trabados en `incierto`, abre el diálogo de la guardia; si cancela, conserva el cliente actual, lo escrito y la clave; si confirma, cambia `clienteId` y desmonta `BloqueosDelCliente`. Buscar el mismo `clienteId` no pasa por la guardia porque no desmonta el formulario (RNF-15.155.6).

### Espacio de evaluación
```
variante = !modoReal && esEvaluacion(ruta.pantalla) ? 'evaluacion' : 'app'
app:        menuDe(rol); si !modoReal y herramientasDe(rol) no está vacío: «Evaluación» → enlace(entradaDeEvaluacion(rol))
evaluacion: etiqueta «Evaluación»; herramientasDe(rol); si menuDe(rol) no está vacío: «Volver a la app» → enlace(inicioDe(rol))
```
- **SERVICIO:** entra por `inicioDe` a Otro módulo y no ve «Volver a la app».
- **CONDUCTOR:** conserva su grupo de app («Perfil de un cliente», que da `403`) y ve las tres herramientas generales.
- **Modo real:** `menuDe` ya no tiene «Herramientas», así que desaparece el filtro de `menu-lateral.tsx:75`.

## Integraciones
Ninguna nueva. Todo pedido va a M2 por el proxy del panel, con el tiempo máximo y el `504` del panel de hoy (spec 071). Para `falloDeBloqueo`, ese `504` es «sin respuesta».

## Decisiones
- **Clave de idempotencia:** se usa la regla de hoy, más la fase `incierto`.
  - Por qué: M2 borra la reserva cuando un alta falla, así que no hace falta renovar la clave para corregir. Un `5xx` puede llegar con el bloqueo ya guardado, así que en ese caso no se dejan cambiar los datos.
  - Alternativa descartada: renovar la clave ante un `4xx`. No cambia nada en M2 (spec, Decisiones).
- **Qué es «incierto»:** `sinRespuesta`, un `5xx` o un `2xx` ilegible.
  - Por qué: así no hace falta distinguir un `problem+json` de M2 del HTML de un proxy, porque decide el código.
  - Alternativa descartada: mirar el `type` del error. Casi todos los errores de M2 usan `about:blank`.
- **El alta va en un controlador puro.** Las pruebas de integración dibujan con `renderToStaticMarkup`, sin DOM interactivo, y no se pueden agregar jsdom ni testing-library (RNF-02.155.1). Con el controlador, la integración prueba las fases y la clave contra M2 real, y el navegador prueba lo interactivo.
- **`DialogoConfirmar` gana cuatro props opcionales** y no se crea un componente nuevo: la spec pide no crear otros. Sin esas props, Direcciones, la guardia y la sección base se ven igual.
- **Foco:** sigue el orden de RNF-15.155.5, con `destinoDelFoco`, y la pantalla lo mueve a mano después de cerrar.
  - Los títulos «Bloquear al cliente» y «Historial de bloqueos» llevan `tabIndex={-1}`: son el último destino y siempre lo aceptan, aunque la sesión vencida deshabilite los botones.
  - Por qué: `<dialog>` devuelve el foco al elemento que lo tenía al abrir, y si ya no existe (el «Levantar» de una lista recargada, el «Reintentar» del formulario después de `reabrir`) o está deshabilitado, queda en `body`.
  - Alternativa descartada: dejarlo al navegador y aceptar el foco perdido en esos casos.
- **Una sola barra lateral con dos variantes:** el menú del teléfono, Escape, el foco, el selector de tema y la guardia valen para los dos espacios (RNF-15.155.3) sin copiar código.
- **«Evaluación» lleva a la primera herramienta del rol.** No hay una pantalla índice de evaluación, porque sería una ruta nueva sin contenido.

## Pruebas
- **Unitarias** (`pruebas/panel/unitarias/`):
  - `menu.test.ts`: `menuDe` sin herramientas, y el SERVICIO sin grupo. `herramientasDe` por rol y con `undefined`. `esEvaluacion` para todas las pantallas y `entradaDeEvaluacion`.
    - Se reescriben con `menuDe` o `herramientasDe`, según corresponda, las cuatro pruebas de `menu.test.ts` que hoy esperan herramientas en `menuDe`: «el CLIENTE ve su cuenta, empezando por Inicio (spec 119, T6), y las herramientas», «el OPERADOR ve los bloqueos; el SERVICIO, la consulta de otro módulo; el CONDUCTOR, el perfil», «toda pantalla, salvo «Calificar» (se llega desde el historial), está en algún menú» (pasa a mirar `menuDe` y `herramientasDe` juntos) y «la «Demostración» está en el menú de los cuatro roles, en Herramientas, y no sin sesión (spec 072, T14)». También el `it.each(ROLES)` «la pantalla de inicio de %s está en su menú y «Ingresar» no» (líneas 51-54), que con el SERVICIO pasa a buscar su inicio en `herramientasDe`.
  - `otro-modulo.test.ts:23-28`: el SERVICIO tiene Otro módulo en `herramientasDe`, no en `menuDe`.
  - `bloqueos.test.ts`:
    - `nombreParaConfirmar` con perfil, sin perfil y con 100 + 100 caracteres;
    - `resumenDeBloqueo` con fecha y sin ella;
    - `falloDeBloqueo` con `400`, `401`, `403`, `404` y `422` (corregibles), con `500` y `503`, con el `504` del panel, sin conexión y con un `201` ilegible (inciertos);
    - `trasFalloDeLevantamiento` con `400`, `404`, los dos `409`, `503` y sin respuesta;
    - `mensajeDeBloqueo` con los dos `409` y con el aviso de RF-2.6.155.12. El caso de `bloqueos.test.ts:103` y la aserción de `pantalla-operador.test.ts:230` pasan a buscar ese aviso.
  - `foco.test.ts` (nuevo): `destinoDelFoco` con objetos simulados salta los que no están en la página y los deshabilitados, y devuelve el último cuando los demás fallan.
  - `bloqueo-nuevo.test.ts`: las fases con un `crear` simulado. Cubre:
    - `cancelar` no llama y deja los campos;
    - `confirmar` vuelve a validar, y un segundo `confirmar` mientras espera no llama otra vez;
    - un `4xx` lleva a `rechazado` y `cancelar`, a `editando` con la misma clave;
    - el `422` de clave reutilizada descarta la clave, recarga y deja `editando` con el aviso, también si llega en `reintentar`;
    - un `5xx` lleva a `incierto` y traba `cambiar`;
    - `reintentar` en `incierto` manda los mismos campos y la misma clave, sin volver a validar;
    - un `401` o `403` en ese reintento deja `incierto`, y otro `4xx` destraba;
    - cerrar y reabrir en `incierto`;
    - un éxito descarta la clave y deja el aviso «Bloqueo registrado.».
  - `contraste.test.ts`: los tokens `--evaluacion-*` con al menos 4,5:1 en claro y oscuro, también `--evaluacion-suave` como texto secundario.
  - `componentes.test.ts`: `IdentidadDelCliente` con nombre (sin teléfono ni fecha de nacimiento) y caída (UUID y «Reintentar»), y `DialogoConfirmar` sin las props nuevas igual que hoy.
- **Integración** (`pruebas/panel/integracion/`, con M2 real y su base en contenedor):
  - `pantalla-operador.test.ts` usa el controlador `crearBloqueoNuevo` en lugar de la copia que hoy arma `formulario()`. Sus dos pruebas que usan `formulario()` (líneas 188-207, respuesta perdida, y 209-219, dos toques seguidos) se reescriben con el controlador. Comprueba con M2 real:
    - confirmar crea un solo bloqueo;
    - un `422` (fecha que el panel acepta con `ahora` atrasado y que M2 ya considera vencida) y la corrección van con la misma clave, que se lee con un `spyOn` sobre `api.crearBloqueo` que deja pasar el pedido, y M2 la registra;
    - un `503` con la base confirmada: el primer `crear` hace el pedido real a M2 y después lanza un `503`. El reintento, con la misma clave y los mismos datos, recibe el bloqueo ya guardado y deja una sola fila;
    - el `409` de un bloqueo ya levantado y el de uno ya vencido (la prueba de la línea 115 sigue).
  - `espacio-evaluacion.test.ts` (nuevo): dibuja `MenuLateral` estático y comprueba:
    - en la app, sin herramientas y con «Evaluación» al pie;
    - en evaluación, la etiqueta, las herramientas del rol y «Volver a la app»;
    - el SERVICIO sin «Volver a la app», y el CONDUCTOR con las tres herramientas;
    - en el modo real, sin «Evaluación»;
    - sin sesión, sin «Evaluación».
  - Las pruebas de hoy de las cuatro herramientas siguen en verde.
- **Navegador** (`pruebas/panel/navegador/`):
  - `rediseno.test.ts` suma Operador con un cliente consultado y las cuatro herramientas en el espacio de evaluación. En los cuatro anchos y los dos temas comprueba:
    - que no hay desplazamiento horizontal;
    - que los controles miden 44 px;
    - que axe no marca violaciones serias ni críticas, también con los dos diálogos abiertos.
  - `operador.test.ts` (nuevo) se escribe en dos partes. T6 suma los casos de bloquear y T7 los de levantar, cada uno antes de su código. Comprueba:
    - nombre y apellido de 100 caracteres, recortados en la identidad y completos en el diálogo, sin desborde a 360 px;
    - un motivo de 500 caracteres sin desborde, en los dos diálogos;
    - el diálogo con teclado: el foco entra (al campo, en el de levantar), Escape cancela y el foco vuelve al botón;
    - cancelar conserva lo escrito y no manda nada;
    - al bloquear, un `4xx` con el error en el diálogo y solo «Cancelar»;
    - una respuesta perdida, armada con `page.route`, `route.fetch()` y `abort`: los campos quedan deshabilitados, el aviso y «Reintentar» aparecen en el formulario y el foco va ahí al cerrar el diálogo;
    - reabrir desde ese «Reintentar» y recibir un `4xx`, fabricado con `route.fulfill` (con `route.fetch()`, M2 ya guardó el primer intento y respondería `201`): al cancelar, el foco va a «Bloquear cliente»;
    - una fecha que vence con el diálogo abierto: al confirmar, el foco va al campo con error;
    - al levantar, un `400` que deja corregir el motivo; un `409` que recarga, deja solo «Cancelar» y lleva el foco a «Historial de bloqueos»; y el foco ahí después de un éxito;
    - con un motivo escrito, un enlace del menú pide confirmación; con el diálogo de levantar abierto, la pide «Atrás»;
    - con un motivo escrito o en fase `incierto`, buscar otro UUID pide confirmación con la guardia (cancelar conserva cliente y escrito/clave; confirmar carga el otro cliente), mientras que buscar el mismo UUID no pregunta (RNF-15.155.6);
    - el encabezado no muestra el nombre del cliente consultado.
  - `menu-tema.test.ts` suma el menú del teléfono y el selector de tema en el espacio de evaluación.
- **Modo real** (`pruebas/front-keycloak/`):
  - `sesion.test.ts:44-47` hoy espera el `POST` después de tocar «Bloquear cliente». Se adapta en T6 para confirmar en el diálogo.
  - En T9, una prueba con `operador1` comprueba la identidad y el bloqueo a través del diálogo, que no aparece «Evaluación», que `#/otro-modulo`, `#/m6-simulado` y `#/demostracion` dan «Acceso no permitido», y que `#/detalle-tecnico` abre sin enlace.
- **Contrato:** `npm run contrato:test` sin cambios.

## Trazabilidad
| Requisito | Dónde se cubre |
|---|---|
| RF-2.6.83.2 | `operador.tsx`, `bloqueo-nuevo.ts` (recarga tras éxito); integración del operador y modo real |
| RF-2.6.155.1 | `identidad-del-cliente.tsx`, carga de `obtenerCliente`; `componentes.test.ts` |
| RF-2.6.155.2 | `identidad-del-cliente.tsx` (caída), el resto operable; `componentes.test.ts` y navegador |
| RF-2.6.155.3 | `bloqueo-nuevo.ts` (`pedir`, `confirmar`), `resumenDeBloqueo`; unitarias e integración |
| RF-2.6.155.4 | Levantamiento con `campo` en `DialogoConfirmar`; navegador |
| RF-2.6.155.5 | `cancelar` del controlador y del levantamiento; `bloqueo-nuevo.test.ts` y navegador |
| RF-2.6.155.6 | `mensajeDelError`, `falloDeBloqueo`; unitarias e integración (`422`, `503`) |
| RF-2.6.155.7 | `trasFalloDeLevantamiento` («Reintentar», corregir o solo «Cancelar»), recarga ante `404` y los dos `409`; unitarias, integración y navegador |
| RF-2.6.155.8 | `falloDeBloqueo` corregible y la clave conservada; `bloqueo-nuevo.test.ts` e integración (`422` y corrección) |
| RF-2.6.155.9 | Fase `incierto`, `Campo deshabilitado`; `bloqueo-nuevo.test.ts`, integración (`503` con la base confirmada) y navegador (respuesta perdida) |
| RF-2.6.155.10 | `nombreParaConfirmar` sin recortar en el diálogo; navegador (100 + 100 caracteres) |
| RF-2.6.155.11 | `incierto(cerrado)`, aviso y «Reintentar» del formulario, foco; `bloqueo-nuevo.test.ts` y navegador |
| RF-2.6.155.12 | Rama del `422` `/errores/idempotencia-reutilizada` en el controlador y texto en `mensajeDeBloqueo`; `bloqueos.test.ts` y `bloqueo-nuevo.test.ts` |
| RF-2.6.155.13 | `reintentar()`: éxito o `4xx` destraban; `401`, `403`, `5xx`, sin respuesta o `2xx` ilegible siguen en `incierto`; `bloqueo-nuevo.test.ts` |
| RNF-02.155.1 | Solo `panel/`, `pruebas/` y la spec; revisión del diff en la validación |
| RNF-07.155.1 | Las pruebas de arriba; `rediseno.test.ts` en cuatro anchos y dos temas; pruebas de la 072 y la 083 reescritas |
| RNF-12.155.1 | `menu.ts`, `menu-lateral.tsx`; `permisos-reales.ts` de hoy; `espacio-evaluacion.test.ts` y modo real |
| RNF-15.155.1 | Composición de la 119 en `operador.tsx`, `usarGuardia`; navegador |
| RNF-15.155.6 | `guardia.salir` al cambiar de `clienteId` en `Operador` (`operador.tsx`); `operador.test.ts` |
| RNF-15.155.2 | `menu.ts`, `menu-lateral.tsx`, tokens `--evaluacion-*`; `espacio-evaluacion.test.ts` |
| RNF-15.155.3 | Misma barra con menú del teléfono y selector de tema; `contraste.test.ts` y navegador |
| RNF-15.155.4 | `DialogoConfirmar` (`campo`, foco al abrir, sin cancelar mientras espera, foco a «Cancelar» con `'cancelar'`); navegador |
| RNF-15.155.5 | `destinoDelFoco` y los títulos con `tabIndex={-1}`; `foco.test.ts` y navegador |
| RNF-19.155.1 | UUID en el estado de React, `IdentidadDelCliente` solo con nombre y apellido, nombre fuera de `perfil-actual`; `componentes.test.ts` y navegador |
| RNF-20.155.1 | `panel/DESIGN.md`, `panel/PRODUCT.md` y guía |
| RNF-15.83.1 (spec 083, en lo del operador y la evaluación) | RNF-15.155.1 a RNF-15.155.3 |

## Dudas abiertas
Ninguna.
