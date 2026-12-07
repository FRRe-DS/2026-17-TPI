# 201 · Una sola columna para todas las pantallas del panel

Issue #201 · rama `fix/201-ancho-pantallas` · RNF-15

## Qué pasaba

Cada pantalla del panel traía su propio ancho máximo, y no todas el mismo:

- **Estado de cuenta**, **Otro módulo** y la ficha y la identidad del cliente en **Operador** tenían un tope de 48rem; el resto del Operador, de 56rem. A 1280 px quedaban más angostas que las demás, con unos 180 px vacíos a la derecha, y en el Operador la ficha no se alineaba con las tarjetas de arriba y de abajo.
- Las otras pantallas llegaban hasta 72rem, pero pegadas a la izquierda. En un monitor o un proyector de 1920 px quedaban unos 440 px libres a la derecha.

## Qué cambió

- **Un token para el ancho** (`estilos/variables.css`): `--ancho-pantalla: 72rem`.
- **La columna la pone el marco** (`componentes/marco.module.css`). Desde 960 px, el relleno lateral de `<main>` es `max(40px, (100% - --ancho-pantalla) / 2)`:
  - mientras el espacio a la derecha del menú no supera la columna, los márgenes siguen siendo de 40 px, como antes;
  - cuando sobra lugar, el margen crece igual de los dos lados y la columna queda centrada.
- **Sin topes por pantalla.** Se sacaron los `max-width: 72rem` de doce hojas de estilo: ahora sobran, porque la columna ya mide eso. También se sacaron los topes angostos:
  - `componentes/ficha-de-cuenta.module.css` (48rem);
  - `componentes/identidad-del-cliente.module.css` (48rem);
  - `pantallas/operador.module.css` (56rem);
  - `pantallas/otro-modulo.module.css` (48rem).
- **Lo que no cambió:** los topes en caracteres de los párrafos sueltos (bajadas, notas, introducciones; 60 a 64 `ch`), la pantalla de ingreso, la invitación de Inicio sin perfil, el encabezado y la franja técnica.
- `panel/DESIGN.md`: la regla de anchos de la sección «Layout» y la de la identidad del cliente consultado.
- `docs/capturas/`: el juego de 360 y 1280 px, regenerado.

## Por qué así

- **El ancho en un solo lugar.** Con el tope repetido en cada pantalla, cada una podía quedar distinta, y eso fue lo que pasó. Ahora una pantalla nueva entra en la columna sin hacer nada.
- **Centrar, no estirar.** Estirar las pantallas a todo el ancho dejaría, a 1920 px, campos de 700 px y renglones de más de 150 caracteres, que se leen mal. La columna de 72rem (1152 px) ya era la de las listas y los formularios; centrarla reparte el espacio que sobra.
- **Un relleno con `max()`, sin envolver el contenido.** Agregar un `<div>` dentro de `<main>` habría cambiado la entrada en cascada de la #199, que anima los hijos directos de `<main>`. El relleno no toca el DOM.
- **Las fichas de pocos datos llenan la columna.** El motivo del tope de 48rem era que el estado y los bloqueos se leyeran juntos. A 72rem se siguen leyendo juntos, y la pantalla queda alineada con las demás.

## Fuera de alcance

- Cambiar textos, flujos, rutas, colores o la estructura de las pantallas.
- Centrar también el encabezado y la franja técnica: son barras de lado a lado, como en la mayoría de los paneles.

## Cómo se verifica

```bash
npm test && npm run lint
npm run panel:capturas
```

`panel:capturas` saca las 15 pantallas en 360, 768, 1280 y 1440 px y en los dos temas, y mide cada una (axe, contraste, desborde y controles de 44 px). Resultado: 120 capturas, sin hallazgos.

Medido a mano con el panel de desarrollo (`npm run panel`), a 1920 px el contenido mide 1152 px, con 260 px a cada lado, y no hay desplazamiento horizontal. A 1500 px los márgenes son de 50 px; a 1440 px y menos, de 40 px, como antes.
