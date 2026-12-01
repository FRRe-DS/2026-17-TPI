# 183 · La espera de las capturas sin tope silencioso

Issue #183 · rama `fix/183-animacion-detalle-tecnico` · RNF-15 (movimiento acotado a respuesta)

## Qué pasaba

`asentar` (`pruebas/capturas/capturar.ts`) espera que terminen las animaciones antes de cada captura y de cada medición de axe. En la T5 de la spec 120 se colgó en Detalle técnico, en oscuro a 768 px: una animación finita (con `endTime` finito) no resolvía nunca su `finished`. Se esquivó con un tope de 2 s, que cortaba la espera sin decir qué animación era ni que se había cortado.

## Qué se encontró

No se pudo reproducir. Se probó en siete corridas, con un registro temporal de cada animación finita que no terminaba (tipo, nombre, estado, elemento, tema y ancho):

| Corrida | Veces | Animaciones sin terminar |
|---|---|---|
| `app.test.ts`, código actual | 1 | ninguna en 88 capturas |
| `evaluacion.test.ts`, código actual | 4 | ninguna |
| `evaluacion.test.ts`, con la secuencia de la T5 (`fullPage: true`, sin la ventana al alto de la página) | 1 | ninguna |
| `evaluacion.test.ts`, en un worktree del commit de la T5 (`f0c4d9e`), con el panel de ese momento | 1 | ninguna |

En el CSS del panel no hay `animation-play-state`, ni `.pause()`, ni animaciones creadas por código. La finita más larga dura unos 400 ms (`trazar`, en `aviso.module.css`); los giros de 650 y 700 ms son infinitos.

La causa más probable sigue siendo la del issue: una animación que quedó pausada. Una animación finita pausada no avanza sola, así que su `finished` no llega nunca. Esperar todas las finitas, como hacía `asentar`, se cuelga en ese caso.

## Qué cambió

- `pruebas/capturas/capturar.ts`: `asentar(pagina, topeMs = TOPE_ASENTAR_MS)`, ahora exportada.
  - Espera solo las animaciones finitas **que corren** (`playState === 'running'`). Las pausadas no avanzan solas y no cambian el cuadro. Una que todavía no arrancó (inicio pendiente) figura como `running` y sí se espera; si nunca arrancara, fallaría al llegar al tope. La captura las fija igual con `animations: 'disabled'`.
  - Vuelve a mirar cuando termina la tanda o a los 100 ms, lo que llegue primero: una animación que se pausa a mitad de la espera deja de correr y no se espera más (revisión de #192). Después de cada vuelta deja pasar dos cuadros, porque una transición que termina puede disparar otra.
  - `TOPE_ASENTAR_MS` = 5 s, más de diez veces la animación finita más larga del panel. Si al llegar al tope algo sigue corriendo, falla con el nombre de la animación (o la propiedad de la transición) y su elemento (con el pseudoelemento, si es de un `::before` o `::after`), por ejemplo `mover en DIV#caja.caja`. Antes, el tope de 2 s cortaba la espera y la corrida seguía como si nada.
- `pruebas/panel/navegador/asentar.test.ts`, nuevo: cinco casos en Chrome real, sobre páginas armadas a mano.
  1. Espera una animación finita que corre.
  2. Espera la transición que arranca cuando termina otra.
  3. No espera una animación pausada.
  4. No espera un indicador infinito.
  5. Falla, nombrando la animación, si una corre más del tope.
  6. Deja de esperar enseguida una animación que se pausa a mitad de la espera (revisión de #192).

  Con el `asentar` anterior fallaban tres: la transición encadenada no se esperaba, la pausada tardaba los 2 s del tope y la larga se cortaba sin error.

## Por qué así

- **Arreglar la espera y no el panel.** Sin reproducirlo no hay una animación para corregir. La espera nueva no se cuelga con una animación pausada, que es el caso que describe el issue, y si vuelve a aparecer algo que no termina, la corrida dice qué es y dónde.
- **Un tope que falla en vez de uno que corta.** Una animación que corre más de 5 s en este panel es un error. Que falle con su nombre es lo que pedía el issue («identificar qué animación es»), y no deja capturas sacadas a mitad de una transición.
- **`specs/120-entrega-frontend/guia.md`** sigue describiendo el tope de 2 s de la T5. No se toca desde una rama `fix/`: es la historia de esa tarea, y esta guía es la que vale desde ahora.

## Cómo se verifica

```bash
npx vitest run --project navegador pruebas/panel/navegador/asentar.test.ts
npm run panel:capturas      # levanta m2-capturas; copia 60 capturas a docs/capturas/ (restaurarlas si no se quiere cambiarlas)
npm test && npm run lint && npm run build && npm run panel:navegador
```

Resultado en esta rama:

- `asentar.test.ts`: 6 de 6.
- `panel:capturas`: 2 pruebas, 113 s, «120 capturas, 0 con algún hallazgo de medición», sin colgarse ni fallar (con el tope de 2 s tardaba 112 s).
- `npm test`: 6459 de 6459.
- `panel:navegador`: 332 de 332.
- Lint y build, en verde.
