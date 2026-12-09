# 203 · La auditoría de `main` reconoce a los dos suplentes

Issue #203 · rama `fix/203-auditoria-aprobadores`

## Qué pasaba

En cada push a `main`, el trabajo `auditoria-main` de `.github/workflows/ci.yml` comprueba que el cambio llegó por una PR aprobada por alguien de su lista `APROBADORES`. La lista tenía solo a `sandobaitt` y `agustinpagno`.

La #164 (PR #165) sumó a @Emilicake como suplente en `CODEOWNERS`, `AGENTS.md` y `MANUAL.md`, pero no en esa lista. Desde entonces, cada merge aprobado solo por ella dejó `main` en rojo, aunque el ruleset de `main` lo hubiera aceptado. Fueron 14 corridas, de la #165 a la #202. En todas, `auditoria-main` fue el único trabajo que falló, y todas eran PR aprobadas solo por Emilicake.

## Qué cambió

- `.github/workflows/ci.yml`: `APROBADORES` suma a `Emilicake`, con un comentario que la ata a `.github/CODEOWNERS`.

Nada cambia en `src/`, `panel/`, `contrato/`, `pruebas/` ni en las specs.

## Por qué así

- **La lista tiene que coincidir con `CODEOWNERS`.** El ruleset de `main` acepta la aprobación de cualquier dueño del código. Si la auditoría exige menos personas, marca en rojo un merge que la regla dejó pasar con razón.
- **Una línea y no leer `CODEOWNERS` desde el trabajo.** Leerlo evitaría la doble lista, pero obliga a sumar un checkout o una consulta más y a interpretar el formato del archivo. Para tres nombres no vale la pena; el comentario avisa que hay que cambiar las dos.

## Fuera de alcance

- Las 14 corridas viejas siguen en rojo en el historial: la auditoría corre sobre cada push y no se vuelve a evaluar. La primera en verde va a ser la del merge de esta PR, que ya corre con el archivo nuevo.

## Cómo se verifica

El script del paso se sacó del YAML y se corrió contra la API real de GitHub:

```bash
node -e "const Y=require('yaml'),fs=require('fs'); fs.writeFileSync('/tmp/auditoria.sh', Y.parse(fs.readFileSync('.github/workflows/ci.yml','utf8')).jobs['auditoria-main'].steps[0].run)"
SHA=$(git rev-parse 7408f31) REPO=FRRe-DS/2026-17-TPI APROBADORES="sandobaitt agustinpagno Emilicake" GH_TOKEN=$(gh auth token) bash /tmp/auditoria.sh
```

| Merge | Aprobó | Lista vieja | Lista nueva |
|---|---|---|---|
| `7408f31` (#202) | Emilicake | salida 1: «mergeado sin aprobación» | salida 0: «aprobado por Emilicake» |
| `e1fd9cd` (#200) | agustinpagno | — | salida 0: «aprobado por agustinpagno» |

Resultado en esta rama:
- `npm test`: 6531 de 6531.
- `node scripts/spec-check.mjs --rama fix/203-auditoria-aprobadores --base origin/main`: OK (19 specs).
