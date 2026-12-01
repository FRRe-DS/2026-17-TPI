# ADR 080 — M2 valida tokens de Keycloak con clave pública

Fecha: 2026-11-07 · Estado: aceptada
Issue: #80 · Reemplaza a: ADR 009

## Contexto
El ADR 009 propuso al consorcio un JWT HS256 con una clave compartida, y dejó la migración a clave pública para cuando existiera M1. Ese ADR anota el riesgo: quien tiene la clave puede firmar cualquier token con cualquier rol, así que RF-1.4 («sin compartir contraseñas ni datos internos») no se cumple del todo.

M1 no tiene grupo asignado. En clase, la cátedra dijo que Keycloak es opcional y cómo se usa: el backend baja la clave pública (JWKS) al arrancar, comprueba la firma y mira el campo `scope` en cada operación. Para la entrega final pide cinco piezas: Keycloak, su base, el backend, su base y el frontend. El grupo decidió implementarlo el 2026-11-07.

La cátedra publicó su realm en `FRRe-DS/2026-TPI/keycloak` (commit `6dfdd40`, Keycloak 23.0.6) y agregó scopes al contrato de M2 (commit `360caad`). Se levantó ese realm y se pidieron tokens reales. Con lo que emite hoy, ningún token pasaría las reglas de M2:
- No trae `aud`.
- El `scope` de todos los grupos es `conductores:read conductores:write`. `clientes:read` y `clientes:write` están definidos, pero ningún cliente los tiene asignados: pedir `clientes:read` da `invalid_scope`.
- Los roles son `clientes-be`, `solicitud-be` y similares: no hay `CLIENTE`, `OPERADOR` ni `SERVICIO`.
- Solo tiene las cuentas de servicio de cada grupo y un `test-user` sin esos roles: no hay usuarios de cliente ni de operador.

El grupo le preguntó al Grupo 1 sobre roles y scopes, y le avisó lo encontrado en el realm (FRRe-DS/2026-01-TPI#7). El Grupo 1 contestó el 2026-11-07: acepta que rol y scope vayan en el mismo renglón de `security`, el profesor confirmó que `cleintes` fue un error y que los scopes los definen los dos grupos, y se propuso un solo PR a la cátedra. También propuso un scope propio para el estado de cuenta y un cliente público con PKCE para el frontend, que este ADR adopta (actualizado por el `sdd-change` de la spec 080).

## Decisión
- **Keycloak hace de M1 para M2.** M2 valida localmente, con la clave pública, sin llamar a Keycloak en cada solicitud.
- **Dos modos, uno por vez, por configuración** (`M2_MODO_TOKENS`). `jwks` acepta solo RS256 de las claves de `M2_URL_JWKS`. `hs256` queda como modo de desarrollo y es el valor por defecto, y en él sigue valiendo el formato del ADR 009: las pruebas, la demo y el panel no cambian.
- **Rol y scope se exigen juntos en modo `jwks`.** El rol dice quién sos, y de ahí sale «un cliente solo ve lo suyo»; el scope dice qué puede hacer ese token. Los scopes se leen del contrato (#79). Por eso #79 tiene que escribirlos en el mismo renglón de `security`: en OpenAPI, dos renglones son alternativas («rol o scope»), y con eso un token con solo `clientes:write` podría escribir el perfil de cualquier cliente. Si el contrato final dejara dos renglones, M2 seguiría pidiendo los dos, pero contradiría al contrato, y se para a decidirlo. Acordado con el Grupo 1.
- **Scopes de M2:** `clientes:read` para las lecturas, `clientes:write` para las escrituras, incluidas las de bloqueos, que siguen siendo solo de OPERADOR, y `clientes.estado:read` solo para `obtenerEstadoCuenta`. Las cuentas de servicio de M5 y M9 obtienen solo este último: leen si un cliente está bloqueado y nada más de M2.
- **Si Keycloak no responde, M2 sigue andando.** Arranca igual, atiende los tokens cuya clave ya tiene y responde `503` con `Retry-After` a los que no puede comprobar. Un token inválido sigue siendo `401`. Las claves guardadas no vencen por tiempo: se renuevan cuando aparece un `kid` desconocido, como mucho una vez cada 30 s.
- **Realm de desarrollo propio, derivado del de la cátedra.** Mismo nombre y mismos clientes `grupo-NN`; suma roles de M2, audiencia `m2-clientes`, los scopes en los clientes de M5 y M9, usuarios de ejemplo, un cliente `m2-desarrollo` para pedir tokens de persona en las pruebas y un cliente público `m2-front` para el frontend, solo con código de autorización y PKCE `S256`. El `sub` del usuario sigue siendo el `clienteId`, sin tablas nuevas.
- **Keycloak 26.8.2 con su propia base PostgreSQL**, en el perfil de compose `keycloak`. El emisor se fija en Keycloak (`KC_HOSTNAME`) y M2 baja las claves por la red de compose, con otra URL.

## Alternativas descartadas
- **Usar el realm de la cátedra tal como está:** ningún token pasa, y no hay usuarios de cliente ni de operador. Adaptar M2 a esos tokens dejaría la validación sin audiencia ni roles de persona.
- **Aceptar los dos modos a la vez:** mantiene abierta la clave compartida, que es lo que se quiere cerrar, y da lugar a confusiones de algoritmo.
- **Solo scopes, sin roles:** un cliente y un operador serían iguales, y «un cliente solo ve lo suyo» se pierde.
- **No arrancar sin Keycloak:** un corte de Keycloak tumbaría a M2 entero, incluida su salud, contra RNF-13.
- **Preguntarle a Keycloak por cada token (introspección):** ya descartada en el ADR 009, por la latencia y el acoplamiento.
- **`clientes:read` para M5 y M9:** les daría perfiles, direcciones e historial, que no necesitan.
- **Un scope propio para los bloqueos (`clientes.bloqueos:write`):** el rol OPERADOR ya los restringe, y obligaría a pedir otro scope en cada token de operador sin cerrar nada más.
- **Un solo cliente de persona con los dos flujos:** el frontend aceptaría usuario y contraseña directos.
- **Keycloak 23.0.6, como la cátedra:** versión de principios de 2024; una spec de seguridad no debería partir de ahí.

## Consecuencias
- El riesgo del ADR 009 se cierra para lo que entra a M2 en modo `jwks`: nadie puede atribuirse un rol sin pasar por Keycloak.
- **Deuda: el token de M2 hacia M6 sigue firmado con `M2_CLAVE_TOKENS`,** que por eso sigue siendo obligatoria en los dos modos. El M6 real no valida firmas todavía (spec 081), y pedirlo a Keycloak haría que el historial dependa de Keycloak. Se revisa cuando M6 valide tokens.
- **Deuda: el panel firma HS256,** así que funciona solo con M2 en modo `hs256` hasta la spec de inicio de sesión real (#83). Las cinco piezas se levantan, pero el frontend todavía no entra con Keycloak. El realm ya trae `m2-front`, el cliente que va a usar esa spec.
- Un token de persona que lea el estado de cuenta tiene que pedir `clientes.estado:read` además de `clientes:read`, porque el scope va en el mismo renglón que los tres roles de la operación.
- Una clave retirada de Keycloak se sigue aceptando hasta que M2 vea un `kid` nuevo o se reinicie: es el costo de seguir atendiendo con Keycloak caído.
- Durante un corte, pasados 30 s desde la última obtención de claves, un token con un `kid` inventado hace que M2 vuelva a llamar a Keycloak y responda `503`. Alguien sin credenciales puede sumarle carga a un Keycloak que se está recuperando. Se acepta para TP2, sin lógica adicional.
- Si otro módulo prueba M2 con el realm de la cátedra tal como está, recibe `401`. Por decisión de @sandobaitt, por ahora no se le consulta a la cátedra si lo va a corregir.
- `contrato/dependencias/m1.yml`, `dependencias/README.md` y los textos de `ServicioNoDisponible`, `SinPermiso` y el `503` de dependencia describían una propuesta anterior. Se actualizaron en el PR #95 (ADR 079), con los scopes en el contrato.
- El realm de desarrollo trae los secretos de los 16 clientes `grupo-NN`, copiados del realm de la cátedra (RNF-06.8, RNF-19). Ya son públicos en el repositorio de la cátedra, así que este repositorio no expone nada nuevo, y solo sirven para el Keycloak de desarrollo. Si aparece un Keycloak compartido que use esos clientes, se cambian en nuestro realm y no se copian los nuevos.
- Si el Grupo 1 o la cátedra deciden otra cosa sobre roles y scopes, el cambio va por `sdd-change` de la spec 080.

## Actualización 2026-11-30 (#173)
El 2026-11-30 el consorcio acordó un solo Keycloak para todos los módulos: el realm de [lucasbarbagallo/2026-TPI-M1](https://github.com/lucasbarbagallo/2026-TPI-M1) (`keycloak/realm-config/ds-2026-realm.json`) y la imagen `ghcr.io/lucasbarbagallo/2026-tpi-m1/keycloak:latest`, que se vuelve a publicar con cada cambio del realm. Cada módulo suma ahí lo que necesita. Para integrar, todos validan contra una misma instancia, porque cada copia genera sus propias claves de firma.

Lo que este ADR agregó al realm de la cátedra se sumó al compartido en lucasbarbagallo/2026-TPI-M1#2, mergeada el 2026-11-30:
- los roles;
- los scopes `m2-token`, `clientes.estado:read` y `basic`;
- los scopes y el rol `SERVICIO` en los clientes de M5 y M9;
- los clientes `m2-front` y `m2-desarrollo`;
- los usuarios de ejemplo.

Los 16 clientes `grupo-NN` conservan sus secretos, así que no hubo que cambiar los nuestros.

Qué cambia de la decisión:
- **Realm de referencia.** Para integrar con otros módulos, la referencia pasa a ser el realm compartido. El de `keycloak/` queda para el compose y las pruebas de este repositorio, y no se borra porque `keycloak:test`, `front:keycloak` e `integracion:m6` lo levantan solos, sin depender de otro repositorio.
- **Un cambio en lo que M2 necesita del realm va a los dos lados:** una PR al realm compartido y el cambio en `keycloak/`, por `sdd-change` de la spec 080 como antes.
- **Versión de Keycloak.** El compartido usa Keycloak 23.0.6; el de este repositorio sigue en 26.8.2. M2 no depende de la versión: valida RS256 con las claves públicas. Se probó con esa imagen:
  - el realm importa sin errores;
  - el verificador de M2 acepta los tokens de `grupo-13`, `cliente1`, `operador1` y `cliente-operador1`;
  - `m2-front` acepta el pedido de autorización con PKCE.

  En Keycloak 23 el scope `basic` se importa, pero no hace falta, porque esa versión siempre pone el `sub`.
- **El emisor depende de cómo se levante la instancia.** La imagen trae `KC_HOSTNAME_STRICT=false` y no fija `KC_HOSTNAME`, así que el `iss` de cada token es la dirección con la que se llamó a Keycloak: un módulo que lo llame por la red interna recibe otro emisor, y M2 responde `401`. Con `KC_HOSTNAME` y `KC_HOSTNAME_PORT` definidos, el `iss` es siempre la dirección pública, y las claves se pueden seguir bajando por la red interna. Probado el 2026-11-30.

Qué deja de valer de las consecuencias de arriba:
- **El `401` a otros módulos.** Ya no lo reciben: con el realm compartido, M5 y M9 tienen el scope y el rol para consultar el estado de cuenta.
- **Los secretos.** Siguen siendo los de prueba de la cátedra y solo sirven para desarrollo. Si la instancia de la exposición usa otros, el de `grupo-17` va en `M2_SECRETO_SERVICIO`, en el entorno, y no en el repositorio.

Queda abierto, para el consorcio:
- quién hospeda la instancia única para la exposición;
- si el despliegue en Azure (#161) deja su propio Keycloak y apunta a esa instancia.
