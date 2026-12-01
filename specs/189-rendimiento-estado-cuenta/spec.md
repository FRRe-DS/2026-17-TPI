# Spec 189 — Meta de rendimiento de obtenerEstadoCuenta en el recorrido crítico

Estado: implementada
Issue: #189
Etapa: TP3
Responsable: @sandobaitt

## Contexto y objetivo
RNF-16 (TP3) pide que el consorcio defina y mida al menos una meta del recorrido crítico. Es el único RNF de la cátedra que M2 todavía no cubre.

El recorrido crítico de la plataforma es pedir un viaje y recibir una oferta. Antes de ofertar, M5 consulta `obtenerEstadoCuenta` de M2 para saber si el cliente puede operar, y M9 hace lo mismo antes de aceptar una reserva. El equipo DevOps que trabajó sobre M5 (repositorio `FRRe-DS/2026-13-TPI`, `devops/informe-final.md`, 2026-11-30) fijó la meta «desde la solicitud hasta la oferta, p95 por debajo de 2 s» y la midió con 50 a 1000 usuarios simultáneos. En esas pruebas M2 estaba simulado, así que nadie midió todavía cuánto tarda el M2 real dentro de esos 2 s.

El objetivo es fijar la parte de esa meta que le toca a M2, medirla contra el M2 real como lo llama M5 y dejar el resultado y la forma de repetirlo junto al código. La spec no cambia el contrato ni el comportamiento de M2.

## Usuarios
- M5 y M9, que consultan el estado de cuenta con un token de SERVICIO antes de cada operación.
- El grupo y la cátedra, que necesitan ver la meta, el resultado y cómo repetirlo.
- Quien prepare la entrega final o compare M2 con la meta del consorcio.

## Historias de usuario
- HU-1. Como M5, quiero saber cuánto tarda M2 en decirme si un cliente puede operar, para saber cuánto de mis 2 s me queda.
- HU-2. Como integrante del grupo, quiero repetir la medición con un solo comando, para comprobar que un cambio no empeoró el tiempo de respuesta.
- HU-3. Como quien evalúa, quiero un informe con la meta, el resultado y las condiciones, para saber si M2 la cumple y en qué máquina.

## Requisitos funcionales

## Requisitos no funcionales
- RNF-16.189.1: EL SISTEMA responde `obtenerEstadoCuenta`, consultada con un token de SERVICIO, con un percentil 95 de 200 ms o menos y sin errores, con 50 usuarios virtuales que consultan sin pausa durante 60 s, en local, con la configuración de `ejemplo-keycloak.env` (tokens de Keycloak y caché de Redis activa) y sin límites de CPU ni memoria en los contenedores.
- RNF-16.189.2: CUANDO se corre la medición, EL SISTEMA consulta 1000 clientes con perfil, un 20 % de ellos con un bloqueo vigente, elegidos al azar en cada consulta, sin precargar la caché.
- RNF-16.189.3: CUANDO se corre la medición, EL SISTEMA pide un token de SERVICIO a Keycloak con el cliente `grupo-13` (el M5 del consorcio) y el scope `clientes.estado:read` una sola vez, antes del período medido, y lo usa en todas las consultas.
- RNF-16.189.4: EL SISTEMA cuenta como error toda respuesta distinta de `200` y toda consulta sin respuesta, y corta cada consulta a los 10 s.
- RNF-16.189.5: CUANDO termina la medición, EL SISTEMA escribe un informe con la cantidad de consultas, las consultas por segundo, los percentiles 50, 95 y 99 y el máximo de la latencia, los errores por código, si se cumple la meta, la fecha, el commit, la máquina (procesador, memoria y sistema), y las versiones de Node, Docker y la herramienta de carga.
- RNF-16.189.6: CUANDO termina la medición con caché, EL SISTEMA repite la misma carga sin Redis y agrega al informe sus percentiles, solo para comparar, sin exigirles la meta.
- RNF-16.189.7: SI el percentil 95 supera 200 ms o hay errores, ENTONCES EL SISTEMA marca la meta como no cumplida en el informe y termina con un código de salida distinto de 0.
- RNF-16.189.8: EL SISTEMA corre la medición con un solo comando, sin crear ni editar archivos a mano, en un proyecto de compose y con puertos propios, y al terminar, también si falla o se interrumpe, borra ese proyecto con sus volúmenes, sin tocar el entorno de desarrollo de quien la corre.
- RNF-19.189.1: EL SISTEMA no escribe en el informe ni en la salida del comando el token, el secreto del cliente `grupo-13` ni ninguna contraseña.
- RNF-20.189.1: EL SISTEMA guarda en `docs/rendimiento-estado-cuenta.md` el informe de referencia de la medición, con la meta, de dónde sale, el resultado y cómo repetirla, y junto a él el resumen completo de la herramienta de carga en `docs/rendimiento-estado-cuenta.json`; `docs/probar-m2.md` explica cómo correrla.

## Contrato y dependencias
- Operaciones del contrato que cubre: `GET /api/v1/clientes/{clienteId}/estado-cuenta` (`obtenerEstadoCuenta`), sin cambios.
- Operaciones de otros módulos que consume: ninguna. Keycloak corre en el compose de M2 con el realm del repositorio, y Redis y PostgreSQL son los de M2. Si Keycloak no entrega el token o M2 no queda sano, la medición termina antes de empezar, con un error que dice qué faltó y sin informe de resultados.

## Casos límite
- **Primera consulta de cada cliente:** no está en la caché y va a la base. Entra en la medición, porque no se precarga nada.
- **Vencimiento de la caché durante la corrida:** con el tiempo de vida por defecto (60 s), algunas copias pueden vencer. Las consultas que vuelven a la base entran en la medición.
- **Clientes bloqueados:** responden `200` con `BLOQUEADO`. No son errores.
- **Primera verificación de token:** M2 baja las claves públicas de Keycloak con la primera consulta. Entra en la medición, como le pasa a M5 después de cada reinicio de M2.
- **Logs de M2:** M2 escribe una línea de log por pedido. Entra en la medición: es la configuración normal y no se apaga para medir.
- **Máquina lenta u ocupada:** el resultado depende de la máquina. El informe la registra, y una corrida que no cumple se repite con la máquina sin otra carga antes de sacar conclusiones.
- **Puertos ocupados o un entorno de desarrollo levantado:** la medición usa su propio proyecto de compose y sus propios puertos, así que no los pisa.
- **El token vence durante la corrida:** el de Keycloak dura más que la medición. Si vence igual, las respuestas `401` cuentan como errores y la meta no se cumple.

## Fuera de alcance
- Medir en Azure. El equipo DevOps de M5 midió en local por indicación de la cátedra, y un entorno publicado agrega la red y el plan de la nube, que no son de M2.
- Medir el recorrido completo de solicitud a oferta. Es de M5 y su equipo DevOps; esta spec mide la parte de M2.
- Mejorar el tiempo de respuesta. Si la meta no se cumple, se abre un issue aparte con lo que muestre el informe.
- Correr la medición en CI. Los runners de GitHub son compartidos y su tiempo varía mucho; una puerta de latencia fallaría sin un problema real.
- Medir otras operaciones de M2: ninguna otra está en el recorrido crítico.
- Cambiar el contrato o el comportamiento de `obtenerEstadoCuenta`.

## Criterios de finalización
- Un solo comando levanta el entorno, carga los clientes, mide con y sin caché, escribe el informe y borra el entorno, en 10 minutos o menos en una máquina que ya tiene las imágenes descargadas.
- El informe de referencia está en `docs/rendimiento-estado-cuenta.md`, con el resultado de una corrida contra la meta de RNF-16.189.1 y sus condiciones (máquina y versión de la herramienta de carga incluidas), y el resumen completo en `docs/rendimiento-estado-cuenta.json`.
- Si la meta no se cumple, hay un issue abierto con lo que muestra el informe.
- `docs/probar-m2.md` explica cómo correr la medición.
- `npm test`, lint, build, `npm run contrato:test` y spec-check en verde.

## Decisiones
- **Meta de M2:** p95 de 200 ms o menos, sin errores, con 50 usuarios virtuales durante 60 s. Son 200 ms de los 2 s de M5 (un 10 %): M5 hace unas cinco llamadas antes de ofertar. Los 50 usuarios son el escenario A del equipo DevOps de M5, el único en que su M5 cumple la meta. Decidido por @sandobaitt el 2026-12-01.
- **Sin pausa entre consultas:** cada usuario virtual consulta apenas recibe la respuesta anterior. Es más carga de la que M5 manda con 50 usuarios, porque M5 consulta a M2 una vez por solicitud, así que si M2 cumple así, cumple con M5. Aceptado por @sandobaitt el 2026-12-01.
- **Mil clientes al azar y meta con caché:** se mezclan aciertos y fallos de la caché, como con M5 real. La meta vale con la configuración normal (con Redis); sin Redis se mide solo para ver cuánto aporta la caché. Decidido por @sandobaitt el 2026-12-01.
- **Medición a mano, con informe en el repositorio:** no es una puerta de CI, por lo que varían los runners compartidos. Decidido por @sandobaitt el 2026-12-01.
- **Si no se cumple, se registra y se abre un issue:** RNF-16 pide definir y medir; la mejora va aparte, para que la spec no crezca sin límite. Decidido por @sandobaitt el 2026-12-01.
- **Token de Keycloak, como M5:** con `ejemplo-keycloak.env` y el cliente `grupo-13`, que es el M5 del consorcio y ya tiene el scope `clientes.estado:read` en el realm. Mide la verificación RS256 que hace M2 con M5 real; se descarta el token de desarrollo HS256, que la deja afuera. Decidido por @sandobaitt el 2026-12-01.
- **Herramienta de carga en contenedor:** k6 en una imagen Docker con versión fija, como la usó el equipo DevOps de M5. No suma dependencias npm al proyecto y la versión queda en el informe. Aceptado por @sandobaitt el 2026-12-01.
- **Cero errores:** la meta no admite ningún error, ni siquiera un porcentaje chico. Con 50 usuarios en local, un error es una falla de M2 que hay que mirar. Aceptado por @sandobaitt el 2026-12-01.
- **Contenedores sin límites de CPU ni memoria:** se mide M2 como lo levanta `docker compose`, sin topes; la máquina queda registrada en el informe para comparar corridas. Aceptado por @sandobaitt el 2026-12-01.
- **La meta de 200 ms es un supuesto de M2:** el consorcio fijó solo los 2 s de solicitud a oferta. Si fija otra cifra para M2, se cambia por `sdd-change`. Aceptado por @sandobaitt el 2026-12-01.
- **Datos cargados en la base de M2:** con M2 aceptando solo tokens de Keycloak, crear 1000 perfiles por la API exigiría 1000 usuarios en Keycloak. Los clientes se cargan en la base propia de M2 antes de medir, fuera del período medido (RNF-05 lo permite: es la base del módulo). Aceptado por @sandobaitt el 2026-12-01.

## Dudas abiertas
- Ninguna.
