# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Pesan lo mismo dos públicos (decisión de Lautaro, 2026-10-27):

- **Cliente de prueba**: entra al panel como un cliente de la plataforma de movilidad urbana del TPI y gestiona su perfil, sus direcciones frecuentes, sus preferencias, su historial de viajes, sus calificaciones al conductor y su estado de cuenta.
- **Evaluador o integrante del grupo** (la cátedra en la demo): recorre todo lo anterior, cambia de rol (OPERADOR, SERVICIO, CONDUCTOR), cambia lo que responde el M6 simulado y mira cada pedido y respuesta para encontrarlos en los logs de M2.

Además del cliente, la app tiene un rol de trabajo:

- **Operador** (spec 155): busca un cliente por su UUID, revisa su estado de cuenta y sus bloqueos, y bloquea o levanta, siempre confirmando en un diálogo. Trabaja en la misma app que el cliente, con la misma identidad bordó y marfil: es una tarea más de la plataforma, no una herramienta de evaluación.

En el modo de desarrollo la misma persona cambia de identidad simulada (CLIENTE, OPERADOR, SERVICIO, CONDUCTOR); el SERVICIO, que representa a otro módulo que consulta el estado de cuenta, solo tiene el espacio de evaluación.

## Product Purpose

«M2 · Clientes» es la interfaz web del módulo M2 (clientes) del TPI Desarrollo de Software 2026, Grupo 17. Hoy M2 solo se usa con `curl` y tokens firmados a mano; el panel deja usar sus 20 operaciones desde pantallas, con estados claros de espera, confirmación, rechazo, error y recuperación (RNF-15). Éxito: que un cliente complete cada tarea sin ayuda y que quien evalúa entienda en segundos qué hizo M2 y por qué.

## Positioning

Una sola app que es a la vez la del cliente y la del evaluador: cada acción del cliente se puede abrir en su detalle técnico (pedido, respuesta, `X-Request-Id`, `curl` equivalente), y lo que todavía no existe (M1, M6) funciona igual contra fuentes simuladas, marcadas como tales.

## Operating Context

- Dos modos (spec 083). El **de desarrollo** corre en `localhost:8083` (contenedor de compose o proceso en la máquina), con sesión simulada y el espacio de evaluación. El **real** usa Keycloak (M1) y una cookie de sesión opaca: los tokens quedan en el servidor del panel. Corre en local con `docker-compose.front.yml` y en Azure, donde los viajes vienen del M6 real del consorcio.
- Quien evalúa el TPI entra por la [guía de uso](../docs/guia-de-uso.md) (spec 120).
- Se usa en notebook durante las clases y la demo (1280 px) y en el teléfono para probar la parte de cliente (360 px).
- Se lee junto a la terminal y los logs de M2: el `X-Request-Id` es el puente entre las dos.
- Tiene que verse bien en modo claro y oscuro.

## Capabilities and Constraints

- Quince pantallas: ingresar, completar perfil (solo en el modo real), inicio, perfil, direcciones, preferencias, historial, calificar, calificaciones, estado de cuenta, operador, otro módulo, detalle técnico, M6 simulado y demostración. Las capturas de las quince, en los dos temas, están en `docs/capturas/` (spec 120).
- El cliente entra a Inicio, primera sección de su menú: lo saluda, muestra el estado de cuenta, sus últimos viajes y los accesos a su cuenta (spec 119).
- En el modo de desarrollo, inicio de sesión simulado y viajes del M6 simulado, con la etiqueta «simulado, pendiente de M1 / M6» visible. En el modo real, Keycloak y el M6 que corresponda al entorno (el simulado en local, el real en Azure); la banda de entorno de prueba dice «M6 simulado» solo cuando lo es.
- **La app y la evaluación están separadas** (spec 155). La app es lo que usaría cada rol de verdad: la cuenta del cliente, los bloqueos del operador y el perfil del conductor. La evaluación agrupa las herramientas para quien prueba o evalúa: Otro módulo, Detalle técnico, M6 simulado y Demostración.
  - En el modo de desarrollo, la evaluación es un espacio aparte, con la barra en gris grafito, al que se entra por «Evaluación» al pie de la barra de la app y del que se sale por «Volver a la app». Muestra las herramientas que corresponden a la identidad simulada: Otro módulo solo para el SERVICIO, que no tiene app y entra directo ahí.
  - En el modo real (Keycloak) no hay evaluación: ni el acceso ni las rutas de Otro módulo, M6 simulado y Demostración. Detalle técnico sigue abriéndose solo por su dirección (spec 083).
  - Lo que hace cada herramienta no cambió: solo dónde vive.
- El operador consulta un cliente por su UUID y ve solo su nombre y apellido, el estado de cuenta y los bloqueos. Bloquear y levantar piden confirmación en un diálogo, y el UUID consultado no va en la URL (spec 155).
- Política de seguridad estricta: sin estilos en línea, sin `data:`, sin recursos de terceros (fuentes, imágenes, scripts); todo sale del propio panel.
- CSS propio (variables globales y CSS Modules), sin Tailwind ni librerías de componentes.
- Textos en español; con los valores máximos del contrato (nombre de 100, dirección de 255, comentario de 500) el diseño no se rompe.

## Brand Commitments

- Nombre en el encabezado: **M2 · Clientes**.
- Pedido de Lautaro (2026-10-27): **profesional en lo estético y en lo funcional**.
- Identidad desde la spec 119 (#119): **bordó y marfil**, la de la maqueta acordada en el PR #118. Fondo marfil, barra lateral bordó y un solo acento bordó, con tema claro u oscuro a elección y la tipografía Inter servida por el panel.
- La misma identidad vale para el cliente y para el operador (spec 155). El espacio de evaluación cambia solo la barra, a **gris grafito**, para separarse de la app; hojas, controles y acento no cambian.
- Antecedente: **«Verde ciudad»**, elegido por Lautaro (2026-10-28) entre cinco opciones, con neutros de un tinte verde muy leve y un acento verde azulado. A su vez había reemplazado el pedido de marrones y beige.

## Evidence on Hand

Sin logos, imágenes ni testimonios: no se inventan. Los datos que se muestran son los de M2 y los del M6 simulado.

## Product Principles

1. Lo que hace M2 se ve tal cual: códigos, errores `problem+json` y respuestas, sin maquillarlos.
2. Lo simulado se dice siempre; nunca se presenta como real.
3. Cada acción tiene su estado visible: espera, éxito, error y cómo seguir.
4. Las mismas pantallas sirven al cliente y a quien evalúa; lo técnico está a un clic, no en el medio. Las herramientas de evaluación viven en su propio espacio, en grafito, para que nunca se confundan con la app.

## Accessibility & Inclusion

Contraste de texto 4,5:1 en claro y oscuro, foco visible, uso completo con teclado, cada error asociado a su campo, `prefers-reduced-motion` y controles de 44×44 px, de 360 a 1440 px (RNF-15.1, RNF-15.3).
