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

### T2 — Tipografía Inter servida por el panel · commit `119/T2`
- Qué cambió:
  - `panel/cliente/src/tipografia/` (nuevo): `inter-latin-wght-normal.woff2`, `OFL.txt` (el `LICENSE` del paquete) y `LEEME.md`, que anota paquete, versión, tamaño, sha256 y cómo cambiarla.
  - `panel/cliente/src/estilos/tipografia.css` (nuevo): `@font-face` de `'Inter M2'` con el archivo del panel, pesos 100 a 900, `font-display: swap` y el `unicode-range` del subconjunto latino.
  - `estilos/variables.css`: `--sans` empieza por `'Inter M2'` y sigue con la pila del sistema de antes.
  - `main.tsx` importa `tipografia.css` antes que las variables.
  - `panel/DESIGN.md`: la tipografía nueva en el YAML y en «Typography».
- Por qué así:
  - El plan (Decisiones) fija Inter 5.3.0, solo latino y variable, sacada con `npm pack` sin instalar el paquete. Así no hay dependencia nueva (RNF-02.119.1) y nada sale de terceros (RNF-15.119.3). El archivo bajado tiene los 48 256 bytes y el sha256 que anota el plan.
  - El nombre `'Inter M2'` y no `'Inter'`: si la persona tiene una Inter instalada, el navegador podría usar esa, que puede ser otra versión.
  - Con `swap`, el texto se ve con la fuente del sistema mientras carga, y si nunca llega se queda con esa (RNF-15.119.6).
  - El `unicode-range` es el que publica el paquete para este subconjunto: un carácter que no está en el archivo sale de la pila del sistema.
- Cómo se conecta: Vite resuelve el `url(...)` de `tipografia.css`, copia el `.woff2` a `/assets/` con su hash y lo referencia desde la hoja de estilos. `panel/servidor/estaticos.ts` ya servía `.woff2` como `font/woff2`, así que el servidor no cambia. La política `default-src 'self'` admite la fuente porque sale del mismo origen.
- Tests:
  - `pruebas/panel/unitarias/tipografia.test.ts` (nuevo): el sha256 del archivo es el de `LEEME.md`; `LEEME.md` nombra el paquete y la versión; `OFL.txt` existe y es la OFL 1.1; `tipografia.css` declara `'Inter M2'` con el archivo del panel, los pesos y `swap`, y no tiene otra dirección; `--sans` empieza por `'Inter M2'` y termina en `sans-serif`.
  - `pruebas/panel/http/estaticos.test.ts`: la hoja que compila Vite carga un solo `.woff2` de `/assets/`, que el panel sirve con `font/woff2`, `nosniff` y los mismos bytes del repositorio.
  - `npm test` (6094), lint, build, `npm run panel:navegador` (120) y `npm run front:keycloak` (5) en verde; `npm run panel:build` emite `assets/inter-latin-wght-normal-<hash>.woff2`.
- Para mirar con atención:
  - El `.woff2` es binario. Con `* text=auto` de `.gitattributes`, git lo detecta como binario y lo guarda sin cambios: se comprobó con el sha256 del índice. `package.json` no cambia.
  - La carga de la fuente en el navegador y el caso con el `.woff2` bloqueado se prueban en T10 (`document.fonts.check`).

### T3 — Barra lateral, menú del teléfono y selector de tema · commit `119/T3`
- Qué cambió:
  - `panel/cliente/src/componentes/menu-lateral.tsx`: cada sección lleva su ícono, y al pie están el selector de tema y la firma. El menú del teléfono se cierra al pasar a 960 px o más (`matchMedia`). Escape lo cierra y devuelve el foco a «Menú». Elegir una sección lo cierra: si es otra pantalla, el foco va al título, como siempre (RNF-15.3); si es la misma, vuelve a «Menú».
  - `componentes/iconos-menu.tsx` (nuevo): un trazo SVG por pantalla, decorativo (`aria-hidden`).
  - `componentes/selector-tema.tsx` + `.module.css` (nuevos): grupo «Tema» con «Claro» y «Oscuro», con `aria-pressed`, sobre `usarTema` de T1.
  - `menu-lateral.module.css`: el espacio para el ícono, el pie con selector y firma, y los estilos del ícono.
  - `logica/menu.ts`: las etiquetas de la maqueta. «Direcciones», «Mis viajes» y «Calificaciones»; «Mi perfil», «Preferencias» y «Estado de cuenta» ya coincidían.
- Por qué así:
  - El selector va dentro del `nav`. En escritorio queda al pie de la barra y en el teléfono, dentro del menú desplegado. Es un solo componente en los dos casos, como pide RNF-15.119.1.
  - `aria-pressed` marca el tema que se ve, también mientras sigue al sistema: así la persona sabe en cuál está.
  - Los íconos son trazos propios por la política de seguridad y para no sumar una librería (plan, Decisiones).
  - El foco al elegir una sección: RNF-15.119.1 dice que vuelve a «Menú», pero el marco ya lo pone en el título de la pantalla nueva (RNF-15.3, spec 071), que es lo que espera un lector de pantalla. Se respetan los dos: si la pantalla cambia, manda el título; si no cambia, «Menú».
  - Los títulos de las pantallas no cambian (plan, Decisiones): el menú dice «Mis viajes» y la pantalla, «Historial de viajes».
- Cómo se conecta: `Marco` sigue montando `MenuLateral` igual. `SelectorTema` comparte el estado de `hooks/usar-tema.ts` con `main.tsx`, y elegir un tema cambia `data-tema` en `<html>`.
- Tests:
  - `pruebas/panel/unitarias/menu.test.ts`: las etiquetas de la cuenta del cliente son las de la maqueta.
  - `pruebas/panel/navegador/menu-tema.test.ts` (nuevo):
    - A 360 px: `aria-expanded`, las seis secciones y el selector visibles al abrir, y Escape que cierra y devuelve el foco a «Menú». Elegir otra sección, con el mouse o con el teclado, cierra y deja el foco en el título; elegir la misma lo devuelve a «Menú». Pasar a 1280 lo cierra.
    - El tema: sin elección sigue al sistema y no guarda nada. La elección se aplica al momento, queda en `panel.tema` y se mantiene al recargar con el sistema en claro. En el teléfono, el selector está dentro del menú.
  - `pruebas/panel/navegador/base.test.ts`: tabula hasta «Direcciones» y espera el título nuevo antes de mirar el foco (ver abajo).
- Para mirar con atención:
  - La prueba de `base.test.ts` que va del perfil a direcciones pasaba sin mirar el título. Un cambio de hash no reinicia `networkidle`, así que `esperarPantalla` daba por cargada la pantalla anterior, y el foco seguía en el enlace del menú, que tenía el mismo texto que el título. Con la etiqueta nueva se notó; ahora espera el título «Direcciones frecuentes».
  - Las pruebas nuevas usan un cliente sin perfil. El 404 de Mi perfil aparece en la consola y se filtra; cualquier otro error las hace fallar.
