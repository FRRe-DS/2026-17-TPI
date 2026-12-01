---
version: 1
slug: "operador"
primary_target: "cliente/src/pantallas/operador.tsx"
related_targets: ["cliente/src/componentes/identidad-del-cliente.tsx", "cliente/src/componentes/dialogo-confirmar.tsx", "cliente/src/componentes/ficha-de-cuenta.tsx"]
---

## Scope

«Operador: bloqueos» (specs 071 and 155): look up a client by UUID, see who it is, their account state and block history, block them and lift a block. Mode: Operate. Audience: a platform operator, in real mode with Keycloak or with a simulated identity in development mode; an identity with CLIENTE and OPERADOR switches space from the header. Constraints: the same as the client app, plus: only name and surname of the looked-up client (no phone, birth date or other personal data), the looked-up UUID never goes in the URL, and every block or lift goes through a confirmation dialog.

## Direction contract

THESIS: the operator works in the same app as the client, not in an evaluation tool: same burgundy sidebar, same ivory sheets, same accent. Its identity is the looked-up client's name above their record and a destructive action that always stops to confirm.

OWN-WORLD: as in `panel/DESIGN.md`. «Cliente consultado» in small caps over the name and surname at section size, cut with an ellipsis on one line (the full text stays in the DOM); the account record up to 48rem and the screen up to 56rem; danger buttons outlined in red that fill from the left on hover; a native `<dialog>` with `sombra-flotante`, up to 28rem, «Cancelar» outlined left and the danger action right.

STORY: the operator pastes a UUID and «Buscar»; the name appears above the record (or the UUID in mono, the M2 error and «Reintentar» if it fails, while the record keeps working). To block: motive, optional end, «Bloquear cliente», and the dialog shows the full name, the motive and the end before «Bloquear». To lift: «Levantar» on the row, the motive of the lift in the dialog, «Levantar». If M2 does not confirm a block, the fields lock, «El bloqueo pudo haberse registrado: reintentá con los mismos datos.» appears and «Reintentar» resends with the same idempotency key, so there are never two blocks.

FIRST VIEWPORT: the client app frame (sidebar, band, session row); title «Operador: bloqueos»; the lookup sheet; then the client identity, the account record, «Bloquear al cliente» and «Historial de bloqueos».

FINISH: covered by `pruebas/front-keycloak/operador.test.ts`, the between-roles walk of `npm run front:entrega` (operador1 blocks and lifts cliente2) and the captures `docs/capturas/operador-*.png` with the 500-character motive.

## Unresolved

None.
