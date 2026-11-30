---
version: 1
slug: "evaluacion"
primary_target: "cliente/src/app.tsx"
related_targets: ["cliente/src/pantallas/detalle-tecnico.tsx", "cliente/src/pantallas/otro-modulo.tsx", "cliente/src/pantallas/m6-simulado.tsx", "cliente/src/pantallas/demostracion.tsx", "cliente/src/componentes/menu-lateral.tsx", "cliente/src/componentes/franja-tecnica.tsx"]
---

## Scope

The evaluation space of development mode (specs 071, 072 and 155): Detalle técnico, Otro módulo (only for the SERVICIO identity), M6 simulado and Demostración, plus the technical strip that every screen carries. Mode: Operate. Audience: the TPI evaluator and the group, beside the terminal and M2's logs. Job: see what M2 did and why: each request with its `curl`, the account state as M5 and M9 read it, M6 normal, slow or down, and the API cases and data-integrity tests. Constraints: the same as the client app; it exists only in development mode (`npm run panel`), never in real mode or in Azure, where those routes answer «Acceso no permitido» and Detalle técnico opens only by its address.

## Direction contract

THESIS: the same sheets and controls as the app, with the sidebar switched to graphite, so an evaluation tool is never mistaken for something a client would use. The `X-Request-Id` folio is the bridge between every screen and M2's logs.

OWN-WORLD: as in `panel/DESIGN.md`: the sidebar redefines each `--lateral-*` with its `--evaluacion-*` (graphite #2d3035, current tool as a light-grey pill #dde0e4), the label «Evaluación» in small caps under the brand, «Volver a la app» at the foot (except for SERVICIO, which has no app). Mono for method, path, status, duration and folio; requests aligned in columns in Detalle técnico; the near-black technical strip with the duration drawn to scale (120 px = 1 s).

STORY: from any app screen, «Evaluación» at the foot of the sidebar opens the first tool of the role; the evaluator changes the M6 scenario, repeats the client's task and reads the effect in the strip and in Detalle técnico, then «Volver a la app».

FIRST VIEWPORT: graphite sidebar with the tools of the role; the amber test-environment band and the session row; the tool's title and its sheets; the technical strip at the foot.

FINISH: covered by the 155 browser tests (`npm run panel:navegador`) and the captures `docs/capturas/{detalle-tecnico,otro-modulo,m6-simulado,demostracion}-*.png` (spec 120, T5).

## Unresolved

- In dark theme at 768 px, Detalle técnico has a finite animation that never finishes; the capture run caps its wait at 2 s (spec 120, T6: issue to open).
