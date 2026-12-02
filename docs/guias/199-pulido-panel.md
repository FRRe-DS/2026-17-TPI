# 199 · Pulido visual del panel: botones en píldora, entrada de pantallas y esqueletos de carga

Issue #199 · rama `fix/199-pulido-panel` · RNF-15 (estados claros de espera, confirmación y error)

## Qué pasaba

El panel (specs 119 y 155) funcionaba y tenía una identidad cuidada, pero se sentía estático para una demo de producto terminado:

- las pantallas aparecían de golpe;
- la carga era una ruedita;
- las listas se pintaban todas a la vez;
- los botones tenían esquinas de 10 px.

Además, en el modo real (Keycloak), si se recargaba la página fuera de Inicio o Mi perfil, el encabezado mostraba el identificador de la sesión en vez del nombre.

## Qué cambió

- **Formas** (`estilos/variables.css`). Hay un token nuevo, `--radio-boton: 999px`. `--radio` pasó de 10 a 14 px y `--radio-hoja`, de 18 a 20 px.
  - **Píldora:** botones, enlaces con forma de botón («Editar», «Calificar», «Volver», la paginación, «Cerrar sesión», «Cancelar»), los elementos del menú, el botón «Menú» del teléfono y el selector de tema.
  - **14 px:** campos, opciones, avisos y bloques.
- **Entrada de pantalla** (`componentes/marco.module.css`). Cada hijo de `<main>` entra con un fundido y sube 6 px, en 280 ms. Va en cascada: el título, la bajada a los 40 ms y el resto a los 80 ms. También presenta lo que llega cuando termina una carga.
- **Listas escalonadas** (`estilos/base.css`). Las listas marcadas con `data-escalonar` aparecen fila por fila: 35 ms entre filas y 280 ms como mucho. Son siete:
  - Inicio: «Últimos viajes» y «Tu cuenta»;
  - Direcciones;
  - Mis viajes;
  - Calificaciones;
  - los clientes recordados de Ingresar;
  - los bloqueos del operador.
- **Esqueleto de carga** (`componentes/estado-pantalla.tsx` y su CSS).
  - Reemplaza la ruedita por tres líneas en píldora que laten suave, solo en opacidad: `DESIGN.md` no permite reflejos animados.
  - Aparece recién a los 150 ms, así una carga rápida no parpadea.
  - «Cargando…» sigue en el DOM, visible solo para el lector de pantalla, y `aria-busy` sigue en el contenedor.
- **Reducir movimiento** (`estilos/base.css`). Además de acortar las duraciones, ahora anula las demoras (`animation-delay: 0ms`). Así nada queda invisible esperando su turno en una cascada.
- **Nombre en el encabezado, modo real** (`pantallas/puerta-perfil.tsx`). La puerta del perfil ya cargaba el perfil propio en cada pantalla; ahora también lo publica en `perfilActual`, como ya hacían Inicio y Mi perfil. No suma pedidos a M2.
- `panel/DESIGN.md`: formas, botones, tarjetas y campos actualizados, una sección «Entrada y carga» y la regla de movimiento ampliada.

## Por qué así

- **Solo CSS donde se pudo.** Los cambios de TSX son tres:
  - el atributo `data-escalonar` en siete listas;
  - el marcado del esqueleto;
  - la publicación del nombre en la puerta.

  No cambian textos, roles, rutas ni flujos, así que las pruebas de navegador, que buscan por rol y por texto, no se tocan.
- **Solo `opacity` y `transform`.** Así las animaciones no recalculan el diseño de la página, y todas duran menos de 300 ms, como pide `DESIGN.md`.
- **La regla de las listas va en `base.css`, global.** Un `@keyframes` dentro de un CSS Module queda con nombre local. Una sola regla global con un atributo sirve para las siete pantallas sin repetirla.
- **El esqueleto tarda 150 ms en aparecer.** Contra M2 local, las cargas tardan entre 15 y 50 ms: mostrarlo enseguida sería un parpadeo, peor que nada.
- **Tarjetas que no se pueden tocar no se elevan.** Las filas de «Tu cuenta», que son enlaces, ya cambian de fondo y mueven la flecha. Elevar una tarjeta que no hace nada al tocarla confunde.
- **El nombre del encabezado en modo de desarrollo no cambia.** Con la sesión simulada no hay puerta, y el plan de la spec 119 decidió que el encabezado no pida nada propio a M2. Ahí el nombre sigue apareciendo al pasar por Inicio o Mi perfil.

## Fuera de alcance

- Cambiar textos, flujos, rutas, colores o la estructura de las pantallas.
- Dependencias nuevas.
- Transiciones entre pantallas con la API de View Transitions: no hace falta para este efecto y no la soportan todos los navegadores.

## Cómo se verifica

```bash
npm test && npm run lint && npm run build
npm run panel:navegador      # 333 pruebas del panel en Chromium
npm run panel:capturas       # desborde, controles chicos y contraste (axe) en 360 a 1440 px, claro y oscuro
npm run front:keycloak       # modo real con Keycloak
npm run front:entrega        # recorrido de entrega completo (spec 120)
node scripts/spec-check.mjs --rama fix/199-pulido-panel --base origin/main
```

A mano, con `docker compose --profile panel up -d --build --wait` y http://localhost:8083:

1. Entrar como cliente nuevo: el título y la bajada entran en cascada.
2. En Mi perfil, «Cargar ejemplo»; después, en Direcciones y Mis viajes, las filas aparecen una por una.
3. Probar los temas claro y oscuro, y un ancho de 390 px: los botones son píldoras y no hay desplazamiento horizontal.
4. Con «reducir movimiento» activado en el sistema, todo aparece ya en su lugar.

Resultado en esta rama: ver «Resultados» abajo.

## Resultados

Antes del cambio, en `main` (`8e2d3dd`): `panel:navegador` 333 de 333 y `front:entrega` 1 de 1.

En esta rama:
- `npm test`: 6531 de 6531. Lint y build, en verde.
- `panel:navegador`: 333 de 333.
- `panel:capturas`: 2 de 2, sin hallazgos de desborde, controles chicos ni contraste. Las 60 capturas de `docs/capturas/` se regeneraron con el diseño nuevo.
- `front:keycloak`: 8 de 8.
- `front:entrega`: 1 de 1.
- `spec-check`: OK.
- A mano, en Chromium a 1440 y 390 px, claro y oscuro: sin desplazamiento horizontal ni errores en la consola. El esqueleto se ve con una respuesta demorada a propósito, y las filas terminan visibles y en su lugar.
