# Tareas — Spec 155: interfaz rediseñada del operador y espacio de evaluación

Diez tareas en orden de dependencia. Cada una deja en verde `npm test`, lint y build. Las que tocan pantallas también dejan en verde `npm run panel:navegador` y `npm run front:keycloak`. Si una prueba existente busca algo que cambió, se reescribe en la misma tarea y se nombra en la guía (plan, Pruebas). Modelo sugerido:
- Sonnet: T1, T3, T4, T8 y T10.
- Opus: T2, T5, T6, T7 y T9, que tienen más estados, mueven el foco o cambian la navegación.

## Espacio de evaluación

- [ ] **T1. Tokens grafito y menú separado de las herramientas.** RNF-15.155.2, RNF-15.155.3, RNF-12.155.1
  - Hecho cuando: `estilos/variables.css` define los siete tokens `--evaluacion-*` en claro y en oscuro, y `contraste.test.ts` comprueba al menos 4,5:1 entre el texto y el fondo de la barra y entre el elemento activo y su texto, en los dos temas.
    - `logica/menu.ts` exporta `menuDe` (sin «Herramientas»; el SERVICIO sin grupo), `herramientasDe` (`[]` sin sesión), `esEvaluacion` y `entradaDeEvaluacion`.
    - `menu.test.ts` lo comprueba para los cuatro roles, sin sesión y para todas las pantallas. Sus pruebas de las líneas 14, 44-46, 49-52, 54-58 y 62-67 (072/T14 y 083) se reescriben con `menuDe` o `herramientasDe`.
    - `otro-modulo.test.ts:23-28` busca Otro módulo en `herramientasDe('SERVICIO')`.
    - `menu-lateral.tsx` usa `menuDe`, deja de filtrar «Herramientas» en el modo real y, en el modo de desarrollo, sigue mostrando `herramientasDe(rol)` al final hasta T2. Así ninguna pantalla queda sin enlace entre tareas.
- [ ] **T2. Barra lateral con la variante de evaluación.** RNF-15.155.2, RNF-15.155.3, RNF-12.155.1
  - Hecho cuando: en el modo de desarrollo y con sesión, la barra de la app muestra «Evaluación» al pie, que lleva a `entradaDeEvaluacion(rol)`.
    - En las cuatro herramientas, la barra usa la clase grafito, la etiqueta «Evaluación», `herramientasDe(rol)` y «Volver a la app» hacia `inicioDe(rol)`; para el SERVICIO no aparece.
    - En el modo real y sin sesión, no aparece «Evaluación».
    - `espacio-evaluacion.test.ts` (nuevo) lo comprueba con CLIENTE, OPERADOR, SERVICIO y CONDUCTOR, en el modo real y sin sesión.
    - `menu-tema.test.ts` comprueba el menú del teléfono (Escape y foco) y el selector de tema dentro del espacio de evaluación.
    - Las pruebas de las cuatro herramientas siguen en verde.

## Operador

- [ ] **T3. Lógica de la confirmación y de los errores.** RF-2.6.155.3, RF-2.6.155.6, RF-2.6.155.7, RF-2.6.155.8, RF-2.6.155.9, RF-2.6.155.10
  - Hecho cuando: `logica/bloqueos.ts` exporta `nombreParaConfirmar`, `resumenDeBloqueo`, `falloDeBloqueo` y `sePuedeReintentarLevantamiento`, y `mensajeDeBloqueo` cubre los dos `409` del levantamiento.
    - `bloqueos.test.ts` comprueba:
      - el nombre con perfil, sin perfil y con 100 + 100 caracteres;
      - el resumen con fecha y sin ella;
      - `falloDeBloqueo` con `400`, `401`, `403`, `404` y `422` (corregibles) y con `500`, `503`, el `504` del panel, sin conexión y un `201` ilegible (inciertos);
      - el reintento del levantamiento con `400`, `404`, los dos `409`, `503` y sin respuesta.
- [ ] **T4. Identidad del cliente en la ficha.** RF-2.6.155.1, RF-2.6.155.2, RNF-19.155.1
  - Hecho cuando: `componentes/identidad-del-cliente.tsx` muestra el nombre y el apellido recortados con «…» por CSS, o el UUID con el error y «Reintentar».
    - `BloqueosDelCliente` carga `obtenerCliente` y la dibuja arriba de `FichaDeCuenta`, y con el perfil caído el estado y los bloqueos siguen operables.
    - No publica el nombre en `perfil-actual`.
    - `componentes.test.ts` comprueba los dos casos y que no aparecen ni el teléfono ni la fecha de nacimiento.
    - `pantalla-operador.test.ts` sigue en verde con el `404` de hoy.
- [ ] **T5. Controlador del alta de un bloqueo.** RF-2.6.155.3, RF-2.6.155.5, RF-2.6.155.6, RF-2.6.155.8, RF-2.6.155.9, RF-2.6.155.11, RF-2.6.83.2
  - Hecho cuando: `logica/bloqueo-nuevo.ts` implementa las fases del plan (`editando`, `confirmando`, `esperando`, `incierto` abierto y cerrado, `hecho`) con la clave de hoy, y `hooks/usar-bloqueo-nuevo.ts` lo conecta con React y con `usarClaveDeIdempotencia`. Ninguna pantalla lo usa todavía.
    - `bloqueo-nuevo.test.ts` comprueba con un `crear` simulado:
      - `cancelar` no llama y deja los campos;
      - `confirmar` vuelve a validar la fecha;
      - un `4xx` vuelve a `editando` con la misma clave;
      - un `5xx` lleva a `incierto` y `cambiar` no tiene efecto;
      - `reintentar` manda los mismos campos y la misma clave;
      - un `4xx` en ese reintento destraba;
      - cerrar y reabrir en `incierto`;
      - un éxito descarta la clave y vacía los campos.
    - `pantalla-operador.test.ts` reemplaza su `formulario()` por el controlador y comprueba con M2 real:
      - un solo bloqueo al confirmar;
      - un `422` y la corrección con la misma clave, vista en el encabezado, que M2 registra;
      - un `503` después de que M2 guardó: el reintento con la misma clave deja una sola fila.
- [ ] **T6. Bloquear con diálogo.** RF-2.6.155.3, RF-2.6.155.5, RF-2.6.155.9, RF-2.6.155.10, RF-2.6.155.11, RNF-15.155.1, RNF-15.155.4
  - Hecho cuando: `DialogoConfirmar` acepta `mensajeDelError` y `sePuedeReintentar`, y `Campo` acepta `deshabilitado`, los dos sin cambios para quien no los pasa.
    - `NuevoBloqueo` usa `usarBloqueoNuevo`:
      - «Bloquear cliente» abre el diálogo con el nombre completo y el resumen;
      - en `incierto` los campos quedan deshabilitados, y al cerrar el diálogo el formulario muestra el aviso de RF-2.6.155.11 con su «Reintentar», que recibe el foco;
      - los campos se registran en la guardia.
    - `pruebas/front-keycloak/sesion.test.ts:44-47` confirma en el diálogo antes de esperar el `POST`.
    - `componentes.test.ts` comprueba que `DialogoConfirmar` sin las props nuevas se dibuja igual que hoy.
    - Las pruebas de hoy de Direcciones y de la guardia siguen en verde.
- [ ] **T7. Levantar con diálogo y motivo.** RF-2.6.155.4, RF-2.6.155.5, RF-2.6.155.7, RF-2.6.83.2, RNF-15.155.1, RNF-15.155.4
  - Hecho cuando: `DialogoConfirmar` acepta `campo` (el foco va al campo al abrir).
    - «Levantar» abre el diálogo con el motivo del bloqueo y «Motivo del levantamiento». El formulario ya no está dentro de la fila.
    - Un motivo inválido se marca junto al campo sin pedir nada.
    - Cancelar o Escape descarta el motivo.
    - Ante `404` y los dos `409`, recarga sin «Reintentar».
    - Después de un éxito, el foco va a «Historial de bloqueos».
    - Con el diálogo abierto y un motivo escrito, se registra en la guardia.
    - `pantalla-operador.test.ts` sigue en verde con los dos `409`, y su prueba de levantar se reescribe si buscaba el formulario dentro de la fila.

## Verificación

- [ ] **T8. Pruebas de navegador del operador y del espacio de evaluación.** RNF-07.155.1, RNF-15.155.1, RNF-15.155.3, RNF-15.155.4, RF-2.6.155.10, RF-2.6.155.11, RNF-19.155.1
  - Hecho cuando: `rediseno.test.ts` suma Operador con un cliente consultado y las cuatro herramientas en el espacio de evaluación. En 360, 768, 1280 y 1440 px, en claro y oscuro, comprueba que no hay desplazamiento horizontal, que los controles miden 44 px y que axe no marca violaciones serias ni críticas, también con los dos diálogos abiertos.
    - `operador.test.ts` (nuevo) comprueba:
      - 100 + 100 caracteres, recortados en la identidad y completos en el diálogo, sin desborde a 360 px;
      - un motivo de 500 caracteres sin desborde;
      - el teclado en los dos diálogos: el foco entra, Escape cancela y el foco vuelve al botón;
      - cancelar conserva lo escrito y no manda pedidos;
      - una respuesta perdida, con `page.route`, `route.fetch()` y `abort`: los campos se deshabilitan, aparecen el aviso y «Reintentar», y el foco va ahí;
      - la guardia: un enlace del menú con un motivo escrito en el formulario, y «Atrás» con el diálogo de levantar abierto;
      - el encabezado no muestra el nombre del cliente consultado.
    - Si una herramienta no cumple el contraste o los 44 px, se ajusta su CSS en esta tarea.
- [ ] **T9. Modo real del operador y de la evaluación.** RNF-12.155.1, RF-2.6.155.1, RF-2.6.155.3, RF-2.6.83.2
  - Hecho cuando: una prueba de `pruebas/front-keycloak/` comprueba con `operador1`:
    - la identidad con nombre y apellido;
    - un bloqueo confirmado en el diálogo, que aparece en el historial;
    - que la barra no tiene «Evaluación» ni enlaces a herramientas;
    - que `#/otro-modulo`, `#/m6-simulado` y `#/demostracion` dan «Acceso no permitido»;
    - que `#/detalle-tecnico` abre sin enlace en la barra.

    `npm run front:keycloak` en verde.
- [ ] **T10. Documentación y cierre.** RNF-20.155.1, RNF-02.155.1
  - Hecho cuando: `panel/DESIGN.md` describe los tokens `--evaluacion-*`, la barra grafito con su acceso y su regreso, la identidad del cliente y los dos diálogos, incluida la fase en la que los campos quedan deshabilitados.
    - `panel/PRODUCT.md` describe la separación entre la app y la evaluación.
    - `git diff origin/main --stat` no toca `contrato/`, `src/`, `migraciones/` ni `package.json`.
    - `npm test`, `npm run panel:navegador`, `npm run front:keycloak`, lint, build y `spec-check` en verde.
