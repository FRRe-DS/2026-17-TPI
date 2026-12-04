---
name: M2 · Clientes
description: Panel web de M2 para el cliente de prueba y para quien evalúa; tarjetas casi blancas sobre un fondo marfil, barra lateral bordó y un solo acento bordó.
colors:
  papel: "#f7f2ea"
  hoja: "#fffdf9"
  campo: "#fffdf9"
  tinta: "#2a1418"
  tinta-suave: "#5e4a4d"
  acento: "#7a1f35"
  acento-tenue: "#f6e5e4"
  sobre-acento: "#ffffff"
  regla: "#e6dad0"
  borde-campo: "#8c7a74"
  foco: "#7a1f35"
  seleccion: "#f2d4cc"
  etiqueta-fondo: "#f5e8e3"
  lateral: "#5c1a2b"
  lateral-hover: "#6d2337"
  lateral-texto: "#fbf3ec"
  lateral-suave: "#e3c9c4"
  lateral-regla: "#7a3646"
  lateral-activo: "#f2d4cc"
  lateral-activo-texto: "#3d0f1b"
  evaluacion: "#2d3035"
  evaluacion-hover: "#3a3e44"
  evaluacion-texto: "#f2f3f4"
  evaluacion-suave: "#c3c7cc"
  evaluacion-regla: "#4a4f57"
  evaluacion-activo: "#dde0e4"
  evaluacion-activo-texto: "#1e2126"
  franja: "#1c0f12"
  franja-texto: "#ecdcd8"
  franja-metodo: "#f5b3c0"
  franja-ok: "#86e0a8"
  franja-mal: "#fca5a5"
  franja-pista: "#35211f"
  ok: "#16723a"
  ok-fondo: "#eaf5ec"
  mal: "#b42318"
  mal-fondo: "#fbeeec"
  aviso: "#8a4b08"
  aviso-fondo: "#fcefd9"
typography:
  headline:
    fontFamily: "'Inter M2', system-ui, -apple-system, 'Segoe UI', Roboto, Ubuntu, Cantarell, 'Noto Sans', sans-serif"
    fontSize: "1.75rem"
    fontWeight: 750
    lineHeight: 1.15
    letterSpacing: "-0.025em"
  section:
    fontFamily: "'Inter M2', system-ui, -apple-system, 'Segoe UI', Roboto, Ubuntu, Cantarell, 'Noto Sans', sans-serif"
    fontSize: "1.25rem"
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: "-0.015em"
  title:
    fontFamily: "'Inter M2', system-ui, -apple-system, 'Segoe UI', Roboto, Ubuntu, Cantarell, 'Noto Sans', sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 650
    lineHeight: 1.3
    letterSpacing: "-0.01em"
  body:
    fontFamily: "'Inter M2', system-ui, -apple-system, 'Segoe UI', Roboto, Ubuntu, Cantarell, 'Noto Sans', sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
    fontFeature: "tnum"
  label:
    fontFamily: "'Inter M2', system-ui, -apple-system, 'Segoe UI', Roboto, Ubuntu, Cantarell, 'Noto Sans', sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 500
    lineHeight: 1.3
  group:
    fontFamily: "'Inter M2', system-ui, -apple-system, 'Segoe UI', Roboto, Ubuntu, Cantarell, 'Noto Sans', sans-serif"
    fontSize: "0.6875rem"
    fontWeight: 650
    lineHeight: 1.3
    letterSpacing: "0.06em"
  data:
    fontFamily: "ui-monospace, 'SF Mono', 'Cascadia Mono', 'Ubuntu Mono', Menlo, Consolas, monospace"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.4
rounded:
  boton: "999px"
  control: "14px"
  hoja: "20px"
  etiqueta: "999px"
spacing:
  e-1: "4px"
  e-2: "8px"
  e-3: "16px"
  e-4: "24px"
  e-5: "32px"
  e-6: "40px"
components:
  boton-principal:
    backgroundColor: "{colors.acento}"
    textColor: "{colors.sobre-acento}"
    rounded: "{rounded.boton}"
    padding: "0 18px"
    height: "44px"
  boton-contorno:
    backgroundColor: "{colors.hoja}"
    textColor: "{colors.tinta}"
    rounded: "{rounded.boton}"
    padding: "0 18px"
    height: "44px"
  boton-contorno-hover:
    backgroundColor: "{colors.hoja}"
    textColor: "{colors.acento}"
  boton-peligro:
    backgroundColor: "{colors.hoja}"
    textColor: "{colors.mal}"
    rounded: "{rounded.boton}"
    padding: "0 18px"
    height: "44px"
  boton-peligro-hover:
    backgroundColor: "{colors.mal}"
    textColor: "{colors.hoja}"
  campo-texto:
    backgroundColor: "{colors.campo}"
    textColor: "{colors.tinta}"
    typography: "{typography.body}"
    rounded: "{rounded.control}"
    padding: "10px 12px"
    height: "44px"
  banda-prueba:
    backgroundColor: "{colors.aviso-fondo}"
    textColor: "{colors.aviso}"
    padding: "8px 40px"
    height: "36px"
  etiqueta-simulado:
    backgroundColor: "{colors.aviso-fondo}"
    textColor: "{colors.aviso}"
    rounded: "{rounded.etiqueta}"
    padding: "3px 10px 3px 8px"
  etiqueta-estado:
    backgroundColor: "{colors.acento-tenue}"
    textColor: "{colors.acento}"
    rounded: "{rounded.etiqueta}"
    padding: "2px 10px"
  chip-rol:
    backgroundColor: "{colors.acento-tenue}"
    textColor: "{colors.acento}"
    typography: "{typography.data}"
    rounded: "{rounded.etiqueta}"
    padding: "4px 8px"
  menu-elemento:
    backgroundColor: "{colors.lateral}"
    textColor: "{colors.lateral-texto}"
    rounded: "{rounded.boton}"
    padding: "0 12px"
    height: "44px"
  menu-elemento-actual:
    backgroundColor: "{colors.lateral-activo}"
    textColor: "{colors.lateral-activo-texto}"
  menu-evaluacion-elemento:
    backgroundColor: "{colors.evaluacion}"
    textColor: "{colors.evaluacion-texto}"
    rounded: "{rounded.boton}"
    padding: "0 12px"
    height: "44px"
  menu-evaluacion-elemento-actual:
    backgroundColor: "{colors.evaluacion-activo}"
    textColor: "{colors.evaluacion-activo-texto}"
  hoja:
    backgroundColor: "{colors.hoja}"
    textColor: "{colors.tinta}"
    rounded: "{rounded.hoja}"
    padding: "24px"
  franja-tecnica:
    backgroundColor: "{colors.franja}"
    textColor: "{colors.franja-texto}"
    typography: "{typography.data}"
    height: "56px"
---

# Design System: M2 · Clientes

Las variables viven en `cliente/src/estilos/variables.css` y son la fuente normativa; este archivo las describe. `pruebas/panel/unitarias/contraste.test.ts` comprueba cada par de texto y fondo en los dos modos.

## Overview

**Creative North Star: "Bordó y marfil"**

El panel es una herramienta de una app de movilidad: hojas casi blancas donde se trabaja, sobre un fondo marfil, y un solo color de marca, el bordó. Es la identidad de la maqueta de #119, acordada en el PR #118, con los colores ajustados para el contraste (spec 119). Cuatro planos la arman:
- arriba, la banda ámbar de entorno de prueba;
- la barra lateral bordó, con las secciones y el selector de tema;
- las hojas de cada pantalla;
- al pie, la franja técnica oscura, con el último pedido a M2 y su folio (el `X-Request-Id`, el puente con los logs).

Es una herramienta (modo Operate): densidad de notebook a 1280 px, lectura rápida y nada que compita con los datos. La marca está en los detalles precisos, no en decoración: el acento solo en lo que se toca o lo que está elegido, las etiquetas de lo simulado, los números tabulares.

El cliente entra a Inicio, que lo saluda y resume su cuenta. El operador trabaja con la misma barra bordó y las mismas hojas (spec 155): la identidad del cliente consultado arriba de su ficha, y cada bloqueo o levantamiento pasa por un diálogo de confirmación. Las herramientas de evaluación viven aparte, en un espacio con la misma barra en gris grafito, para que nunca se confundan con la app.

**Antecedente: «Verde ciudad».** Hasta la spec 119, el panel tenía neutros con un tinte verde muy leve, un menú lateral claro y un acento verde azulado. Lautaro eligió ese estilo el 2026-10-28 entre cinco opciones (índigo, grafito, verde ciudad, azul tránsito y arena), y a su vez había reemplazado al «formulario con folio» en papel marrón. La spec 119 lo reemplaza por bordó y marfil.

**Key Characteristics:**
- Fondo marfil, tarjetas casi blancas con sombra suave, tinta bordó muy oscura.
- Barra lateral bordó, con la sección actual en una pastilla rosada.
- Un solo acento, bordó, en la acción principal, lo elegido, los enlaces y el foco.
- Lo simulado se avisa en ámbar: una banda de «Entorno de prueba» arriba de toda vista; la monoespaciada va solo sobre datos reales de M2.
- Esquinas redondeadas y generosas (10 px en controles, 18 px en tarjetas).
- De noche: fondo casi negro con un tinte bordó, tarjetas un paso más claras y el acento pasado a rosado claro. El tema sigue al sistema hasta que la persona elige claro u oscuro; lo fija el atributo `data-tema` de `<html>`.

## Colors

Neutros marfil con un tinte cálido, un acento bordó y la barra lateral en bordó, con verde, rojo y ámbar reservados para estados. Valores ajustados desde la maqueta de #119 para el contraste (spec 119, plan, Decisiones): en oscuro el bordó no llega a 4,5:1 sobre el fondo, así que el acento pasa a rosado claro.

### Primary
- **Bordó** (#7a1f35; oscuro #f0a7b4): botón principal, opciones elegidas, enlaces, chip de rol y anillo de foco (`foco`).
- **Bordó tenue** (#f6e5e4; oscuro #3a2026): fondo de las opciones elegidas, del chip de rol y de las etiquetas de estado positivas (Completado, Favorita).

### Neutral
- **Papel** (#f7f2ea; oscuro #16100f): fondo de la página, marfil.
- **Hoja** (#fffdf9; oscuro #211817): tarjetas y botones de contorno.
- **Campo** (#fffdf9; oscuro #1b1413): fondo de los campos de formulario.
- **Tinta** (#2a1418; oscuro #f3e9e4): todo el texto corrido.
- **Tinta suave** (#5e4a4d; oscuro #c2adaa): texto secundario y ayudas.
- **Regla** (#e6dad0; oscuro #3a2c2a): líneas de 1 px y borde de las tarjetas y los botones de contorno.
- **Borde de campo** (#8c7a74; oscuro #8d7a76): contorno de los campos, 3:1 contra el campo.
- **Lateral** (#5c1a2b; oscuro #2a0f17) con **texto lateral** (#fbf3ec; oscuro #f6e7e3), **lateral suave** (#e3c9c4; oscuro #cbb0b2) para los títulos de grupo, **lateral hover** (#6d2337; oscuro #3d1823) y **regla lateral** (#7a3646; oscuro #4a2230).
- **Lateral activo** (#f2d4cc; oscuro #5c2333) con **texto lateral activo** (#3d0f1b; oscuro #fbe9e6): la pastilla de la sección actual del menú.
- **Evaluación** (spec 155): la barra del espacio de evaluación en gris grafito, con los mismos papeles que los `--lateral-*`. `.evaluacion` de `menu-lateral.module.css` redefine cada `--lateral-*` con su `--evaluacion-*`, así que la barra no tiene reglas propias:
  - **evaluación** (#2d3035; oscuro #18191c), el fondo;
  - **texto de evaluación** (#f2f3f4; oscuro #ecedef);
  - **evaluación suave** (#c3c7cc; oscuro #b1b5bb), para la etiqueta «Evaluación» y los títulos de grupo;
  - **evaluación hover** (#3a3e44; oscuro #25272b) y **regla de evaluación** (#4a4f57; oscuro #33363c);
  - **evaluación activo** (#dde0e4; oscuro #3d4148) con **texto de evaluación activo** (#1e2126; oscuro #f3f4f6), la pastilla de la herramienta actual.
  Todos con 4,5:1 como texto, en claro y en oscuro, en `contraste.test.ts`.
- **Franja** (#1c0f12; oscuro #0e0807) con su propio texto (#ecdcd8), método (#f5b3c0; oscuro #f0a7b4), código bueno (#86e0a8), código malo (#fca5a5) y pista de la barra (#35211f; oscuro #2a1d1c).

### Estados
- **Bien** (#16723a / fondo #eaf5ec; oscuro #86e0a8 / #12291a), **Mal** (#b42318 / #fbeeec; oscuro #fca5a5 / #3a1616), **Aviso** (#8a4b08 / #fcefd9; oscuro #f5c56b / #2e2310). El aviso también marca lo simulado: la banda de prueba y las etiquetas «M6: simulado».

### Named Rules
**The Un Solo Acento Rule.** El bordó es el único color de marca y marca lo que se toca o lo que está elegido. Verde, rojo y ámbar significan estado y no se usan para decorar. Lo simulado es un aviso, así que va en ámbar.

**The Clasificado Rule.** Todo color nuevo se agrega en los dos modos y se clasifica en `contraste.test.ts` como texto (4,5:1), componente (3:1) o decorativo; si no, la prueba falla.

## Typography

**Body Font:** **Inter** (variable, pesos 100 a 900, subconjunto latino), declarada como `'Inter M2'` en `cliente/src/estilos/tipografia.css` y servida por el propio panel desde `cliente/src/tipografia/`, con su licencia OFL 1.1 y el sha256 en `LEEME.md`. Detrás va la pila del sistema (`system-ui` y alternativas), que se usa mientras carga (`font-display: swap`) o si no carga.
**Data Font:** `ui-monospace` y alternativas, solo para datos: identificadores, método y ruta HTTP, códigos, folios, duraciones, valores literales de M2 (`ACTIVO`, `CLIENTE`).

**Character:** una sans neutra y de lectura rápida, la de la maqueta de #119, igual en todos los sistemas; la monoespaciada marca lo que se copia o se busca en un log. La fuente sale del propio panel y nunca de terceros (política de seguridad del panel); antes de la spec 119 era la del sistema operativo.

### Hierarchy
- **Headline** (750, 1.75rem, 1.15, -0.025em): el título `h1` de cada pantalla, uno por vista.
- **Bajada** (400, 1.0625rem, tinta suave, hasta 64 caracteres por línea): la frase corta debajo del `h1`, como «Gestioná tu cuenta y tus viajes.» en la maqueta (`Titulo` con `bajada`).
- **Section** (700, 1.25rem, 1.3, -0.015em; token `--t-seccion`): el título de cada hoja (`h2` de los formularios, de «Datos de ejemplo» y de las listas y fichas de la cuenta), con una regla debajo.
- **Title** (650, 1.0625rem, 1.3): los demás `h2`, como los de los diálogos y las herramientas de evaluación.
- **Body** (400, 1rem en teléfono y 0.9375rem desde 960 px, 1.5): texto y controles; cifras tabulares en todo el cuerpo.
- **Label** (500, 0.8125rem): etiquetas de campo y leyendas de grupos de opciones.
- **Group** (650, 0.6875rem, mayúsculas con 0.06em): solo los títulos de grupo del menú lateral.
- **Data** (400, 0.8125rem, 1.4): la franja técnica, el chip de rol y los identificadores.

### Named Rules
**The Mono Es Dato Rule.** La monoespaciada va solo sobre valores que existen tal cual en M2 o en un log. Las etiquetas de estado escritas para la persona («En curso», «Favorita», «hecho») y la paginación van en la letra del cuerpo.

## Layout

Una sola grilla de 8 px (4 px para lo muy apretado): `e-1` a `e-6`. Controles de 44 px de alto como mínimo.

- **Desde 960 px:** dos columnas, menú lateral fijo de 248 px a toda la altura (con «TPI 2026 · Grupo 17» al pie) y, a la derecha, encabezado fijo arriba (banda de prueba de 36 px y fila de la sesión de 64 px, translúcida), pantalla y franja técnica de 56 px pegada al pie. Márgenes de la pantalla de 40 px.
- **De 600 a 959 px:** una columna, márgenes de 32 px; el menú pasa arriba como barra con el botón «Menú».
- **Menos de 600 px:** márgenes de 16 px; el texto de la banda de prueba ocupa dos líneas, el identificador se corta con puntos suspensivos y la franja se acorta.
- Todas las pantallas comparten una sola columna de hasta 72rem (`--ancho-pantalla`), y fichas, formularios y listas la llenan. Cuando la ventana es más ancha, la columna se centra en el espacio a la derecha del menú: el lugar que sobra se reparte a los dos lados, no queda todo a la derecha. Los párrafos sueltos (bajadas, notas, introducciones) se cortan en 60 a 64 caracteres para que se lean bien.
- `scroll-padding-bottom` deja libre la franja: lo que recibe el foco nunca queda debajo de ella.

## Elevation & Depth

Tarjetas con una sombra muy suave en capas (`sombra-hoja`: una línea de contacto y una difusa) y borde de 1 px; los botones llevan una sombra mínima (`sombra-boton`), a la que se suma `sombra-alzada` cuando suben al pasar el puntero, y el principal una del color del acento (`sombra-acento`). Lo que flota de verdad (el diálogo de confirmación) lleva `sombra-flotante`. Nada de halos de color sin desplazamiento.

## Shapes

Píldora completa en botones, enlaces con forma de botón, elementos del menú, el selector de tema, etiquetas, chips y el chip de rol; 14 px en campos, opciones, avisos y bloques; 20 px en las tarjetas (#199). Bordes de 1 px.

## Components

### Buttons
- **Shape:** píldora (extremos del todo redondos), 44 px de alto, 18 px a los costados, letra de 0.875rem (`--t-menu`) y peso 600.
- **Principal:** fondo bordó (acento), texto blanco, un brillo arriba y sombra del acento; al pasar el puntero sube 1 px, se oscurece apenas y la sombra crece. Uno por tarjeta, abajo a la derecha.
- **Contorno:** la acción secundaria: fondo blanco, borde regla y texto tinta; al pasar el puntero sube 1 px y el borde y el texto toman el acento. Los enlaces con forma de botón («Editar», «Calificar», la paginación) y «Cerrar sesión» usan el mismo estilo y el mismo movimiento.
- **Peligro:** borde rojo suave y texto rojo; con el puntero encima el relleno rojo entra barriendo desde la izquierda (`clip-path`, 260 ms) y se va en 160 ms al alejarse; con el foco del teclado se llena de una vez. Va apartado de «Cancelar».
- **Esperando:** deshabilitado, `aria-busy`, un arco SVG que gira cada 650 ms y el texto de espera. La espera entra desde abajo y al terminar el texto vuelve desde arriba (8 px, desenfoque de 4 px, 240 ms); con «reducir movimiento» solo se funde.
- **Press / Focus:** `scale(0.97)` al presionar en 100 ms y la sombra se pega a la superficie; al soltar vuelve en 160 ms con salida exponencial. Foco con anillo de 2 px separado 2 px, del color `foco`.

### Chips
- **Banda de prueba:** arriba del encabezado en toda vista, fondo `aviso-fondo`, texto `aviso` de 13 px con un triángulo de aviso: «**Entorno de prueba.** Sesión: simulado, pendiente de M1 · Viajes: simulado, pendiente de M6».
- **Etiqueta de lo simulado** (dentro de una pantalla, como «M6: simulado, pendiente de M6»): píldora ámbar con un punto, 12 px.
- **Etiqueta de estado:** píldora de 12 px en la letra del cuerpo, peso 600: verde tenue con texto verde para lo positivo, borde regla con texto suave para lo neutro, rojo tenue para lo bloqueado.
- **Chip de rol:** `acento-tenue` con texto del acento, monoespaciada 600 de 11 px; muestra el valor del rol tal cual.
- **Estado de la cuenta** (Mi perfil): un punto de 10 px en `ok` o `mal` y el texto en la tinta, peso 650: «Cuenta activa» o «Cuenta bloqueada», como la franja de estado de la maqueta. El valor del contrato (`ACTIVO`) queda en el detalle técnico.

### Cards / Containers
- **Hoja:** fondo blanco, borde regla de 1 px, esquinas de 20 px, `sombra-hoja`. Como en la maqueta, el título de sección va arriba separado por una regla; los formularios tienen además un pie gris claro con las acciones, y las listas, una línea entre fila y fila. Las hojas no se anidan.
- **Fila con ícono** (Direcciones, Mis viajes y Calificaciones, como «Tu cuenta» y «Últimos viajes» en la maqueta): a la izquierda, el trazo de la sección del menú en un círculo de 40 px con el acento sobre `acento-tenue`; después los datos y, desde 600 px, las acciones a la derecha. En el teléfono las acciones bajan debajo de los datos. En Mis viajes, «Calificar» va con el relleno del acento, como en la maqueta, y «Calificado» es un enlace de contorno a Calificaciones, sin el puntaje.

### Error de M2
- **Style:** bloque con borde rojo de 1 px sobre `mal-fondo`, título en rojo y las filas tal como vinieron (código, tipo, detalle, instancia, reintentar en, folio). Debajo, «Reintentar» en contorno.

### Bloqueo vigente
- **Style:** caja con fondo `mal-fondo` y borde rojo al 30 %, sin franja lateral gruesa: motivo en negrita, vigencia y quién lo registró debajo.

### Identidad del cliente (operador)
- **Style:** arriba de la ficha del cliente consultado (spec 155), con el ancho de la columna: la etiqueta «Cliente consultado» en mayúsculas chicas, en tinta suave, y debajo nombre y apellido en el tamaño de sección (`--t-seccion`, 700).
- **Nombre largo:** una sola línea, recortada con «…» por CSS (`white-space: nowrap`, `text-overflow: ellipsis`). El texto completo queda en el DOM para los lectores de pantalla. Con 100 + 100 caracteres no desborda a 360 px.
- **Solo nombre y apellido:** nada de teléfono, fecha de nacimiento ni otros datos personales. El encabezado sigue mostrando al operador, no al cliente.
- **Mientras carga:** «Cargando…» con el alto del nombre, para que la ficha no salte. **Si falla:** el UUID en monoespaciada en lugar del nombre, el error de M2 y «Reintentar»; la ficha y los bloqueos se siguen operando.

### Diálogos de confirmación (operador)
Bloquear y levantar pasan por un diálogo modal (`DialogoConfirmar`, un `<dialog>` nativo): hoja con `sombra-flotante`, ancho de hasta 28rem que nunca pasa del ancho de la ventana, velo con desenfoque de 2 px, y entrada desde `scale(0.96)` con un leve desplazamiento. Los botones son de 44 px: «Cancelar» de contorno a la izquierda y la acción de peligro a la derecha, separadas. Escape equivale a «Cancelar».
- **Confirmar el bloqueo:** un resumen en filas (etiqueta en mayúsculas chicas y valor en 600) con el nombre y el apellido **completos**, con salto de línea y sin recortar (el diálogo existe para confirmar que es la persona correcta), el motivo y el fin o «Hasta que se levante». El foco entra en «Cancelar». Mientras espera, «Bloqueando…» y los dos botones deshabilitados.
- **Levantar el bloqueo:** el motivo del bloqueo y el campo «Motivo del levantamiento», que recibe el foco al abrir. Un motivo vacío se marca junto al campo, sin pedir nada. Mientras espera, «Levantando…». Cerrar descarta lo escrito.
- **Errores:** el mensaje de M2 dentro del diálogo, con `role="alert"`. Lo que queda depende del error: «Reintentar» si M2 no respondió o falló, la acción de nuevo si se puede corregir (un `400` al levantar) y solo «Cancelar» cuando repetir no cambia nada. Si el error quita el botón de confirmar o lo deja deshabilitado (la sesión vencida del modo real), el foco pasa a «Cancelar».
- **Fase incierta (bloquear):** si M2 no responde, responde con un `5xx` o la respuesta no se puede leer, el bloqueo pudo quedar guardado. Al cerrar el diálogo, el motivo, el fin y «Bloquear cliente» del formulario quedan **deshabilitados** (no se puede mandar otro cuerpo con la misma clave), aparece el aviso «El bloqueo pudo haberse registrado: reintentá con los mismos datos.» y un «Reintentar» que vuelve a abrir el diálogo con los mismos datos. Un éxito o un `4xx` distinto de `401` y `403` destraba los campos.
- **Foco al cerrar:** va al primero que esté en pantalla y habilitado: el campo con error, el botón que abrió el diálogo, el «Reintentar» del formulario, «Bloquear cliente» y, por último, el título de la sección («Bloquear al cliente» o «Historial de bloqueos»), que lleva `tabIndex={-1}` y siempre lo acepta. Así el foco nunca queda en el cuerpo de la página, ni siquiera cuando la sesión vence y se deshabilitan los botones.
- **Cambios sin guardar:** un motivo escrito en el formulario o en el diálogo de levantar arma el aviso de cambios sin guardar de la spec 119.

### Inputs / Fields
- **Style:** fondo campo, borde `borde-campo` de 1 px, esquinas de 14 px, 44 px de alto y 16 px de letra (sin zoom en el teléfono). Al enfocar, borde del acento y un halo (`anillo`). Una columna en el teléfono y dos desde 600 px.
- **Opciones (casillas y radios):** cajas de 44 px con borde `borde-campo`; la elegida, con borde y fondo del acento.
- **Error:** borde rojo, `aria-invalid` y el mensaje en rojo debajo, asociado con `aria-describedby`.

### Navigation
- **Menú lateral:** la marca es solo texto, «M2» en el acento (800), una línea fina y «Clientes» (650); «TPI 2026 · Grupo 17» va al pie del menú. Grupos por rol con su título chico en mayúsculas; elementos de 44 px. El actual lleva `aria-current="page"` y es una pastilla rosada (`lateral-activo`, con su texto `lateral-activo-texto`, peso 600 y una sombra mínima); el resto cambia solo de fondo (`lateral-hover`) al pasar el puntero.
- **Teléfono:** barra con la marca y el botón «Menú»; el menú aparece con 200 ms de opacidad y 4 px de desplazamiento y empuja la pantalla.
- **Espacio de evaluación** (spec 155, solo en el modo de desarrollo): una sola barra con dos variantes, según la pantalla. `data-espacio="app|evaluacion"` dice cuál se ve.
  - **Acceso:** en la app, «Evaluación» al pie de la barra, sobre el selector de tema, con un ícono de cuatro cuadrados. Lleva a la primera herramienta del rol: no hay pantalla índice. No aparece sin sesión ni en el modo real.
  - **Dentro:** la barra en grafito (`--evaluacion-*`), la etiqueta «Evaluación» en mayúsculas chicas debajo de la marca (en el teléfono, entre la marca y «Menú») y las herramientas del rol: Otro módulo (solo el SERVICIO), Detalle técnico, M6 simulado y Demostración.
  - **Regreso:** «Volver a la app» al pie, con una flecha, lleva al inicio del rol. El SERVICIO no lo tiene, porque no tiene pantallas de app.
  - El menú del teléfono, Escape, el foco y el selector de tema funcionan igual en las dos variantes.
- **Modo real:** sin «Evaluación» ni herramientas en la barra. Otro módulo, M6 simulado y Demostración dan «Acceso no permitido»; Detalle técnico se abre solo por su dirección, sin enlace (spec 083).
- **Saltar al contenido:** primer elemento del orden de foco, visible solo con teclado.

### Entrada y carga (#199)
- **Entrada de pantalla:** al cambiar de ruta, cada parte de la pantalla llega con un fundido y sube 6 px (280 ms, salida exponencial), en cascada: el título, la bajada a los 40 ms y el resto a los 80 ms. También presenta lo que llega al terminar una carga.
- **Listas:** las filas de Direcciones, Mis viajes, Calificaciones, «Últimos viajes», «Tu cuenta», los bloqueos del operador y los clientes recordados aparecen una por una (8 px, 260 ms, 35 ms entre filas y 280 ms como mucho). Se marcan con `data-escalonar` y la regla está en `base.css`.
- **Esperando una carga:** un esqueleto de tres líneas en píldora, del color `regla`, que late suave en opacidad. Aparece recién a los 150 ms, así una carga rápida no parpadea; «Cargando…» queda para el lector de pantalla y `aria-busy` en el contenedor.
- **Reducir movimiento:** todo llega ya en su lugar, sin demoras de cascada.

### Franja técnica
Fija al pie, fondo franja, monoespaciada de 13 px: método, ruta cortada, código en verde o rojo, duración dibujada a escala (barra de 120 px = 1 s) y el folio, con el enlace «Ver pedidos y respuestas». En «Detalle técnico» cada pedido se alinea en columnas (hora, método, ruta, código, duración) con el folio debajo de la ruta.

## Do's and Don'ts

### Do:
- **Do** usar solo las variables de `variables.css`; un valor nuevo se agrega en claro y oscuro y se clasifica en `contraste.test.ts`.
- **Do** avisar en ámbar todo lo que sale de una fuente simulada.
- **Do** mostrar en monoespaciada solo los valores reales de M2 (UUID, método, ruta, código, folio, estados literales).
- **Do** mantener controles de 44×44 px, foco visible y el uso completo con teclado de 360 a 1440 px.
- **Do** limitar el movimiento a respuesta y a llegada: presión, paso del puntero, aparición del menú y de los avisos, entrada de cada pantalla y de las filas de una lista, una sola vez y por debajo de 300 ms.

### Don't:
- **Don't** usar estilos en línea (`style`): la política de seguridad del panel los bloquea y el lint lo prohíbe.
- **Don't** cargar fuentes, imágenes ni scripts de terceros, ni usar `data:`.
- **Don't** usar el acento para decorar ni para lo simulado (va en ámbar).
- **Don't** usar franjas de color gruesas al costado de tarjetas o cajas, degradados de texto ni reflejos animados.
- **Don't** armar las pantallas con filas de tarjetas de cifras ni poner etiquetas sobre los títulos.
