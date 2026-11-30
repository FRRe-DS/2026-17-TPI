# Guía — Spec 120 Entrega integral del frontend

## Visión general
Se escribe al validar (`120/V`).

## Tareas

### T1 — Entorno real parametrizable · commit `120/T1`
- **Qué cambió:**
  - `pruebas/entorno-real/entorno.ts:crearEntorno` arma un entorno a partir del proyecto de Compose, los tres puertos (panel, Keycloak, M2), el Keycloak (`propio` o `compartido`) y una vida del acceso opcional. Devuelve el origen del panel, el realm, las variables del `docker compose` (`env`) y los atajos `docker` y `compose`, este último con los archivos y el `--env-file` de siempre.
  - `pruebas/entorno-real/entorno.ts:describirFallaDocker` arma el mensaje de una falla de Docker con el nombre del proyecto y tapa los secretos: los valores de las variables `PASSWORD`, `SECRET`, `TOKEN`, `CLAVE`, `URL_BD` y `URL_M6_CONTROL`, las credenciales de una URL, los `Bearer`, los JWT y los `password=`.
  - `pruebas/entorno-real/preparar.ts:preparar` copia el realm a una carpeta temporal y le ajusta `m2-front` al origen del entorno (`redirectUris`, `webOrigins` y la URL de vuelta del cierre de sesión). Solo si se pasa `vidaDelAccesoS`, también fija `accessTokenLifespan`. Después monta esa copia con un override y hace `down -v --remove-orphans` antes de `up -d --build --wait`. Devuelve `cerrar`, que hace `docker compose -p <proyecto> down -v` y borra la carpeta.
  - `pruebas/front-keycloak/entorno.ts`, `global.ts` y `navegador.ts` pasan a usar esas funciones con `m2-front-keycloak`, los puertos 28083/28080/28082 y una vida del acceso de 40 s. Siguen exportando lo mismo que antes. `ingresar` recibe un `origen` opcional.
- **Por qué así:**
  - El recorrido de entrega (T2), las capturas y el Keycloak compartido (T7) necesitan el mismo arranque limpio, cada uno en su proyecto y sus puertos (RNF-07.120.3, RNF-07.120.4).
  - Repetir la lógica del arnés de la 083 en cada lugar haría que cada copia tape los secretos a su manera, y la RNF-19.120.1 exige que se tapen igual en todos.
  - `env()` pone centinelas en `PANEL_URL_BD` y `PANEL_URL_M6_CONTROL`, así el entorno no hereda por accidente una base ni un control de M6 de la terminal.
  - El Keycloak `compartido` lanza «todavía no soportado» hasta T7, para no adelantar un override sin la imagen del consorcio.
- **Desvío del «Hecho cuando»:** `completar` no recibe origen. Solo navega por el menú y nunca arma una URL, así que un parámetro sin uso no aporta nada. Si una tarea posterior lo necesita, se agrega con el mismo valor por defecto.
- **Cómo se conecta:** `global.ts` de cada proyecto de Vitest (`front-keycloak` y, desde T2, `entrega`) devuelve `preparar(ENTORNO)` como `globalSetup`. Vitest llama al `cerrar` que devuelve cuando terminan las pruebas.
- **Tests:**
  - `pruebas/panel/unitarias/entorno-real.test.ts`:
    - `crearEntorno` con otros puertos (`m2-entrega`, 38083/38080/38082) arma el origen, el realm y las variables, con los centinelas.
    - `describirFallaDocker` tapa un secreto del entorno, el centinela, las credenciales de una URL y un JWT, y nombra al proyecto.
    - `front-keycloak` conserva sus exportaciones, sus puertos y los 40 s.
  - `pruebas/panel/unitarias/diagnostico-docker-front.test.ts` (sin cambios) sigue en verde.
  - `npm run front:keycloak` pasó en verde el 2026-11-30 (4 archivos, 7 pruebas, 115 s) sin cambiar ningún `*.test.ts` de `pruebas/front-keycloak/`.
- **Para mirar con atención:**
  - Hizo falta `npm ci`: el `node_modules` local no tenía las dependencias de telemetría de #168 y `npm run build` fallaba en `src/telemetria.ts`. No se agregó ninguna dependencia, solo se instaló el lockfile.
  - `tsc` sobre todo el repo muestra errores viejos en `pruebas/ayudas/app.ts`, `calificaciones.test.ts` e `historial.test.ts`. Ninguno es de esta tarea y `npm run build` no compila esos archivos.
