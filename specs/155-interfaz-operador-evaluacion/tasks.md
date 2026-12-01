# Tareas — Spec 155: interfaz rediseñada del operador y espacio de evaluación

Diez tareas en orden de dependencia. Cada una deja en verde `npm test`, lint y build. Las que tocan pantallas también dejan en verde `npm run panel:navegador` y `npm run front:keycloak`. Si una prueba existente busca algo que cambió, se reescribe en la misma tarea y se nombra en la guía (plan, Pruebas). Modelo sugerido:
- Sonnet: T1, T3, T4, T8 y T10.
- Opus: T2, T5, T6, T7 y T9, que tienen más estados, mueven el foco o cambian la navegación.

T6 y T7 escriben sus casos de `pruebas/panel/navegador/operador.test.ts` antes del código (en rojo). T8 queda para anchos, temas y axe, y para el recorte de la identidad de T4, que `renderToStaticMarkup` no puede medir. T5 y T6 son las más largas: si pasan de 30 minutos, la guía lo anota.

## Espacio de evaluación

- [x] **T1. Tokens grafito y menú separado de las herramientas.** RNF-15.155.2, RNF-15.155.3, RNF-12.155.1
  - Hecho cuando: `estilos/variables.css` define los siete tokens `--evaluacion-*` en claro y en oscuro, y `contraste.test.ts` comprueba al menos 4,5:1 entre el texto y el fondo de la barra, entre el texto secundario (`--evaluacion-suave`) y el fondo, y entre el elemento activo y su texto, en los dos temas.
    - `logica/menu.ts` exporta `menuDe` (sin «Herramientas»; el SERVICIO sin grupo), `herramientasDe` (`[]` sin sesión), `esEvaluacion` y `entradaDeEvaluacion`.
    - `menu.test.ts` lo comprueba para los cuatro roles, sin sesión y para todas las pantallas. Se reescriben con `menuDe` o `herramientasDe` sus cuatro pruebas que esperan herramientas en `menuDe`, nombradas por título en el plan (Pruebas): la del CLIENTE con las herramientas, la del OPERADOR, SERVICIO y CONDUCTOR, «toda pantalla … está en algún menú» y la de la «Demostración» de la 072/T14, más el `it.each(ROLES)` de la pantalla de inicio en su menú (líneas 51-54).
    - `otro-modulo.test.ts:23-28` busca Otro módulo en `herramientasDe('SERVICIO')`.
    - `menu-lateral.tsx` usa `menuDe`, deja de filtrar «Herramientas» en el modo real y, en el modo de desarrollo, sigue mostrando `herramientasDe(rol)` al final hasta T2. Así ninguna pantalla queda sin enlace entre tareas.
- [x] **T2. Barra lateral con la variante de evaluación.** RNF-15.155.2, RNF-15.155.3, RNF-12.155.1
  - Hecho cuando: en el modo de desarrollo y con sesión, la barra de la app muestra «Evaluación» al pie, que lleva a `entradaDeEvaluacion(rol)`.
    - En las cuatro herramientas, la barra usa la clase grafito, la etiqueta «Evaluación», `herramientasDe(rol)` y «Volver a la app» hacia `inicioDe(rol)`; para el SERVICIO no aparece.
    - En el modo real y sin sesión, no aparece «Evaluación».
    - `espacio-evaluacion.test.ts` (nuevo) lo comprueba con CLIENTE, OPERADOR, SERVICIO y CONDUCTOR, en el modo real y sin sesión.
    - `menu-tema.test.ts` comprueba el menú del teléfono (Escape y foco) y el selector de tema dentro del espacio de evaluación.
    - Las pruebas de las cuatro herramientas siguen en verde.

## Operador

- [x] **T3. Lógica de la confirmación y de los errores.** RF-2.6.155.3, RF-2.6.155.6, RF-2.6.155.7, RF-2.6.155.8, RF-2.6.155.9, RF-2.6.155.10, RF-2.6.155.12
  - Hecho cuando: `logica/bloqueos.ts` exporta `nombreParaConfirmar`, `resumenDeBloqueo`, `falloDeBloqueo` y `trasFalloDeLevantamiento`, y `mensajeDeBloqueo` da el aviso literal de RF-2.6.155.12 para el `422` de clave reutilizada; el caso de `bloqueos.test.ts:103` y la aserción de `pantalla-operador.test.ts:230` pasan a buscar ese aviso.
    - `bloqueos.test.ts` comprueba:
      - el nombre con perfil, sin perfil y con 100 + 100 caracteres;
      - el resumen con fecha y sin ella;
      - `falloDeBloqueo` con `400`, `401`, `403`, `404` y `422` (corregibles) y con `500`, `503`, el `504` del panel, sin conexión y un `201` ilegible (inciertos);
      - `trasFalloDeLevantamiento` con `400` (`'corregir'`), `404` y los dos `409` (`'cancelar'`), `503` y sin respuesta (`'reintentar'`);
      - el aviso de RF-2.6.155.12.
- [x] **T4. Identidad del cliente en la ficha.** RF-2.6.155.1, RF-2.6.155.2, RNF-19.155.1
  - Hecho cuando: `componentes/identidad-del-cliente.tsx` muestra el nombre y el apellido recortados con «…» por CSS, o el UUID con el error y «Reintentar».
    - `BloqueosDelCliente` carga `obtenerCliente` y la dibuja arriba de `FichaDeCuenta`, y con el perfil caído el estado y los bloqueos siguen operables.
    - No publica el nombre en `perfil-actual`.
    - `componentes.test.ts` comprueba los dos casos y que no aparecen ni el teléfono ni la fecha de nacimiento.
    - `pantalla-operador.test.ts` sigue en verde con el `404` de hoy.
- [x] **T5. Controlador del alta de un bloqueo.** RF-2.6.155.3, RF-2.6.155.5, RF-2.6.155.6, RF-2.6.155.8, RF-2.6.155.9, RF-2.6.155.11, RF-2.6.155.12, RF-2.6.155.13, RF-2.6.83.2
  - Hecho cuando: `logica/bloqueo-nuevo.ts` implementa las fases del plan (`editando`, `confirmando`, `esperando`, `rechazado`, `incierto` abierto y cerrado, `hecho`) con la clave de hoy y `ahora` inyectable, y `hooks/usar-bloqueo-nuevo.ts` lo conecta con React y con `usarClaveDeIdempotencia`. Ninguna pantalla lo usa todavía.
    - `bloqueo-nuevo.test.ts` comprueba con un `crear` simulado:
      - `cancelar` no llama y deja los campos;
      - `confirmar` vuelve a validar la fecha, y un segundo `confirmar` mientras espera no llama otra vez;
      - un `4xx` lleva a `rechazado` y `cancelar` a `editando` con la misma clave;
      - el `422` de clave reutilizada descarta la clave, recarga y deja `editando` con el aviso de RF-2.6.155.12, también si llega en `reintentar`;
      - un `5xx` lleva a `incierto` y `cambiar` no tiene efecto;
      - `reintentar` manda los mismos campos y la misma clave;
      - `reintentar` no vuelve a validar; un `401` o `403` en ese reintento deja `incierto`, y otro `4xx` lleva a `rechazado` y destraba;
      - cerrar y reabrir en `incierto`;
      - un éxito descarta la clave, vacía los campos y deja el aviso «Bloqueo registrado.».
    - `pantalla-operador.test.ts` reemplaza su `formulario()` por el controlador, reescribe con él sus pruebas de las líneas 188-207 (respuesta perdida) y 209-219 (dos toques seguidos), y comprueba con M2 real:
      - un solo bloqueo al confirmar;
      - un `422` (con `ahora` atrasado) y la corrección con la misma clave, leída con un `spyOn` sobre `api.crearBloqueo`, que M2 registra;
      - un `503` después de que M2 guardó: el reintento con la misma clave deja una sola fila.
- [x] **T6. Bloquear con diálogo.** RF-2.6.155.3, RF-2.6.155.5, RF-2.6.155.6, RF-2.6.155.8, RF-2.6.155.9, RF-2.6.155.10, RF-2.6.155.11, RF-2.6.155.12, RF-2.6.155.13, RNF-15.155.1, RNF-15.155.4, RNF-15.155.5
  - Hecho cuando: `DialogoConfirmar` acepta `mensajeDelError`, `textoEsperando` y `trasElError`, y `Campo` acepta `deshabilitado`, todos sin cambios para quien no los pasa.
    - El diálogo de bloqueo dice «Bloqueando…» mientras espera, y con `'cancelar'` el foco pasa a «Cancelar».
    - `Formulario` acepta `refDelTitulo` (su `<h2>` con `tabIndex={-1}`), sin cambios para quien no lo pasa.
    - `logica/foco.ts` exporta `destinoDelFoco`, y `foco.test.ts` comprueba con objetos simulados que salta los que no están en pantalla (desconectados u ocultos) y los deshabilitados, y que devuelve el último cuando los demás fallan.
    - `NuevoBloqueo` usa `usarBloqueoNuevo`:
      - «Bloquear cliente» abre el diálogo con el nombre completo y el resumen;
      - en `incierto` los campos quedan deshabilitados, y al cerrar el diálogo el formulario muestra el aviso de RF-2.6.155.11 con su «Reintentar», que recibe el foco;
      - el aviso de RF-2.6.155.12 aparece en el formulario donde hoy aparece «Bloqueo registrado.»;
      - al cerrar el diálogo, el foco sigue el orden de RNF-15.155.5, con el título «Bloquear al cliente» (`tabIndex={-1}`) como último destino;
      - los campos se registran en la guardia.
    - `pruebas/front-keycloak/sesion.test.ts:44-47` y `pruebas/panel/navegador/estados.test.ts:306-320` confirman en el diálogo antes de esperar el `POST` y «Bloqueando…».
    - `navegador/operador.test.ts` (nuevo, escrito antes del código) comprueba para bloquear: el nombre completo de 100 + 100 caracteres y un motivo de 500 en el diálogo, sin desborde a 360 px; el foco al abrir, Escape y el foco de vuelta; cancelar sin pedidos y con lo escrito; un `4xx` con el error en el diálogo y solo «Cancelar»; una respuesta perdida (`page.route`, `route.fetch()` y `abort`), con los campos deshabilitados, el aviso, «Reintentar» y el foco ahí; reabrir desde ese «Reintentar», recibir un `4xx` (con `route.fulfill`) y cancelar, con el foco en «Bloquear cliente»; una fecha que vence con el diálogo abierto, con el foco en el campo; la guardia con un enlace del menú; y que el encabezado no muestra el nombre del cliente.
    - `componentes.test.ts` comprueba que `DialogoConfirmar` sin las props nuevas se dibuja igual que hoy.
    - Las pruebas de hoy de Direcciones y de la guardia siguen en verde.
- [x] **T7. Levantar con diálogo y motivo.** RF-2.6.155.4, RF-2.6.155.5, RF-2.6.155.7, RF-2.6.83.2, RNF-15.155.1, RNF-15.155.4, RNF-15.155.5
  - Hecho cuando: `DialogoConfirmar` acepta `campo` (el foco va al campo al abrir), y el diálogo de levantar dice «Levantando…» mientras espera.
    - «Levantar» abre el diálogo con el motivo del bloqueo y «Motivo del levantamiento». El formulario ya no está dentro de la fila.
    - Un motivo inválido se marca junto al campo sin pedir nada.
    - Cancelar o Escape descarta el motivo.
    - `trasElError` es `trasFalloDeLevantamiento`: ante `404` y los dos `409`, recarga y deja solo «Cancelar»; ante `400`, deja corregir el motivo.
    - Al cerrar, el foco sigue el orden de RNF-15.155.5 con `destinoDelFoco`: si el «Levantar» que abrió el diálogo ya no está, va a «Historial de bloqueos» (`tabIndex={-1}`).
    - La función `sePuedeReintentar` de `operador.tsx` se elimina.
    - Después de un éxito, el foco va a «Historial de bloqueos».
    - Con el diálogo abierto y un motivo escrito, se registra en la guardia.
    - `pantalla-operador.test.ts` sigue en verde con los dos `409`, y su prueba de levantar se reescribe si buscaba el formulario dentro de la fila; lo mismo `navegador/estados.test.ts:322-326`.
    - `navegador/operador.test.ts` suma, antes del código: el foco al campo, Escape y el foco de vuelta; el motivo de 500 caracteres sin desborde; un `400` que deja corregir el motivo; un `409` que recarga, deja solo «Cancelar» y lleva el foco a «Historial de bloqueos» al cerrar; el foco ahí tras el éxito; y «Atrás» con el diálogo abierto y un motivo escrito, que pide confirmación.

## Verificación

- [x] **T8. Pruebas de navegador del rediseño y del espacio de evaluación.** RNF-07.155.1, RNF-15.155.1, RNF-15.155.3, RNF-19.155.1
  - Hecho cuando: `rediseno.test.ts` suma Operador con un cliente consultado y las cuatro herramientas en el espacio de evaluación. En 360, 768, 1280 y 1440 px, en claro y oscuro, comprueba que no hay desplazamiento horizontal, que los controles miden 44 px y que axe no marca violaciones serias ni críticas, también con los dos diálogos abiertos.
    - `navegador/operador.test.ts` ya tiene los casos de T6 y T7; esta tarea suma solo que la identidad recorta 100 + 100 caracteres sin desborde a 360 px y que la URL no lleva el UUID consultado.
    - Si una herramienta no cumple el contraste o los 44 px, se ajusta su CSS en esta tarea.
- [x] **T9. Modo real del operador y de la evaluación.** RNF-12.155.1, RF-2.6.155.1, RF-2.6.155.3, RF-2.6.83.2, RNF-15.155.5
  - Hecho cuando: una prueba de `pruebas/front-keycloak/` comprueba con `operador1`:
    - la identidad con nombre y apellido;
    - un bloqueo confirmado en el diálogo, que aparece en el historial;
    - que la barra no tiene «Evaluación» ni enlaces a herramientas;
    - que `#/otro-modulo`, `#/m6-simulado` y `#/demostracion` dan «Acceso no permitido»;
    - que `#/detalle-tecnico` abre sin enlace en la barra;
    - que, si la sesión vence (`401` fabricado con `route.fulfill`) con el diálogo de bloqueo abierto, al cerrarlo el foco queda en el título «Bloquear al cliente» (RNF-15.155.5).

    `npm run front:keycloak` en verde.
- [x] **T10. Documentación y cierre.** RNF-20.155.1, RNF-02.155.1
  - Hecho cuando: `panel/DESIGN.md` describe los tokens `--evaluacion-*`, la barra grafito con su acceso y su regreso, la identidad del cliente y los dos diálogos, incluida la fase en la que los campos quedan deshabilitados.
    - `panel/PRODUCT.md` describe la separación entre la app y la evaluación.
    - `git diff origin/main --stat` no toca `contrato/`, `src/`, `migraciones/` ni `package.json`.
    - `npm test`, `npm run panel:navegador`, `npm run front:keycloak`, lint, build y `spec-check` en verde.
- [x] **T11. Confirmar al buscar otro cliente con cambios sin guardar.** RNF-15.155.6
  - Hecho cuando: `Operador` en `panel/cliente/src/pantallas/operador.tsx` pasa la búsqueda de un UUID distinto del actual por `guardia.salir`, sin preguntar cuando es el mismo UUID.
    - `pruebas/panel/navegador/operador.test.ts` (escrito antes del código, en rojo) comprueba que, con un motivo escrito o en fase `incierto`, buscar otro UUID abre «Hay cambios sin guardar» (cancelar conserva cliente actual, escrito y clave; confirmar carga el cliente nuevo), mientras que buscar el mismo UUID no pregunta.
    - `specs/155-interfaz-operador-evaluacion/guia.md` suma la entrada `### T11`, el estado vuelve a `implementada` al validar y `npm run lint`, `npm run panel:build`, `npm test`, `npm run panel:navegador` y `spec-check` pasan en verde.
