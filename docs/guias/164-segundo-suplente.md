# 164 · Segundo suplente del integrador

Issue #164 · rama `fix/164-segundo-suplente`

## Qué pasaba
Las PR del integrador solo las podía aprobar un suplente, @agustinpagno. La regla de `main` pide la aprobación de un dueño del código, y en `CODEOWNERS` figuraban solo el integrador y él. Cuando Agustín no estaba, las PR del integrador quedaban trabadas, aunque tuvieran los checks en verde.

## Qué cambió
- `.github/CODEOWNERS`: suma a @Emilicake como dueño del código, así su aprobación cuenta para la regla de `main`.
- `AGENTS.md` y `MANUAL.md`: las PR del integrador las aprueba uno de los suplentes, @agustinpagno o @Emilicake.

Nada cambia en `src/`, `contrato/`, `pruebas/` ni en las specs.

## Por qué así
- **`CODEOWNERS` y no solo el permiso de escritura:** Emiliano ya tenía permiso de escritura, pero la regla de `main` exige que apruebe un dueño del código. Sin estar en `CODEOWNERS`, su aprobación no destrababa el merge.
- **La restricción a las PR del integrador queda escrita:** GitHub no deja limitar a un dueño del código a las PR de una persona. Los tres pueden aprobar cualquier PR, así que `MANUAL.md` deja escrito que los suplentes solo aprueban las del integrador.

## Cómo se verifica
- En la próxima PR del integrador, la aprobación de @Emilicake marca el requisito de dueño del código como cumplido y habilita el merge.
- `npm test` y `node scripts/spec-check.mjs` en verde.
