# Guía — Spec 119 Interfaz rediseñada del cliente

## Visión general
Se escribe al validar (T10).

## Tareas

### T1 — Paleta bordó y marfil y tema por atributo · commit `119/T1`
- Qué cambió:
  - `panel/cliente/src/estilos/variables.css`: la paleta del plan reemplaza a «Verde ciudad». El claro va en `:root` y el oscuro en `:root[data-tema='oscuro']`, sin consulta `prefers-color-scheme`. Hay dos tokens nuevos, `--lateral-activo` y `--lateral-activo-texto`, para la sección actual del menú. Las sombras de acento y el anillo de foco pasan al bordó.
  - `panel/cliente/src/logica/tema.ts` (nuevo, puro): `temaEfectivo`, `leerTema` y `guardarTema`, con la clave `panel.tema`.
  - `panel/cliente/src/hooks/usar-tema.ts` (nuevo): un estado único para toda la página. `iniciarTema` pone `data-tema` en `<html>` y, mientras no haya elección, sigue al sistema. `elegirTema` guarda la elección y la aplica. `usarTema` es para el selector de T3.
  - `panel/cliente/src/main.tsx`: llama a `iniciarTema()` antes de pedir la configuración y del primer render.
  - `panel/cliente/src/componentes/menu-lateral.module.css`: ajuste mínimo para que la barra se lea sobre el bordó. «M2» y el botón «Menú» van en el color del texto del menú, y la sección actual usa el par `lateral-activo`. El rediseño de la barra es de T3.
  - `panel/DESIGN.md`: los colores nuevos en el encabezado YAML, en «Colors» y en la sección actual del menú. Una nota avisa que el resto del «Overview» se reescribe en T10.
- Por qué así:
  - Los valores son los de la tabla del plan (Decisiones, Paleta). Los tokens que el plan no fija (campo, regla, hover y regla de la barra, franja, estados y fondos tenues) se derivaron con el mismo criterio y se comprobaron con la fórmula de `contraste.test.ts`. El texto queda en 5,36:1 o más en claro y en 7,7:1 o más en oscuro.
  - Tema por atributo y no por consulta de medios: hay un solo bloque oscuro, que fijan tanto el sistema como la elección (plan, Decisiones). RNF-15.119.2.
  - El estado del tema vive en el módulo y no en un `useState`: lo comparten `main.tsx`, el selector de la barra lateral y el del menú del teléfono (T3), y tiene que existir antes de que React monte nada.
  - Si no se puede guardar, la elección se aplica igual en esa visita y en la siguiente el tema vuelve a seguir al sistema (spec, Casos límite). Acceder a `window.localStorage` puede tirar error por sí solo, por eso `almacenLocal` también lo protege.
- Cómo se conecta: el CSS solo mira `data-tema`. Las pruebas de navegador emulan el esquema del sistema (`colorScheme` de Playwright), así que siguen probando claro y oscuro a través de `iniciarTema`, sin cambios.
- Tests:
  - `pruebas/panel/unitarias/tema.test.ts` (nuevo): `temaEfectivo` con elección guardada, sin elección y con cinco valores inválidos; `leerTema` y `guardarTema` con un almacén en memoria, con uno que tira error y sin almacén; solo se escribe `panel.tema`.
  - `pruebas/panel/unitarias/contraste.test.ts`: lee el bloque `:root[data-tema='oscuro']`, suma el par `lateral-activo-texto` sobre `lateral-activo` y comprueba que el CSS ya no tiene `prefers-color-scheme`.
  - `npm test` (6087), lint, build, `npm run panel:navegador` (120, con axe y su regla de contraste en claro y oscuro) y `npm run front:keycloak` (5) en verde.
- Para mirar con atención:
  - `main.tsx` es un módulo y corre al terminar de leerse el HTML. Si el navegador pinta antes, alguien con el sistema en oscuro puede ver un instante en claro. Un script en línea en `index.html` lo evitaría, pero la política de seguridad del panel no permite scripts en línea.
  - Hasta T3, la barra lateral es bordó con la composición de antes.
