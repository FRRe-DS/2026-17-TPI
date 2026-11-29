# Tareas — Spec 155: interfaz rediseñada del operador y espacio de evaluación

Diez tareas en orden de dependencia. Cada una deja en verde `npm test`, lint y build. Las que tocan pantallas también dejan en verde `npm run panel:navegador` y `npm run front:keycloak`. Si una prueba existente busca un texto que cambió, se ajusta en la misma tarea (plan, Pruebas). Modelo sugerido:
- Sonnet: T1, T2, T4, T5, T8 y T10.
- Opus: T3, T6, T7 y T9, que tienen más estados, mueven el foco o cambian la navegación.

## Espacio de evaluación

- [ ] **T1. Tokens grafito del espacio de evaluación.** RNF-15.155.2, RNF-15.155.3
  - Hecho cuando: `estilos/variables.css` define `--evaluacion`, `--evaluacion-hover`, `--evaluacion-texto`, `--evaluacion-suave`, `--evaluacion-regla`, `--evaluacion-activo` y `--evaluacion-activo-texto` en claro y en oscuro; `contraste.test.ts` comprueba al menos 4,5:1 entre el texto y el fondo de la barra, y entre el elemento activo y su texto, en los dos temas; ningún componente los usa todavía.
- [ ] **T2. Menú de la app y herramientas por separado.** RNF-15.155.2, RNF-12.155.1
  - Hecho cuando: `logica/menu.ts` exporta `menuDe(rol)`, que ya no tiene el grupo «Herramientas», y en el que el SERVICIO no tiene grupo.
    - Exporta también `herramientasDe(rol)` (Otro módulo solo para el SERVICIO, y después Detalle técnico, M6 simulado y Demostración), `esEvaluacion(pantalla)` y `entradaDeEvaluacion(rol)`.
    - `menu.test.ts` lo comprueba para los cuatro roles y para todas las pantallas.
    - `menu-lateral.tsx` usa `menuDe` y deja de filtrar «Herramientas» en el modo real.
    - En el modo de desarrollo, la barra sigue mostrando las herramientas al final, con `herramientasDe`, hasta T3. Así ninguna pantalla queda sin enlace entre tareas.
    - Las pruebas de hoy siguen en verde.
- [ ] **T3. Barra lateral con la variante de evaluación.** RNF-15.155.2, RNF-15.155.3, RNF-12.155.1
  - Hecho cuando: en el modo de desarrollo, la barra de la app muestra «Evaluación» al pie, que lleva a `entradaDeEvaluacion(rol)`.
    - En las cuatro herramientas, la barra usa la clase grafito, la etiqueta «Evaluación», `herramientasDe(rol)` y «Volver a la app», que lleva a `inicioDe(rol)` y no aparece para el SERVICIO.
    - En el modo real no aparece «Evaluación».
    - Una prueba de integración (`espacio-evaluacion.test.ts`) lo comprueba con CLIENTE, OPERADOR, SERVICIO (entra directo, sin «Volver a la app») y CONDUCTOR (las tres herramientas generales).
    - `menu-tema.test.ts` comprueba el menú del teléfono (Escape y foco) y el selector de tema dentro del espacio de evaluación.
    - Las pruebas de las cuatro herramientas siguen en verde.

## Operador

- [ ] **T4. Lógica de la confirmación y de los errores.** RF-2.6.155.3, RF-2.6.155.6, RF-2.6.155.7, RF-2.6.155.8, RF-2.6.155.9
  - Hecho cuando: `logica/bloqueos.ts` exporta `nombreParaConfirmar`, `resumenDeBloqueo`, `m2Respondio`, `sePuedeReintentarBloqueo` y `sePuedeReintentarLevantamiento`, y `mensajeDeBloqueo` da el texto según la operación; `bloqueos.test.ts` comprueba:
    - el nombre con perfil, sin perfil y con 100 + 100 caracteres;
    - el resumen con fecha y sin ella;
    - `m2Respondio` con `400`, `422` y `503` de M2, con el `504` del panel, sin conexión y con un `502` con HTML;
    - las dos funciones de reintento con `400`, `404`, `409`, `422`, `503` y sin respuesta.
- [ ] **T5. Ficha del operador con el nombre del cliente.** RF-2.6.155.1, RF-2.6.155.2, RF-2.6.83.2, RNF-19.155.1
  - Hecho cuando: `BloqueosDelCliente` carga `obtenerCliente` junto al estado y los bloqueos, y muestra nombre y apellido arriba de `FichaDeCuenta`, recortados con «…» por CSS.
    - Si el perfil falla, muestra el UUID, el error y «Reintentar», y el estado y los bloqueos siguen operables.
    - No publica el nombre en `perfil-actual`.
    - `pantalla-operador.test.ts` comprueba: el nombre y el apellido sin teléfono ni fecha de nacimiento; el perfil caído con el resto operable; el `404` de hoy; y que el encabezado no muestra el nombre del cliente consultado.
- [ ] **T6. Bloquear con diálogo y clave según la respuesta.** RF-2.6.155.3, RF-2.6.155.5, RF-2.6.155.6, RF-2.6.155.8, RF-2.6.155.9, RF-2.6.83.2, RNF-15.155.1
  - Hecho cuando: `DialogoConfirmar` acepta `sePuedeReintentar`, sin cambios para quien no lo pasa.
    - «Bloquear cliente» valida y abre el diálogo con el nombre completo, el motivo y el fin o «hasta que se levante».
    - `NuevoBloqueo` descarta la clave cuando `m2Respondio`. Sin respuesta la conserva y deshabilita los campos hasta un éxito, y el formulario ofrece «Reintentar».
    - Registra los campos en la guardia (`usarGuardia`).
    - `pantalla-operador.test.ts` comprueba:
      - cancelar no pide nada y conserva los campos;
      - confirmar crea un solo bloqueo y recarga la cuenta;
      - un `422` seguido de una corrección lleva una clave nueva y no da `422`;
      - un tiempo agotado reintenta con la misma clave y deja un solo bloqueo en la base, con los campos deshabilitados.
    - Las pruebas de hoy de Direcciones y de la guardia siguen en verde.
- [ ] **T7. Levantar con diálogo y motivo.** RF-2.6.155.4, RF-2.6.155.5, RF-2.6.155.7, RF-2.6.83.2, RNF-15.155.1
  - Hecho cuando: `DialogoConfirmar` acepta `campo` (el foco va al campo al abrir).
    - «Levantar» abre el diálogo con el motivo del bloqueo y «Motivo del levantamiento».
    - Un motivo inválido se marca junto al campo sin pedir nada.
    - Ante `404` y `409`, recarga y no ofrece «Reintentar».
    - Después de un éxito, el foco va a «Historial de bloqueos».
    - El diálogo abierto se registra en la guardia mientras el motivo no está vacío.
    - El formulario de levantar ya no aparece dentro de la fila.
    - `pantalla-operador.test.ts` comprueba el motivo vacío, el éxito con recarga y el `409` de un bloqueo ya levantado; `componentes.test.ts` comprueba el foco al campo.

## Verificación

- [ ] **T8. Pruebas de navegador del operador y del espacio de evaluación.** RNF-07.155.1, RNF-15.155.1, RNF-15.155.3
  - Hecho cuando: `rediseno.test.ts` suma Operador con un cliente consultado y las cuatro herramientas en el espacio de evaluación. En 360, 768, 1280 y 1440 px, en claro y oscuro, comprueba que no hay desplazamiento horizontal, que los controles miden 44 px y que axe no marca violaciones serias ni críticas.
    - `operador.test.ts` comprueba:
      - nombre y apellido de 100 caracteres, recortados en la ficha y completos en el diálogo, sin desborde a 360 px;
      - un motivo de 500 caracteres sin desborde;
      - el diálogo con teclado: el foco entra, Escape cancela y el foco vuelve al botón que lo abrió;
      - con un motivo escrito, ir a otra sección pide confirmación.
    - Si alguna herramienta no cumple el contraste o los 44 px, se ajusta su CSS en esta tarea.
- [ ] **T9. Modo real del operador y de la evaluación.** RNF-12.155.1, RF-2.6.155.1, RF-2.6.155.3, RF-2.6.83.2
  - Hecho cuando: una prueba de `pruebas/front-keycloak/` comprueba con `operador1`:
    - la ficha con nombre y apellido;
    - un bloqueo confirmado en el diálogo, que aparece en el historial;
    - que la barra no tiene «Evaluación» ni enlaces a herramientas;
    - que `#/demostracion` y `#/m6-simulado` dan «Acceso no permitido»;
    - que `#/detalle-tecnico` sigue abriendo sin enlace en la barra.

    `npm run front:keycloak` en verde.
- [ ] **T10. Documentación y cierre.** RNF-20.155.1, RNF-02.155.1
  - Hecho cuando: `panel/DESIGN.md` describe los tokens `--evaluacion-*`, la barra grafito con su acceso y su regreso, la ficha del operador y los diálogos de bloqueo y levantamiento.
    - `panel/PRODUCT.md` describe la separación entre la app y la evaluación.
    - `git diff origin/main --stat` no toca `contrato/`, `src/`, `migraciones/` ni `package.json`.
    - `npm test`, `npm run panel:navegador`, `npm run front:keycloak`, lint, build y `spec-check` en verde.
