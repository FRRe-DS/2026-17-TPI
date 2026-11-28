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
