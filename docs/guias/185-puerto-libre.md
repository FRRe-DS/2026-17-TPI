# 185 · Carrera de `puertoLibre()` en las pruebas de navegador

Issue #185 · rama `fix/185-puerto-libre`

## Qué pasaba

`puertoLibre()` (`pruebas/ayudas/arranque.ts`) abre un servidor en el puerto 0, lee el puerto que le dio el sistema, lo cierra y lo devuelve. Entre ese cierre y el `listen` real, otro proceso puede tomar el puerto. Las pruebas de navegador corren varios archivos a la vez, y `levantarPanelConM2` pedía así tres puertos seguidos: la API del M6 simulado, su control y el panel. Cuando perdía la carrera, el archivo entero fallaba con `listen EADDRINUSE` antes de empezar.

Pasó en la validación de la 155 (`demostracion.test.ts`) y en la de la 120 (`guardia.test.ts`, 13 pruebas salteadas). Las dos veces, la segunda corrida pasó entera.

## Qué cambió

- `pruebas/ayudas/arranque.ts`: `conPuertoLibre(usar, intentos = 5)`.
  - Elige un puerto con `puertoLibre()` y se lo pasa a `usar`, que lo pone a escuchar.
  - Si `usar` falla con `EADDRINUSE`, prueba con otro puerto, hasta `intentos` veces. Cualquier otro error sale enseguida, y al agotar los intentos sale el último.
- `pruebas/panel/ayudas/panel-con-m2.ts`: la API del M6 simulado, su control y el panel se levantan con `conPuertoLibre`.
  - La configuración del M6 recibe cada puerto antes de su intento. La API del M6 la arma `construir` en cada `abrir`, así que toma el puerto nuevo.
  - El control y el panel se arman de nuevo en cada intento, porque una app de Fastify que no pudo escuchar no se reutiliza: `escucharOCerrar` la cierra y deja salir el error.
- `pruebas/panel/navegador/inicio-auth.test.ts`: el panel OIDC de esa prueba, igual. Si la configuración falla, también se cierra el servidor de identidad de mentira.
- `pruebas/unitarias/puerto-libre.test.ts`, nuevo: cinco casos.
  - Usa el puerto y devuelve el resultado.
  - Ante `EADDRINUSE` prueba con otro.
  - Con un puerto tomado de verdad por otro servidor, termina escuchando en uno libre.
  - Otro error no se reintenta.
  - Se rinde después de `intentos`.

## Por qué así

- **Elegir el puerto antes y no escuchar en el 0.** Escuchar en el 0 elimina la carrera, pero estos tres servidores necesitan saber su puerto antes de escuchar:
  - la API del M6 simulado se cierra y se vuelve a abrir en el mismo puerto cuando pasa del modo caído al normal, y M2 ya tiene su dirección;
  - el panel valida el `Host` contra el puerto de su configuración.
  M2 sí escucha en el 0 (`escuchar` en `pruebas/ayudas/socket.ts`), porque nadie necesita su puerto antes.
- **Solo `EADDRINUSE`.** Reintentar ante cualquier error escondería fallas reales del arranque.
- **Fuera de alcance.** Siguen con `puertoLibre()` los usos fuera del proyecto `navegador`, en `pruebas/integracion/`, `pruebas/panel/http/` y `pruebas/panel/integracion/`.
  - Algunos arrancan procesos hijos (`arranque.test.ts`, `panel-humo.test.ts`, `parada.test.ts`): reintentar ahí es volver a lanzar el proceso.
  - Otros levantan servidores en el mismo proceso (`panel.test.ts`, `pantalla-ingresar.test.ts`).
  - En ninguno se vio la falla. El issue pide el arreglo donde pasó. Si aparece en otro, se aplica el mismo `conPuertoLibre`.
- **La reapertura del M6 tras el modo caído** sigue pudiendo chocar si otro proceso toma el puerto mientras está cerrado. Es una ventana mucho más chica y no se vio nunca. Arreglarla cambiaría el M6 simulado, que no es parte de este fix.

## Cómo se verifica

- `npx vitest run --project unitarias pruebas/unitarias/puerto-libre.test.ts`: primero en rojo (`conPuertoLibre is not a function`), después 5 de 5.
- `npm test`: 190 archivos, 6357 pruebas, en verde.
- `npm run panel:navegador` dos veces seguidas: 12 archivos y 327 pruebas cada vez, en verde y sin `EADDRINUSE`.
- `npm run lint`, `npm run build` y `node scripts/spec-check.mjs` en verde.
