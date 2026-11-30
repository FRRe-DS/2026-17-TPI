---
version: 1
slug: "cliente-app-real"
primary_target: "cliente/src/app-real.tsx"
related_targets: ["cliente/src/pantallas/ingresar-real.tsx", "cliente/src/pantallas/completar-perfil.tsx", "cliente/src/pantallas/inicio.tsx", "cliente/src/pantallas/perfil.tsx", "cliente/src/pantallas/direcciones.tsx", "cliente/src/pantallas/preferencias.tsx", "cliente/src/pantallas/historial.tsx", "cliente/src/pantallas/calificar.tsx", "cliente/src/pantallas/calificaciones.tsx", "cliente/src/pantallas/estado-cuenta.tsx"]
---

## Scope

The client app in real mode (Keycloak, spec 083) and the same screens in development mode: ingresar, completar perfil, inicio, perfil, direcciones, preferencias, historial, calificar, calificaciones and estado de cuenta (specs 071, 083 and 119). Mode: Operate. Audience: a client of the urban mobility platform, and the TPI evaluator walking the same path (spec 120, `docs/guia-de-uso.md`). Job: complete the profile on first login, then keep profile, addresses and preferences up to date, see trips (from M6, through M2), rate a completed trip once, and read the account state. Constraints: strict CSP (no inline style, no data:, no third-party assets), own CSS (globals + CSS Modules), Inter served by the panel, light and dark, 360 to 1440 px, 44 px controls, 4.5:1 text contrast, contract maximum lengths never break the layout. Tokens never reach the page: only the opaque `m2_sesion` cookie.

## Direction contract

THESIS: «Bordó y marfil» (spec 119, the mockup agreed in PR #118). Near-white working sheets on an ivory ground, a burgundy sidebar, one burgundy accent for what you touch or what is selected. It replaces «Verde ciudad». It refuses the KPI-tile dashboard and the generic admin template.

OWN-WORLD: as in `panel/DESIGN.md`: ivory ground (#f7f2ea), sheets (#fffdf9) with a soft layered shadow and 18 px corners, burgundy ink (#2a1418), burgundy sidebar (#5c1a2b) with the current section as a pink pill (#f2d4cc), burgundy accent (#7a1f35; #f0a7b4 at night) on the primary button, selected options, links and focus; 10 px controls; amber only for what is simulated; mono only for real M2 values; the technical strip at the foot.

STORY: the client logs in with Keycloak, completes their profile if it is the first time, lands on Inicio («Hola, …», account state, last trips, shortcuts) and finishes each task with a visible state: waiting, success, error and how to continue. A recoverable failure never loses what was typed: an expired session keeps the form on screen with «Copiar datos», M2 or M6 down offers «Reintentar» with its `Retry-After`, and leaving a dirty form asks first.

FIRST VIEWPORT: 248 px burgundy sidebar (text brand «M2 | Clientes», sections with stroke icons, current section as a pink pill, theme selector and «TPI 2026 · Grupo 17» at the foot); a 36 px amber test-environment band, then a 64 px session row with the client's initials and name, the space selector when the identity also has OPERADOR, and «Cerrar sesión»; a 28 px title with its lead, then the sheets; 56 px technical strip at the foot. Below 960 px the sidebar becomes a top bar with «Menú».

FINISH: verified by spec 120: the end-to-end walk (`npm run front:entrega`), the measured captures of every screen at 4 widths and 2 themes (`npm run panel:capturas`, 360 and 1280 committed in `docs/capturas/`) and the per-screen review in `specs/120-entrega-frontend/guia.md`.

## Unresolved

- On a login that falls into «Identidad no disponible», the requested screen is lost (spec 120, T6: issue to open).
