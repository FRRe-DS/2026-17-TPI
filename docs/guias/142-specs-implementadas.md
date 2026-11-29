# 142 · La 081, la 071 y la 107 vuelven a «implementada»

Issue #142 · rama `fix/142-specs-implementadas`

## Qué pasaba
`spec-check` exige `Estado: aprobada` en toda rama `spec/`. Las PR que corrigieron solo texto de specs ya implementadas las dejaron en «aprobada», aunque el código ya cumplía:
- **081:** #140 reemplaza RNF-07.11 por RNF-07.15 de la spec 125.
- **071:** #145 alinea la T7 con las rutas (`/trips`) y el error (`Problem`) de `m6.yml`.
- **107:** #143 renumera sus ID (+3) para no repetir los de la 071. El código usa los nuevos desde #144.

## Qué cambió
`specs/081-integracion-m6-real/spec.md`, `specs/071-front-m2/spec.md` y `specs/107-redis-estado-cuenta/spec.md`: `Estado: implementada`. Nada cambia en `src/`, `contrato/` ni `pruebas/`.

## Por qué así
- **Por qué solo tres de las cinco del issue:** la 007 y la 008 tienen una tarea nueva por #152 (T18 y T13). Las dos pasan a «implementada» en su propia PR de implementación, en el commit de validación (`NNN/V`), como pide el flujo SDD: la 007 en #157 y la 008 en la que traiga su T13. Si se cambiaran acá, quedarían «implementadas» con una tarea pendiente.
- **Comprobado antes de cambiar el estado:**
  - Las tres specs tienen todas sus tareas marcadas y ningún `[NECESITA ACLARACIÓN]`.
  - `pruebas/panel/unitarias/m6-simulado.test.ts` valida `Trip`, `TripSummaryPage` y `Problem` contra `contrato/dependencias/m6.yml`, que es lo que pide la T7 de la 071 tal como quedó.
  - Los `RF-2.6.5` a `RF-2.6.7` que siguen en `pruebas/panel/` son los de la 071, no de la 107.

## Cómo se verifica
- `node scripts/spec-check.mjs` y `npm test` en verde.
- `grep -m1 '^Estado:' specs/{081,071,107}-*/spec.md` da `implementada` en las tres.
