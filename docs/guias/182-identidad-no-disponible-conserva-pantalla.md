# 182 · «Identidad no disponible» conserva la pantalla pedida

Issue #182 · rama `fix/182-identidad-no-disponible-conserva-pantalla` · RNF-15 (recuperación clara)

## Qué pasaba

En el modo real del panel (`panel/cliente/src/app-real.tsx`), al abrir una dirección como `#/preferencias` con la identidad caída, `/auth/sesion` responde `503`:

- La fuente de sesión pasa a `no-disponible` sin sesión, y `usarRuta` recibía la sesión como `undefined`.
- `resolver` (`panel/cliente/src/rutas.ts`) toma `undefined` como «no hay sesión» y redirige a `#/ingresar`. La dirección pedida se perdía.
- La pantalla mostraba «Identidad no disponible» con «Reintentar». Al reintentar y volver la sesión, el efecto que saca de `#/ingresar` llevaba a Inicio.

La recarga normal ya conservaba la pantalla: mientras se consulta la sesión, `resolver` recibe `'consultando'` y no redirige (hallazgo de T2 de la spec 120). Este era el mismo problema en el estado `no-disponible`.

## Qué cambió

- `panel/cliente/src/rutas.ts`: `sesionParaRutas(estado, sesion)`, una función pura que decide qué recibe `resolver` en el modo real.
  - `cargando` → `'consultando'`, como antes.
  - `no-disponible` **sin sesión** → `'consultando'`. Es lo nuevo: con la identidad caída todavía no se sabe si hay sesión, así que no se redirige.
  - En los demás casos, la sesión que hay. Con sesión, una caída posterior de la identidad no cambia la ruta: la pantalla sigue y `AvisoReingreso` avisa.
- `panel/cliente/src/app-real.tsx`: `usarRuta(sesionParaRutas(estado.estado, sesion))` en lugar de la condición en línea.

No cambia lo que se ve: sin sesión y con la identidad caída, la pantalla sigue siendo «Identidad no disponible» con «Reintentar». Lo que cambia es el hash, que ahora queda como estaba. Cuando «Reintentar» trae la sesión, `resolver` muestra la pantalla pedida, y el efecto que saca de `#/ingresar` no corre porque la ruta ya no es esa.

## Por qué así

- **Reusar `'consultando'` en vez de un valor nuevo.** Para `resolver` los dos casos son el mismo: no sabe si hay sesión y no debe redirigir. Un valor nuevo obligaría a repetir esa rama.
- **Una función pura en `rutas.ts` y no la condición en `app-real.tsx`.** `app-real.tsx` no tiene pruebas unitarias (no se monta fuera del navegador). En `rutas.ts` la regla se prueba con el resto del enrutador.
- **Solo sin sesión.** Con sesión, `no-disponible` ya no redirigía. `sesionParaRutas` lo deja así a propósito, y la prueba lo fija.

## Pruebas

- `pruebas/panel/unitarias/rutas.test.ts`, bloque «modo real con la identidad no disponible (#182)»:
  - Sin sesión y con la identidad no disponible, `resolver` no redirige y conserva la pantalla y su id.
  - `sesionParaRutas` en cada estado, con sesión y sin ella.
  - En la raíz no redirige con la identidad caída, y al volver la sesión lleva a Inicio.
- `pruebas/front-keycloak/sesion.test.ts`, prueba nueva contra Keycloak real:
  1. `cliente1` ingresa.
  2. Una pestaña nueva abre `#/preferencias` con `/auth/sesion` interceptado en `503`.
  3. Ve «Identidad no disponible» y el hash sigue en `#/preferencias`.
  4. Se quita la intercepción y pulsa «Reintentar».
  5. Ve «Preferencias», con el hash sin cambios.

  Antes del arreglo fallaba con `#/ingresar`.

## Cómo se verifica

```bash
npx vitest run --project unitarias pruebas/panel/unitarias/rutas.test.ts
npm run front:keycloak     # levanta su propio proyecto de compose (m2-front-keycloak)
npm test && npm run lint && npm run build && npm run panel:navegador
```

Resultado en esta rama:
- `rutas.test.ts`: 74 de 74.
- `front:keycloak`: 8 de 8.
- `npm test`: 6462 de 6462.
- `panel:navegador`: 327 de 327.
- Lint y build, en verde.
