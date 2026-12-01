# 187 · El panel arranca en el espacio de la ruta cargada

Issue #187 · rama `fix/187-espacio-inicial-desde-ruta` · RNF-15 (recuperación clara)

## Qué pasaba

En el modo real del panel (`panel/cliente/src/app-real.tsx`), el espacio elegido arrancaba siempre en `CLIENTE` (`useState<Espacio>('CLIENTE')`). Una cuenta con los dos roles, CLIENTE y OPERADOR (`cliente-operador1` en el realm de desarrollo), que recargaba la página o abría el enlace en `#/operador` volvía a `CLIENTE`:

- `permiteRutaReal('operador', sesion, 'CLIENTE')` da `false`: `operador` no es una pantalla del espacio CLIENTE.
- El panel mostraba «Acceso no permitido» aunque la cuenta sí tenía permiso, y había que cambiar de espacio a mano.

Lo marcó Codacy en la revisión de #184. El comportamiento ya estaba en `main`; #184 no lo trajo.

## Qué cambió

- `panel/cliente/src/logica/permisos-reales.ts`: `espacioDeRuta(pantalla)`, una función pura. `operador` → `OPERADOR`; cualquier otra pantalla → `CLIENTE`.
- `panel/cliente/src/app-real.tsx`: el estado inicial de `elegido` sale de `espacioDeRuta(interpretar(window.location.hash).pantalla)` en lugar de `'CLIENTE'`.

Las cuentas con un solo rol no cambian: `espacio` sigue saliendo de `espacios.includes(elegido) ? elegido : espacios[0]`, así que una cuenta solo CLIENTE que abre `#/operador` cae a CLIENTE y sigue viendo «Acceso no permitido», como corresponde.

## Por qué así

- **Del hash, no de la sesión.** El estado inicial se calcula en el primer render, cuando la sesión todavía se está consultando. El hash ya está disponible y no cambia el flujo de carga.
- **Una función pura en `permisos-reales.ts`.** `app-real.tsx` no se monta en las pruebas unitarias; la regla se prueba junto a `permiteRutaReal`.
- **Solo la carga inicial.** Escribir `#/operador` a mano con la página ya abierta en el espacio CLIENTE sigue mostrando «Acceso no permitido» hasta usar el selector. El issue pide el caso de la carga, y cambiar de espacio por navegación pasa por el guardia de cambios sin guardar (RNF-15.119.4), que este arreglo no toca.

## Pruebas

- `pruebas/panel/unitarias/permisos-reales.test.ts`: `espacioDeRuta` para `operador` y el resto de las pantallas; con una cuenta de los dos roles, cada pantalla permitida queda permitida en el espacio que sale de su ruta. Se vio en rojo antes del código.
- `pruebas/front-keycloak/sesion.test.ts`: la prueba de `cliente-operador1` recarga en `#/operador` y espera «Operador: bloqueos», el selector de espacio en `OPERADOR` y ningún «Acceso no permitido». Sin el arreglo de `app-real.tsx` falla (timeout esperando el encabezado); con él pasa.

## Cómo se verifica

```bash
npx vitest run --project unitarias pruebas/panel/unitarias/permisos-reales.test.ts
npm run front:keycloak     # levanta su propio proyecto de compose (m2-front-keycloak) y lo borra al terminar
npm test && npm run lint && npm run build && npm run panel:navegador
```
