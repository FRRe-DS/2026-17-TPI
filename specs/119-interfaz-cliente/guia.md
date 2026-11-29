# Guía — Spec 119 Interfaz rediseñada del cliente

## Visión general
- **Qué se construyó.** La parte del cliente del panel cambia de «Verde ciudad» a la identidad bordó y marfil de la maqueta de #119. Suma un Inicio, que pasa a ser la entrada del cliente, y un marco con barra lateral, menú para el teléfono y selector de tema claro u oscuro. Antes de perder lo escrito en un formulario, la app pregunta. Las operaciones, las validaciones y M2 no cambian: todo el trabajo está en `panel/` y en sus pruebas.
- **Recorrido: el cliente abre el panel con sesión.**
  1. `main.tsx` llama a `iniciarTema` (`hooks/usar-tema.ts`). Esa función lee `panel.tema` con `leerTema` (`logica/tema.ts`) y pone `data-tema` en `<html>` antes del primer render.
  2. `App` (`app.tsx`, modo de desarrollo) o `AppReal` (`app-real.tsx`, Keycloak) resuelven el hash con `usarRuta`, que llama a `resolver` (`rutas.ts`). La raíz lleva a `inicioDe('CLIENTE')`, que es `inicio`.
  3. `Marco` (`componentes/marco.tsx`) dibuja tres partes:
     - `MenuLateral`, con las secciones, sus íconos y `SelectorTema`.
     - `Encabezado`, con las iniciales y el nombre que publica `perfilActual`.
     - `GuardiaDeNavegacion`.
  4. `Inicio` (`pantallas/inicio.tsx`) pide el perfil a través de `cargasDeInicio(api, sub)` (`logica/inicio.ts`). `api.obtenerCliente` hace `GET /api/v1/clientes/{id}`, y el servidor del panel lo reenvía a M2 (`panel/servidor/proxy.ts`). Con un `404` dibuja `SinPerfil` y no pide nada más.
  5. Con perfil, `CargasDeInicio` pide a la vez `obtenerEstadoCuenta` y `listarHistorialViajes` con `size=5`, cada uno con su `usarCarga`. `SeccionesDeInicio` dibuja la franja de estado, «Últimos viajes» (con la `FilaDeViaje` de Mis viajes) y «Tu cuenta». Si M6 no contesta, solo la sección de viajes muestra el `503` con su `Retry-After`.
  6. Supongamos que la persona escribe en un formulario y toca el menú, «atrás» o «Cerrar sesión». `GuardiaDeNavegacion` frena la salida y abre «Hay cambios sin guardar», con el estado de `logica/guardia.ts`. Si confirma, la guardia no borra las marcas: deja un pase de un solo uso para el cambio de dirección que provoca la acción. Así, un formulario que sigue montado vuelve a preguntar en la salida siguiente.
- **Mapa** (archivos de `panel/cliente/src/` salvo que se diga otra cosa):

  | Archivo | Responsabilidad | Requisito |
  |---|---|---|
  | `estilos/variables.css`, `logica/tema.ts`, `hooks/usar-tema.ts`, `componentes/selector-tema.tsx` | Paleta, tema por `data-tema` y elección guardada | RNF-15.83.1, RNF-15.119.2 |
  | `tipografia/`, `estilos/tipografia.css` | Inter servida por el panel, con su OFL | RNF-15.119.3, RNF-15.119.6 |
  | `componentes/menu-lateral.tsx`, `componentes/iconos-menu.tsx`, `logica/menu.ts` | Barra lateral y menú del teléfono | RNF-15.119.1 |
  | `componentes/encabezado.tsx`, `logica/iniciales.ts`, `logica/perfil-actual.ts` | Iniciales, nombre y selector de espacio | RNF-15.119.7 |
  | `logica/inicio.ts`, `pantallas/inicio.tsx`, `componentes/marca-de-icono.tsx` | Inicio | RF-2.1.83.4, RF-2.1.119.3, RF-2.4.83.2 |
  | `rutas.ts`, `logica/permisos-reales.ts` | Inicio como entrada, en los dos modos | RF-2.1.119.2 |
  | `logica/guardia.ts`, `hooks/usar-guardia.ts`, `componentes/guardia-de-navegacion.tsx` | Aviso de cambios sin guardar | RF-2.1.83.5, RNF-15.119.4 |
  | Las pantallas de la cuenta en `pantallas/`, y `componentes/titulo.tsx` | El diseño nuevo sin cambiar operaciones ni validaciones | RF-2.1.119.1, de RF-2.2.83.1 a RF-2.6.83.1 |
  | `pruebas/panel/navegador/rediseno.test.ts` | Cuatro anchos, dos temas, axe, la fuente y lo que se guarda | RNF-07.119.1, RNF-15.119.8, RNF-19.119.1 |
  | `pruebas/front-keycloak/navegador.ts` (`medirEnAnchosYTemas`) | Lo mismo para el primer perfil y el encabezado de doble rol, que solo existen en el modo real | RNF-07.119.1, RF-2.1.119.1 |
  | `panel/DESIGN.md`, `panel/PRODUCT.md` | La identidad, documentada | RNF-20.119.1 |

- **Decisiones clave** (spec y plan, Decisiones):
  - La maqueta es una referencia adaptada. Lo que M2 no entrega no se muestra: ni fechas ni puntajes en los viajes. Se descartó copiarla exacta, que pedía cambiar el contrato.
  - El tema va por el atributo `data-tema` y no por `prefers-color-scheme`. Así hay un solo bloque oscuro, que vale tanto para el sistema como para la elección.
  - La fuente se copió al panel con `npm pack`, sin paquete npm (RNF-02.119.1). Se descartó seguir con `system-ui`.
  - En el teléfono hay un menú desplegable y no una barra inferior.
  - Un formulario cuenta como «sucio» cuando lo escrito difiere de lo cargado, no cuando habría algo para mandar a M2 (T7).
  - Sin perfil, Inicio explica cómo crearlo y muestra el `404`, por decisión de Lautaro (T5).
- **Conceptos.**
  - `useSyncExternalStore`: el tema, el nombre del encabezado y la guardia viven fuera de React y avisan a quien los mira.
  - Fase de captura: la guardia oye el clic y el `hashchange` antes que el resto, y `stopImmediatePropagation` evita que `usarRuta` cambie de pantalla.
  - Pase de un solo uso: lo deja la acción confirmada y lo consume el primer `hashchange`, que solo pasa sin preguntar si va a ese destino.
  - `font-display: swap` y `unicode-range` en `@font-face`.
  - axe-core y el impacto de cada violación (`serious`, `critical`).
- **Cómo probarlo.**
  1. Levantar todo con `docker compose --profile panel up -d --build --wait`.
  2. Abrir `http://localhost:8083` y tocar «Entrar como cliente nuevo»: se entra a Inicio.
  3. Para ver que el servidor sirve la ruta: `curl -sI http://localhost:8083/inicio` responde `200` con `text/html`.
  4. Pruebas: `npm test`, `npm run panel:navegador` y `npm run front:keycloak`.
- **Preguntas de comprobación.**
  1. ¿Por qué Inicio no pide el estado de cuenta ni los viajes cuando el perfil da `404`, y dónde se ve en el código?
  2. ¿Qué pasa si `localStorage` tira error al guardar el tema?
  3. ¿Por qué la guardia escucha `hashchange` en fase de captura, y por qué confirmar deja un pase en vez de borrar las marcas?
  4. ¿Por qué Inicio y Mis viajes muestran «Calificado» sin puntaje?
  5. ¿Qué prueba demuestra que, si falta la fuente propia, el diseño no se rompe?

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

### T4 — Encabezado con iniciales, nombre y selector de espacio · commit `119/T4`
- Qué cambió:
  - `panel/cliente/src/logica/iniciales.ts` (nuevo): la primera letra del nombre y la del apellido, en mayúsculas. Normaliza a NFC y recorre por punto de código, así una tilde escrita aparte queda en su letra.
  - `logica/perfil-actual.ts` (nuevo): un almacén chico con el nombre y el apellido del perfil cargado (`suscribir`, `actual`, `publicar`, `limpiar`). `perfilActual` es el de la página.
  - `pantallas/perfil.tsx`: `EditarPerfil` publica el perfil al cargarlo y cada vez que cambia, es decir, también después de guardar.
  - `componentes/encabezado.tsx` + `.module.css`: con perfil, el círculo con las iniciales y el nombre (cortado con puntos suspensivos si es largo); sin perfil, el identificador de la sesión. En el modo de desarrollo, además, el rol y el identificador. La prop `espacio` dibuja el selector «Espacio» de la spec 083. `.sesion` pasa a `flex-wrap` para que en el teléfono baje de renglón en vez de desbordar.
  - `componentes/marco.tsx`: le pasa al encabezado `modoReal` y `espacio`.
  - `app-real.tsx`: el selector de espacio sale del contenido y va al encabezado. `cambiarEspacio` limpia el nombre antes de cambiar, y cerrar sesión también.
  - `app.tsx` (modo de desarrollo): entrar y cerrar sesión limpian el nombre.
- Por qué así:
  - El encabezado no le pide el perfil a M2: lo publica la pantalla que ya lo cargó (plan, Nombre en el encabezado). Así no hay un pedido más por pantalla, y el encabezado muestra lo mismo que la pantalla. Desde T5, Inicio también lo publica.
  - `useSyncExternalStore`, como el tema y el último pedido: el almacén vive fuera de React y avisa solo si el nombre cambia.
  - En el modo real, el identificador se ve solo si todavía no hay nombre: con nombre, un UUID al lado no le dice nada al cliente. En el modo de desarrollo se ven siempre el rol y el identificador, porque ahí se cambia de identidad para probar.
  - Limpiar al cambiar de identidad o de espacio evita que la siguiente vea el nombre de la anterior. En el modo real, cerrar sesión recarga la página igual, pero se limpia antes por si el formulario tarda.
- Cómo se conecta: `perfilActual` es el mismo módulo para `perfil.tsx`, `encabezado.tsx`, `app.tsx` y `app-real.tsx`. El selector de espacio sigue usando `espaciosDe` y `elegir` de la spec 083; solo cambia dónde se dibuja.
- Tests:
  - `pruebas/panel/unitarias/iniciales.test.ts` (nuevo): mayúsculas, tildes y ñ, tilde escrita aparte, apellido vacío, espacios a los costados, nada si no hay nombre ni apellido, y un nombre compuesto que da una sola letra.
  - `pruebas/panel/unitarias/perfil-actual.test.ts` (nuevo): empieza vacío; publicar guarda solo el nombre y el apellido; limpiar; avisa al publicar y al limpiar, y deja de avisar al desuscribirse; publicar lo mismo o limpiar lo vacío no avisa.
  - `pruebas/panel/navegador/encabezado.test.ts` (nuevo), en Chrome contra M2 real: al abrir Mi perfil, «Ana Gómez», «AG», el rol y el identificador; en Estado de cuenta, sin abrir antes Mi perfil, el identificador y no el nombre; al guardar «Beatriz», «Beatriz Gómez» y «BG», que siguen al pasar a Estado de cuenta; al cerrar sesión y entrar como operador, ni el nombre ni las iniciales.
  - Las pruebas de la 083 con el selector de espacio (`pruebas/front-keycloak/sesion.test.ts`, que lo busca por su etiqueta «Espacio») siguen en verde.
  - `npm test` (6107), lint, build, `npm run panel:navegador` (132) y `npm run front:keycloak` (5) en verde.
- Para mirar con atención:
  - La tarea pedía una prueba de integración. Va en el proyecto `navegador` porque las pruebas de integración del panel prueban la lógica contra M2 sin dibujar la pantalla, y lo que se comprueba acá es lo que se ve en el encabezado.
  - El campo «Nombre» se busca por su nombre accesible, como en `estados.test.ts`: la etiqueta visible lleva además el número del casillero.

### T5 — Pantalla Inicio · commit `119/T5`
- Qué cambió:
  - `panel/cliente/src/logica/inicio.ts` (nuevo, sin React):
    - `viajesDeInicio`: hasta 5 viajes, en el orden de M2.
    - `franjaDeEstado`: «Cuenta activa» o «Cuenta bloqueada», y «Sin bloqueos vigentes», «1 bloqueo vigente» o «N bloqueos vigentes».
    - `saludo`: «Hola, Ana», con el nombre entero.
    - `cargasDeInicio(api, sub)`: lo que pide cada sección. El perfil convierte un `404` en el resultado `sin-perfil` con el error de M2. Los viajes piden la primera página con `size=5`, y una página con `totalElementos` en 0 cuenta como vacía.
  - `pantallas/inicio.tsx` + `inicio.module.css` (nuevos):
    - `Inicio` carga el perfil.
    - `CargasDeInicio` existe solo si hay perfil y carga el estado de cuenta y los viajes a la vez, cada uno con su `usarCarga`.
    - `SeccionesDeInicio` dibuja la franja con «Ver estado de cuenta», «Últimos viajes» con `FilaDeViaje` de Mis viajes, «Tu cuenta» con tres accesos y el aviso «Viajes de prueba · …».
    - `SinPerfil` muestra el aviso y el `404`.
    - Inicio publica el nombre en el encabezado, como Mi perfil.
  - `componentes/marca-de-icono.tsx` + CSS (nuevo): el círculo con el trazo de la sección, que usan los accesos de «Tu cuenta».
  - `componentes/iconos-menu.tsx`: el trazo de Inicio (una casa).
  - `rutas.ts`: la pantalla `inicio`, titulada «Inicio» y sin id. Son catorce pantallas.
  - `panel/servidor/estaticos.ts`: `/inicio` devuelve el `index.html`, como las demás.
  - `app.tsx`: `#/inicio` dibuja Inicio con la etiqueta de la fuente de viajes. `app-real.tsx` también la dibuja, con «M6 simulado» si corresponde, pero recién T6 la permite (ver abajo).
- Por qué así:
  - **El `h1`:** es siempre el mismo elemento. Dice «Inicio» mientras carga y, con el perfil, «Hola, Ana». Así no pierde el foco que le pone el marco al cambiar de ruta (RNF-15.3), y el título está desde el primer momento.
  - **Nombre largo:** el saludo es un `span` con `text-overflow: ellipsis`. El texto entero queda en el DOM, así el lector de pantalla lo lee completo (spec, Casos límite).
  - **Las cargas en `logica/`:** la pantalla y la prueba de integración piden exactamente lo mismo.
  - **Sin perfil:**
    - El estado de cuenta y los viajes están en un componente hijo que solo se monta con perfil. Por eso, sin perfil, esos pedidos no salen (RF-2.1.119.3).
    - La spec decía «la invitación a crear el perfil, como Mi perfil», pero Mi perfil no invita: muestra el `404` de M2 con «Reintentar». Lautaro decidió el 2026-11-28 que Inicio muestre una frase («Esta identidad todavía no tiene perfil en M2. Para crear uno, cerrá sesión y entrá como cliente nuevo.») y debajo el mismo `404`. No se agrega un alta en el modo de desarrollo.
  - **Cada sección con su `EstadoPantalla`** (RF-2.1.83.4, RF-2.4.83.2):
    - El `503` de M6 en los viajes usa `DependenciaNoDisponible`, como Mis viajes: aviso, cuenta del `Retry-After` y «Reintentar» siempre a mano.
    - Un error del estado de cuenta queda dentro de la franja. «Ver estado de cuenta» se ve igual, porque esa pantalla lo vuelve a pedir.
  - **«Tu cuenta»:**
    - Las etiquetas son las de la maqueta («Perfil», no «Mi perfil»).
    - Todo el renglón es el enlace, y su nombre accesible incluye la ayuda («Direcciones Ver mis direcciones»). Así no choca con los enlaces del menú cuando una prueba los busca por su nombre exacto.
  - **`MarcaDeIcono`:** la guía de T9 pedía pasar el círculo a un componente si Inicio lo necesitaba. Direcciones, Mis viajes y Calificaciones siguen con su copia, porque cambiarlas era tocar T8 y T9 sin necesidad.
- Diferencias con la maqueta (RNF-20.119.1):
  - Sin migas de pan («Mi cuenta / Inicio») ni menú desplegable junto al nombre (RNF-15.119.7).
  - Los viajes no tienen fecha y hora ni la línea de tiempo con puntos, porque M6 no informa el inicio ni el fin y M2 no los devuelve (spec, Decisiones).
  - Cada viaje es la fila de Mis viajes: el estado como etiqueta («Completado», «En curso»), «Sin calificar» o «Sin dato», y el identificador completo, no recortado.
  - «Calificado · 5/5» pasa a «Calificado», sin puntaje y con un enlace a Calificaciones (spec, Decisiones).
  - La franja de una cuenta bloqueada dice cuántos bloqueos vigentes tiene.
  - El aviso del pie dice la fuente de los viajes tal como la nombra el encabezado: en el modo de desarrollo, «Viajes de prueba · simulado, pendiente de M6»; en el real, «Viajes de prueba · M6 simulado». No lleva «Propuesta visual · datos de ejemplo».
  - Las dos columnas van desde 1200 px. Debajo, «Tu cuenta» baja después de los viajes.
  - Inicio todavía no está en el menú ni es la entrada del cliente: eso es T6. La entrada «Evaluación» de la barra es de #155.
- Cómo se conecta:
  - `FilaDeViaje` es la de `pantallas/historial.tsx`, así que Inicio hereda «Calificar» con `sePuedeCalificar` y «Calificado» con su enlace.
  - `DependenciaNoDisponible`, `EstadoPantalla` y `ErrorDeM2` son los de siempre.
  - El nombre del encabezado lo publica `perfilActual` (T4).
- Tests:
  - `pruebas/panel/unitarias/inicio.test.ts` (nuevo):
    - Hasta 5 viajes con 0, 3, 5 y 7.
    - La franja activa, bloqueada con 1 y con 3, y que la decide el estado de M2.
    - El saludo con espacios, con un nombre de 100 caracteres y sin nombre.
    - Qué pide cada carga, con la señal; el `404` como `sin-perfil`, y que otro error siga siendo error; `size=5` y la página vacía.
  - `pruebas/panel/integracion/pantalla-inicio.test.ts` (nuevo), contra M2 real, con `cargasDeInicio` y `crearCarga`:
    - Franja activa y su enlace, los dos viajes del ejemplo pedidos con `size=5`, «Tu cuenta» y la etiqueta.
    - Sin fechas ni puntajes, y «Calificado» después de calificar.
    - «Todavía no tenés viajes.».
    - Bloqueada con 1 y con 2 bloqueos.
    - M6 caído: solo los viajes avisan, con «Podés reintentar en 7 s.», y «Reintentar» los trae al volver M6.
    - Un estado de cuenta que M2 rechaza (un `403` real, pedido con otra sesión): solo la franja muestra el error.
    - Sin perfil: un solo pedido, el aviso y el `404`, sin las otras secciones.
  - `pruebas/panel/navegador/inicio.test.ts` (nuevo), en Chrome:
    - Saludo en el título, las secciones, el nombre en el encabezado y que salen solo los tres pedidos.
    - Mientras carga el título dice «Inicio», después «Hola, Ana», y el foco sigue en él.
    - A 360 y 1280 px, sin desborde con un nombre de 100 caracteres, recortado.
    - Sin perfil, solo `GET /api/v1/clientes/{id}`.
    - Con M6 caído, la cuenta llega a «Ya podés reintentar.» y «Reintentar» trae los viajes.
    - Con el estado de cuenta cortado, solo la franja falla, y su «Reintentar» lo trae.
  - Pruebas existentes que se ajustaron:
    - `rutas.test.ts`: catorce pantallas y `#/inicio`.
    - `menu.test.ts`: Inicio queda fuera de los menús hasta T6.
    - `composicion.test.ts`: suma Inicio y `marca-de-icono.module.css`.
  - `npm test` (6160), lint, build, `npm run panel:navegador` (147) y `npm run front:keycloak` (5) en verde.
- Para mirar con atención:
  - **Prueba de integración:** no dibuja `Inicio` entero, porque `renderToStaticMarkup` no ejecuta efectos y `usarCarga` usa `useSyncExternalStore` sin lectura de servidor. Por eso dibuja `SeccionesDeInicio` y `SinPerfil` con lo que trajeron las cargas. El título, el foco y los pedidos que salen de verdad los prueba la de navegador.
  - **Ajustes temporales para T6:**
    - `menu.test.ts` espera `['inicio', 'calificar']` fuera de los menús; T6 lo vuelve a `['calificar']` al sumar Inicio al menú.
    - En el modo real, `#/inicio` dice «Acceso no permitido» hasta que T6 lo agregue a `permisos-reales.ts`.
  - **Comentario viejo:** `pruebas/panel/navegador/menu-tema.test.ts` dice que Mi perfil «invita a crearlo» con un 404. En realidad muestra el error de M2; no se tocó porque la prueba no depende de eso.

### T6 — Inicio como entrada del cliente y en el menú · commit `119/T6`
- Qué cambió:
  - `rutas.ts`: `INICIO.CLIENTE` pasa de `perfil` a `inicio`. La raíz y el ingreso llevan al cliente a Inicio en los dos modos: el de desarrollo lo usa al entrar (`app.tsx`) y el real, al volver de Keycloak y al cambiar de espacio (`app-real.tsx`). El CONDUCTOR sigue yendo al perfil, donde ve el 403 de M2.
  - `logica/menu.ts`: «Mi cuenta» empieza por Inicio, con su título como etiqueta. «Calificar» vuelve a ser la única pantalla fuera de los menús.
  - `logica/permisos-reales.ts`: `inicio` entra en las pantallas de la cuenta, con `clientes:read`, como Mi perfil. En el espacio del operador no se admite.
  - `app-real.tsx`: sale el comentario que anunciaba este cambio.
  - `panel/PRODUCT.md`: catorce pantallas (sumaba doce: faltaban Inicio y Demostración) y que el cliente entra a Inicio.
- Por qué así:
  - Inicio pide `clientes:read` aunque también muestra el estado de cuenta, que pide `clientes.estado:read`: lo que Inicio no puede traer lo informa su franja, que falla sola (T5). Lo que lo habilita es el perfil, que es lo primero que pide.
  - En el modo real no hizo falta tocar la puerta del primer perfil: dibuja la ruta actual cuando el perfil existe, y la ruta ya es `#/inicio`.
- Tests:
  - `pruebas/panel/unitarias/rutas.test.ts`: el cliente va a `inicio` y el CONDUCTOR, al perfil.
  - `pruebas/panel/unitarias/menu.test.ts`: Inicio primero en pantallas y etiquetas; solo `calificar` queda fuera de los menús.
  - `pruebas/panel/unitarias/permisos-reales.test.ts`: `inicio` con `clientes:read`, sin el scope no, y en el espacio del operador no.
  - `pruebas/panel/integracion/pantalla-ingresar.test.ts` (modo de desarrollo): después de «Entrar como cliente nuevo», la raíz lleva a `#/inicio`.
  - `pruebas/front-keycloak/navegador.ts` (modo real): `completar` termina en Inicio, con el saludo y `#/inicio`; lo usan las cinco pruebas de Keycloak. `sesion.test.ts` espera Inicio al volver al espacio del cliente y abre `#/perfil` antes de escribir en el formulario.
  - Navegador: `base.test.ts` (entrar con el teclado lleva a Inicio y el foco queda en el saludo), `estados.test.ts` («Reintentar» en Ingresar entra a Inicio) y `menu-tema.test.ts` (el menú del teléfono muestra Inicio).
  - `npm test` (6161), lint, build, `npm run panel:navegador` (147) y `npm run front:keycloak` (5) en verde.
- Para mirar con atención:
  - **Prueba inestable de T9, corregida acá:** `composicion-cuenta.test.ts` miraba con `isVisible`, que no espera, el título de la hoja de Calificaciones apenas aparecía el de la pantalla; si la lista tardaba, fallaba. Falló una vez en la corrida completa y pasó tres de tres sola. Ahora espera «4 de 5» en la lista antes de mirar el título.

### T7 — Aviso de cambios sin guardar · commit `119/T7`
- Qué cambió:
  - `logica/guardia.ts` (nuevo, puro):
    - `crearGuardia` lleva el registro de formularios con cambios (`marcar(id, sucio)`, `hayCambios()`) y la salida pendiente (`salir`, `confirmar`, `cancelar`, `pendiente`, `suscribir`). Sin cambios, `salir` hace la acción enseguida; con cambios, la deja pendiente. Confirmar desmarca todos los formularios y después la hace. `guardia` es la de la página, como `perfilActual`.
    - `destinoDelClic` decide si un clic cambia de pantalla dentro del panel. `hayDiferencias` compara lo cargado con lo escrito, campo por campo y listas en orden.
  - `hooks/usar-guardia.ts` (nuevo): `usarGuardia(sucio)` marca el formulario con su `useId` y lo desmarca al dejar de estar sucio o al desmontarse.
  - `componentes/guardia-de-navegacion.tsx` (nuevo):
    - En fase de captura, frena el clic en un enlace `#/…` antes de que cambie el hash.
    - Ante el `hashchange` de «atrás» o «adelante», vuelve a la dirección anterior con `pushState` y corta el evento con `stopImmediatePropagation` antes de que lo vea `usarRuta`. El formulario no llega a desmontarse.
    - En los dos casos abre el `DialogoConfirmar` de siempre: «Hay cambios sin guardar», con «Cancelar», que tiene el foco al abrir y responde a Escape, y «Salir sin guardar».
  - `app.tsx` y `app-real.tsx`: dibujan `GuardiaDeNavegacion` dentro del marco, y «Cerrar sesión» pasa por `guardia.salir`. En el modo real también el cambio de espacio. El `<select>` es controlado: al cancelar vuelve solo al espacio actual. En el modo de desarrollo, cerrar sesión es también cómo se cambia de identidad (spec, Decisiones).
  - Formularios que se marcan: Mi perfil, el primer perfil, la dirección nueva, la edición de una dirección, Preferencias y Calificar. El primer perfil y Calificar dejan de contar cuando el envío sale bien; los demás, porque guardar deja los campos iguales a lo que devolvió M2.
  - `app.tsx`: el comentario de `entrar` decía que el cliente va a su perfil; ahora dice Inicio (T6).
- Por qué así:
  - «Sucio» es lo escrito tal cual distinto de lo cargado, como dice el plan, y no lo que se mandaría a M2. `calcularCambios` ignora espacios de más y una fecha borrada, y `calcularCambiosDireccion` ignora unas coordenadas todavía inválidas. Con esos, se perdería sin aviso algo que la persona escribió. En Mi perfil, entonces, el botón puede decir «Restablecer» porque no hay nada que mandar, y la guardia igual avisa porque hay algo escrito.
  - El `hashchange` se escucha en captura sobre `window`. En el destino, el navegador corre primero los de captura, así que se corta antes que el de `usarRuta`, sin depender del orden en que se registraron.
  - Al confirmar se desmarcan todos los formularios. La acción pendiente provoca su propio `hashchange` y no tiene que volver a preguntar.
- Tests:
  - `pruebas/panel/unitarias/guardia.test.ts` (nuevo, 18):
    - Registro: marcar, desmarcar, varios formularios, marcar dos veces y desmarcar uno que no estaba.
    - Salida: sin cambios, con cambios, cancelar, confirmar una sola vez, reemplazo de una salida pendiente y avisos a los suscriptos.
    - `destinoDelClic` y `hayDiferencias`.
  - `pruebas/panel/navegador/guardia.test.ts` (nuevo, 11), con M2 y PostgreSQL de verdad, en el modo de desarrollo:
    - Sin cambios, el menú no pregunta.
    - Con el perfil editado preguntan el clic en el menú, Escape, «atrás» y «Cerrar sesión». Al cancelar sigue lo escrito y no se cambia de pantalla ni de sesión; al confirmar se sigue.
    - Después de guardar bien no pregunta, y una dirección nueva que se cierra deja de contar.
    - Preferencias, dirección nueva, edición de dirección y Calificar también preguntan, y cancelar conserva lo marcado o escrito.
  - `pruebas/front-keycloak/navegador.ts` (modo real): con el primer perfil escrito, «Cerrar sesión» pregunta y cancelar lo conserva. Corre en cada alta de las cinco pruebas: la base arranca vacía (`down -v`).
  - `pruebas/front-keycloak/sesion.test.ts`: con el perfil editado, cambiar de espacio pregunta. Al cancelar sigue «Mi cuenta» con lo escrito; al confirmar entra a Operación.
  - `npm test` (6179), lint, build, `npm run panel:navegador` (158) y `npm run front:keycloak` (5) en verde.
- Para mirar con atención:
  - **Diferencia con el plan y el «Hecho cuando»:** la prueba de la guardia con el perfil editado va en `pruebas/panel/navegador/guardia.test.ts`, no en `pruebas/panel/integracion/`. Las de integración dibujan sin DOM (`renderToStaticMarkup`) y no pueden hacer clic ni ir «atrás». La de navegador usa M2 y PostgreSQL reales igual que las de integración. El cambio de espacio solo existe en el modo real: lo prueba `front-keycloak`.
  - En el modo real, el primer perfil queda montado aunque se navegue, porque la puerta lo dibuja para cualquier ruta. Un clic en el menú pregunta igual, aunque en ese caso no se perdería nada. Lo que sí lo perdería es cerrar sesión o cambiar de espacio.
  - «Cerrar el formulario» de una dirección nueva no pregunta: lo cierra la persona a propósito, y RNF-15.119.4 cubre la navegación, el cambio de espacio y el cierre de sesión. Cerrar la pestaña o recargar queda fuera de alcance (spec, Fuera de alcance).

### T8 — Perfil, primer perfil, Direcciones y Preferencias con el diseño nuevo · commit `119/T8`
- Qué cambió:
  - `componentes/titulo.tsx` + `titulo.module.css` (nuevo): `Titulo` acepta una `bajada`, la frase corta debajo del `h1`, como «Gestioná tu cuenta y tus viajes.» en la maqueta. Sin `bajada` dibuja lo mismo que antes, así las pantallas que no la usan no cambian.
  - `componentes/formulario.module.css` y `pantallas/cargar-ejemplo.module.css`: el título de cada hoja pasa a `--t-seccion` (1,25 rem, 700) con una regla debajo, como las tarjetas de la maqueta.
  - `pantallas/perfil.tsx` + CSS: bajada, y el estado con palabras y un punto de color («Cuenta activa», «Cuenta bloqueada») en vez del valor `ACTIVO` en monoespaciada. La primera columna de la fila de datos pasa de `8rem` a `auto` para que el texto entre.
  - `pantallas/direcciones.tsx` + CSS: bajada; la hoja de la lista tiene su título visible «Direcciones guardadas» (antes era solo un `aria-label`; el nombre accesible es el mismo); cada fila lleva el trazo de Direcciones del menú en un círculo, como las filas de «Tu cuenta». La fila pasa de `flex` a `grid`: en el teléfono las acciones bajan debajo de los datos, alineadas con ellos.
  - `pantallas/preferencias.tsx`: bajada.
  - `pantallas/completar-perfil.tsx` + `completar-perfil.module.css` (nuevo): la frase que ya tenía pasa a ser la bajada, y la hoja toma el mismo ancho y la misma separación que Mi perfil. Los campos, la validación y la `Idempotency-Key` no cambian (RF-2.1.119.1).
  - `estilos/variables.css`: dos tokens nuevos. `--t-seccion` (el título de hoja) y `--sombra-alzada` (lo que sube al pasar el puntero), con su valor para el tema oscuro. `--sombra-alzada` reemplaza la sombra escrita a mano `rgb(16 24 40 / 0.18)`, que venía de «Verde ciudad» y estaba repetida en ocho archivos; ahora en claro tiene el tinte de la tinta bordó y en oscuro se ve.
  - `panel/DESIGN.md`: la bajada, el título de sección, la fila con ícono, el estado de la cuenta y `sombra-alzada`. De paso, el botón principal y el chip de rol ya no dicen «verde».
- Por qué así:
  - La maqueta es solo del Inicio. A estas pantallas se les lleva lo que se repite en ella: título con bajada, hojas con título fuerte y regla, filas con ícono y el estado con un punto. Lo demás (operaciones, validaciones, confirmación al eliminar, ayudas de las selecciones vacías) queda igual.
  - Las bajadas no prometen nada que M2 no haga: dicen qué hay en la pantalla.
  - El ícono de las direcciones es el mismo componente del menú (`IconoDeMenu`), así no hay un segundo dibujo del mismo lugar.
  - `--t-seccion` va solo en los títulos de hoja y no en todos los `h2`: el menú lateral, los diálogos y las herramientas de evaluación tienen sus propios `h2`, y cambiarlos sería tocar la composición del operador y la evaluación, que es de #155.
- Cómo se conecta: el título con regla vale para toda hoja de `Formulario`, así que también lo toman Calificar (T9), Ingresar y el operador; es un cambio de la identidad, no de su composición (RNF-15.119.8). T9 usa la misma bajada y el mismo título de sección.
- Tests:
  - `pruebas/panel/unitarias/composicion.test.ts` (nuevo): las cuatro pantallas no tienen estilos en línea y tienen su CSS Module; ni sus CSS ni los compartidos que dibujan (título, formulario, datos de ejemplo) tienen colores escritos a mano. T9 suma sus pantallas a la lista.
  - `pruebas/panel/navegador/composicion-cuenta.test.ts` (nuevo), en Chrome contra M2 real: la bajada de cada pantalla; en Mi perfil, «Cuenta activa» y no «ACTIVO»; en Direcciones, el título «Direcciones guardadas» y un ícono por cada una de las tres direcciones; en Preferencias, la hoja «Cómo querés viajar»; a 360 y 1280 px, ninguna de las tres se desborda.
  - `npm test` (6118), lint, build, `npm run panel:navegador` (137) y `npm run front:keycloak` (5) en verde.
- Para mirar con atención:
  - El primer perfil solo existe en el modo real: lo prueban las de `front-keycloak`, que buscan los campos por su etiqueta y no cambian.
  - El «Overview» de `panel/DESIGN.md` todavía describe «Verde ciudad»; queda para T10, que cierra la documentación (RNF-20.119.1).

### T9 — Mis viajes, Calificar, Calificaciones y Estado de cuenta con el diseño nuevo · commit `119/T9`
- Qué cambió:
  - `pantallas/historial.tsx` + CSS: bajada; la hoja tiene su título visible «Viajes» (el nombre accesible es el mismo que el `aria-label` de antes); cada fila lleva el trazo de Mis viajes del menú en un círculo, como Direcciones. A la derecha, «Calificar» pasa al relleno del acento, como en la maqueta, y un viaje calificado muestra «Calificado» como enlace de contorno a `#/calificaciones`, sin el puntaje. La etiqueta de calificación queda solo para «Sin calificar» o «Sin dato»: con el viaje calificado, lo dice el enlace.
  - `pantallas/calificar.tsx` + CSS: bajada; la hoja de después de enviar tiene su título visible «Calificación enviada».
  - `pantallas/calificaciones.tsx` + CSS: bajada en la lista; las hojas de la lista y del detalle tienen su título visible («Calificaciones», «Detalle de la calificación»); cada fila lleva el trazo de Calificaciones. El puntaje sigue en la lista («4 de 5») y en el detalle. Las filas pasan de `flex` a `grid`, como las de Direcciones.
  - `pantallas/estado-cuenta.tsx`: bajada. La ficha (`componentes/ficha-de-cuenta.tsx`) no cambia (ver abajo).
  - `panel/DESIGN.md`: la fila con ícono vale también para Mis viajes y Calificaciones, con «Calificar» y «Calificado».
- Por qué así:
  - El puntaje no va en Mis viajes porque el historial lo arma M2 con lo que informa M6 y solo trae si el viaje está calificado (RF-2.4.83.1); el puntaje es de Calificaciones (RF-2.5.83.3). La maqueta muestra «Calificado · 5/5»; la diferencia es esa.
  - «Calificar» con relleno: es lo único que la fila pide hacer, como en «Últimos viajes» de la maqueta. «Calificado» es secundario: lleva a ver, no a hacer.
  - La ficha del estado de cuenta es la misma que usan el operador y la pantalla de otro módulo, y su prueba de integración busca «ACTIVO» y «Activo: puede solicitar viajes.». Cambiar su composición es de #155 (RNF-15.119.8); por eso Estado de cuenta solo suma la bajada. Hoy no muestra saldos ni pagos, porque M2 no los lleva.
- Cómo se conecta: `FilaDeViaje` sigue exportada; si Inicio (T5) la usa para «Últimos viajes», hereda «Calificar» y «Calificado» con su enlace, que el plan le pide.
- Tests:
  - `pruebas/panel/integracion/pantalla-historial.test.ts`: la prueba del viaje calificado pasaba por no tener ningún enlace; ahora comprueba que «Calificado» enlaza a `#/calificaciones`, que no enlaza a calificar y que no muestra el puntaje.
  - `pruebas/panel/unitarias/composicion.test.ts`: suma las cuatro pantallas (sin estilos en línea, con su CSS Module y sin colores escritos a mano).
  - `pruebas/panel/navegador/composicion-cuenta.test.ts`: Mis viajes con su bajada, la hoja «Viajes», un ícono por viaje y «Calificar» con su enlace; calificar un viaje de punta a punta (bajada, «Calificación enviada», «Calificado» en Mis viajes sin el puntaje, que lleva a Calificaciones con «4 de 5» en la lista y en el detalle); Estado de cuenta con su bajada y sin «saldo», «pago» ni «$»; las siete pantallas sin desborde a 360 y 1280 px.
  - `npm test` (6126), lint, build, `npm run panel:navegador` (140) y `npm run front:keycloak` (5) en verde.
- Para mirar con atención:
  - Las filas de Direcciones, Mis viajes y Calificaciones repiten el mismo CSS del círculo y del título de hoja, como el resto del panel repite `.hoja` y `.oculto` en cada módulo. Si Inicio (T5) también lo necesita, conviene pasarlo a un componente compartido.
  - El encabezado de Mis viajes, Calificaciones y Estado de cuenta muestra el identificador y no el nombre hasta que se abre Mi perfil: Inicio (T5) también va a publicar el nombre.

### T10 — Pruebas de navegador del rediseño y cierre de la documentación · commit `119/T10`
- Qué cambió:
  - `pruebas/panel/ayudas/navegador.ts`:
    - `ANCHOS` pasa de 360 y 1280 a 360, 768, 1280 y 1440 (RNF-07.119.1). Lo usan `base.test.ts`, `demostracion.test.ts` y `estados.test.ts`, que ahora recorren los cuatro.
    - `violacionesAxe` devuelve también el impacto de cada violación y acepta una lista de reglas (`['color-contrast']`). Si axe ya está cargado en la página, no lo vuelve a cargar.
  - `pruebas/panel/navegador/rediseno.test.ts` (nuevo), en el modo de desarrollo con M2 y PostgreSQL de verdad:
    - Las diez pantallas del cliente (Inicio, Mi perfil, Direcciones y una dirección, Preferencias, Mis viajes, Calificar, Calificaciones y una calificación, Estado de cuenta), en claro y oscuro. En cada uno de los cuatro anchos: sin desplazamiento horizontal, sin violaciones serias o críticas de axe y controles de 44 px.
    - Operador, otro módulo, detalle técnico, M6 simulado y Demostración, en claro y oscuro: axe sin `color-contrast` en los cuatro anchos (RNF-15.119.8).
    - La fuente: `document.fonts.check('1rem "Inter M2"')` y la cara en `loaded`. Con el `.woff2` bloqueado, la cara queda en `error` y las diez pantallas no se desbordan en ningún ancho (RNF-15.119.6).
    - Después de elegir «Oscuro» y recorrer la cuenta, `localStorage` tiene solo `panel.tema` (`oscuro`), `sessionStorage` solo `panel.sesion` y no hay cookies (RNF-19.119.1).
  - `base.test.ts`: suma Inicio, que faltaba en el recorrido desde T5.
  - Comentarios de `base.test.ts` y `demostracion.test.ts` que decían «360 y 1280».
  - `panel/DESIGN.md`: el «Overview» describe la identidad bordó y marfil (los cuatro planos, la barra lateral bordó, Inicio como entrada, operador y evaluación con los colores nuevos hasta #155) y deja «Verde ciudad» como antecedente. Sale la nota que lo dejaba para T10.
  - `panel/PRODUCT.md`: en «Brand Commitments», la identidad bordó y marfil, y «Verde ciudad» como antecedente.
- Por qué así:
  - En `rediseno.test.ts` el tema se elige con `panel.tema`, como lo deja el selector, y no con el esquema del sistema: el atributo `data-tema` es el que manda desde T1. `base.test.ts` sigue probando el esquema del sistema. Entre las dos cubren las dos formas de llegar a cada tema.
  - Cada pantalla se abre una vez por tema y se mide en los cuatro anchos cambiando el tamaño de la ventana. Es lo mismo que abrirla en cada ancho y tarda la cuarta parte.
  - `base.test.ts` exige axe sin ninguna violación; `rediseno.test.ts`, sin serias ni críticas, como dice RNF-07.119.1. Las dos pasan.
- Comprobaciones de alcance (RNF-02.119.1): `git diff origin/main --stat -- contrato src migraciones package.json package-lock.json` no muestra nada. El rediseño cambia solo `panel/`, las pruebas y la spec.
- Tests:
  - `pruebas/panel/navegador/rediseno.test.ts` (nuevo, 42).
  - `npm test` (6179), lint, build, `npm run panel:navegador` (292) y `npm run front:keycloak` (5) en verde.
- Para mirar con atención:
  - Con cuatro anchos, `npm run panel:navegador` tarda más: `base.test.ts` y «Ejecutar todo» de `demostracion.test.ts` duplican sus casos.
  - La «Visión general» de esta guía queda para la validación (`119/V`), como pide el skill de SDD.

### T7 (corrección tras la validación) — La guardia sigue armada con el formulario montado · commit `119/T7`
- Qué cambió:
  - `logica/guardia.ts`:
    - `confirmar` ya no desmarca los formularios. Los desmarca cada uno al desmontarse, como antes.
    - Hay un pase de un solo uso. `dejarPasar(destino)` lo deja y `debePreguntar(destino)` lo consume. Este último dice si un cambio de dirección tiene que preguntar.
  - `componentes/guardia-de-navegacion.tsx`:
    - El `hashchange` pregunta con `debePreguntar`.
    - Al confirmar, si la acción cambió el hash (un enlace, o el cambio de espacio en el modo real), se deja el pase a ese destino.
    - Confirmar un «atrás» o un «adelante» vuelve con `history.back()` a la entrada del destino, en vez de asignar el hash.
- Por qué así:
  - **El problema** (lo encontró el `reviewer` en `119/V`): en el modo real, la puerta dibuja el primer perfil en cualquier ruta. Después de «Salir sin guardar» desde el menú, el formulario seguía con lo escrito. Pero `confirmar` había borrado las marcas, y `usarGuardia` no vuelve a marcar mientras `sucio` no cambie. Así, «Cerrar sesión» o cambiar de espacio perdían lo escrito sin preguntar (RNF-15.119.4).
  - **Por qué un pase:** borrar las marcas servía para que el `hashchange` que provoca la propia acción confirmada no volviera a preguntar. El pase hace lo mismo sin tocar las marcas, y solo vale para ese destino y para el primer cambio de dirección que llegue.
  - **Por qué `history.back()`:** el `pushState` que deshace el «atrás» deja la entrada del destino justo antes de la actual. Volver a ella no agrega otra. Asignar el hash, como antes, sumaba una entrada, y el siguiente «atrás» volvía al formulario.
- Cómo se conecta: `usarGuardia` y los formularios no cambian. La app sigue pasando «Cerrar sesión» y el cambio de espacio por `guardia.salir`.
- Tests:
  - `pruebas/panel/unitarias/guardia.test.ts`:
    - Confirmar hace la acción una vez y no desmarca: la salida siguiente vuelve a preguntar.
    - `debePreguntar` sin cambios y con cambios.
    - El pase vale una sola vez para su destino, y uno a otro destino se descarta.
  - `pruebas/panel/navegador/guardia.test.ts`:
    - Confirmar un «atrás» deja `history.length` igual, y «adelante» vuelve al perfil sin preguntar. Con el código anterior fallaba: 4 entradas en vez de 3.
    - Prueba nueva: «adelante» con el perfil editado pregunta y, al confirmar, sigue a Direcciones.
  - `pruebas/front-keycloak/navegador.ts` (`completar`): con el primer perfil escrito, va por el menú a Direcciones y vuelve a Inicio, confirmando cada vez. La vuelta también pregunta, el formulario sigue con lo escrito y «Cerrar sesión» vuelve a preguntar. Con el código anterior fallaban las tres pruebas que dan de alta un cliente: el aviso no aparecía.
  - `npm test` (6182), lint, build, `npm run panel:navegador` (293) y `npm run front:keycloak` (5) en verde.
- Para mirar con atención:
  - **Límite de «adelante»:** el `pushState` que deshace un «adelante» reemplaza la entrada siguiente. Si la persona cancela, ya no tiene adónde ir hacia adelante, y «atrás» la lleva a la pantalla a la que iba. Para conservar el historial entero habría que llevar la posición de cada entrada en `history.state`. RNF-15.119.4 no lo pide, así que no se hizo.

### T3 (corrección tras la validación) — Escape desde «Menú» y el menú frente a la guardia · commit `119/T3`
- Qué cambió en `componentes/menu-lateral.tsx`:
  - El manejador de Escape pasa del `nav` al `aside`, que contiene también el botón «Menú». Ahora Escape cierra el menú aunque el foco siga en el botón, como queda justo después de abrirlo con Enter.
  - `alElegir` recibe el evento del clic. Si la guardia de cambios sin guardar ya lo frenó (`defaultPrevented`), no cierra el menú.
  - `pruebas/panel/navegador/menu-tema.test.ts`: se corrigió el comentario que decía que Mi perfil invita a crear el perfil; muestra el 404 de M2.
- Por qué así (lo encontró el `reviewer` en `119/V`):
  - **Escape:** RNF-15.119.1 pide que Escape cierre el menú. Con el manejador en el `nav`, eso solo pasaba si el foco ya estaba dentro de las secciones.
  - **El clic frenado:** la guardia escucha el clic en fase de captura sobre `document` y corre antes que el `onClick` de React. Antes, el menú se cerraba aunque no se navegara. Al cancelar, el diálogo devolvía el foco a un enlace oculto, y el foco quedaba perdido (RNF-15.119.1, RNF-15.119.5). Ahora el menú sigue abierto: al cancelar, el foco vuelve al enlace elegido, que se ve; al confirmar, el cambio de ruta cierra el menú y el marco pone el foco en el título.
- Tests:
  - `pruebas/panel/navegador/menu-tema.test.ts`: abrir con Enter y pulsar Escape enseguida cierra el menú y deja el foco en «Menú».
  - `pruebas/panel/navegador/guardia.test.ts`, a 360 px con el perfil editado: el clic en el menú pregunta; al cancelar, el menú sigue abierto, el foco está en «Direcciones» y lo escrito sigue. Al confirmar se llega a Direcciones con el menú cerrado y el foco en el título.
  - Las dos fallaban con el código anterior.
  - `npm test` (6182), lint, build, `npm run panel:navegador` (295) y `npm run front:keycloak` (5) en verde.

### T10 (corrección tras la validación) — El primer perfil en los cuatro anchos y las pruebas que faltaban · commit `119/T10`
- Qué cambió (solo pruebas):
  - `pruebas/front-keycloak/navegador.ts`:
    - `medirEnAnchosYTemas(pagina)` (nuevo) mide la pantalla que se ve en los cuatro anchos y en claro y oscuro: sin desplazamiento horizontal, sin controles de menos de 44×44 y sin violaciones serias o críticas de axe. Usa las ayudas de `pruebas/panel/ayudas/navegador.ts`.
    - `completar(pagina, { medir: true })` la corre sobre el primer perfil ya escrito.
  - `pruebas/front-keycloak/sesion.test.ts`, en la prueba de doble rol:
    - Mide el alta del primer perfil.
    - Mide Inicio con el encabezado completo: iniciales, nombre, selector «Espacio» y «Cerrar sesión».
  - `pruebas/panel/navegador/inicio.test.ts`: con un nombre de 100 caracteres, el encabezado lo tiene entero en el DOM y en `title`. A 360 px lo recorta; a 1280 entra entero. En los dos anchos queda dentro de la ventana.
  - `pruebas/panel/navegador/menu-tema.test.ts`:
    - Sin elección, un cambio del esquema del sistema durante la visita cambia el tema sin recargar, en los dos sentidos.
    - Con «Oscuro» elegido, que el sistema pase a claro no lo cambia (spec, Casos límite).
    - Con `localStorage` bloqueado, el tema sigue al sistema, la elección se aplica en la visita y no hay errores.
- Por qué así (lo encontró el `reviewer` en `119/V`):
  - El primer perfil es una pantalla de cliente (spec, Criterios de finalización) y solo existe en el modo real. Por eso se mide en `front-keycloak` y no en `rediseno.test.ts`. RNF-07.119.1 y RF-2.1.119.1.
  - La medición es opcional para no repetirla en las cinco altas de `front-keycloak`: alcanza con una.
  - El tema se pone en `data-tema`, que es lo único que mira el CSS, así no queda una elección guardada en el contexto. El selector y su almacenamiento ya los prueba `menu-tema.test.ts`.
  - Encabezado y nombre largo: el caso límite dice que el encabezado lo recorta. Solo hace falta cuando no entra, así que se exige el recorte a 360 y, en los dos anchos, que no se salga de la ventana.
  - El encabezado de doble rol solo existe en el modo real. Es el más cargado (selector de espacio), y nada medía su desborde.
- Tests:
  - Las pruebas nuevas cubren comportamiento que ya estaba bien: pasaron sin cambiar código.
  - `npm test` (6182), lint, build, `npm run panel:navegador` (298) y `npm run front:keycloak` (5, dos corridas) en verde.
- Para mirar con atención:
  - **Contraste a mitad de transición:** la primera corrida de `front-keycloak` marcó `color-contrast` en el primer ancho después de pasar a oscuro, en «Cerrar sesión» y en el fondo del contenido. `rediseno.test.ts` mide esos mismos elementos en oscuro a 360 px y pasa. El botón anima `color` pero no el fondo, que cambia de golpe, así que axe midió un color intermedio.
  - Por eso la medición espera a que terminen las animaciones (`document.getAnimations()`) antes de medir. En `rediseno.test.ts` no pasa, porque ahí el tema queda puesto desde que carga la página.

### T10 (segunda corrección tras la validación) — Lo que la segunda revisión pidió cerrar en las pruebas · commit `119/T10`
- Qué cambió:
  - `pruebas/front-keycloak/navegador.ts`: con `medir`, `completar` exige que el usuario llegue a «Completar perfil». Antes, si ya tenía perfil, se salteaba la medición del primer perfil sin avisar.
  - `pruebas/panel/navegador/menu-tema.test.ts`: con el almacenamiento bloqueado, después de elegir «Claro» la prueba recarga y comprueba que el tema vuelve al del sistema (oscuro).
- Por qué así (lo encontró el `reviewer` en la segunda `119/V`):
  - Hoy el primer caso no pasa, porque la base de `front-keycloak` se recrea en cada corrida. Pero si eso cambiara, la medición del primer perfil dejaría de correr y la prueba seguiría en verde.
  - El cambio de la spec (PR #162) agregó al caso límite del tema que «la siguiente visita sigue al sistema», y ninguna prueba lo comprobaba.
- Tests:
  - Las dos comprobaciones cubren comportamiento que ya estaba bien y pasaron sin cambiar código.
  - `npm test` (6182), lint, build, `npm run panel:navegador` (298), `npm run front:keycloak` (5) y spec-check en verde.
