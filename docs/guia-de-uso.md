# Guía de uso del frontend de M2 Clientes

Para quien evalúa el TPI: cómo entrar, qué se puede hacer y qué hacer si algo falla. Cómo está construido está en la [guía de implementación de la spec 120](../specs/120-entrega-frontend/guia.md).

## 1. Qué es y qué se puede hacer

Es la interfaz web de M2 Clientes. Con una cuenta de **cliente**, cada persona completa su perfil al primer ingreso y después:
- edita su perfil;
- guarda direcciones frecuentes;
- elige sus preferencias de viaje y de avisos;
- ve su historial de viajes, que M2 pide a M6;
- califica al conductor de un viaje completado;
- consulta su estado de cuenta.

Con una cuenta de **operador**, busca un cliente por su UUID, lo bloquea y levanta sus bloqueos, siempre confirmando en un diálogo.

La sesión es la de Keycloak (M1). El navegador guarda solo una cookie de sesión opaca: los tokens quedan en el servidor del panel y nunca llegan a la página.

## 2. Entrar en local

Hace falta Docker con Compose 2.24.4 o posterior y los puertos 8080, 8082 y 8083 libres. Desde la raíz del repositorio:

```bash
docker compose -p m2-front -f docker-compose.yml -f docker-compose.front.yml --env-file ejemplo-front-keycloak.env up -d --build --wait
```

Se abre <http://localhost:8083> y se elige «Iniciar sesión con Keycloak». Para bajarlo: el mismo comando con `down` en lugar de `up -d --build --wait`. Para empezar de cero, con `down -v`. Detalle de variables y límites: [Probar el frontend con Keycloak](probar-m2.md#frontend-con-keycloak-spec-083).

## 3. Entrar en Azure

- Panel: <https://m2-panel.politemoss-047e935c.brazilsouth.azurecontainerapps.io/>
- API de M2: <https://m2-api.politemoss-047e935c.brazilsouth.azurecontainerapps.io/>

Los usuarios son `cliente1` (cliente), `operador1` (operador) y `cliente-operador1` (los dos espacios con la misma identidad). **La contraseña se pide al grupo por un canal privado**: no está en el repositorio ni en esta guía.

En Azure los viajes vienen del M6 real del consorcio, así que el historial puede salir vacío. Eso es el estado vacío de M6, no una falla.

## 4. Con el Keycloak compartido del consorcio

El Keycloak del consorcio (la imagen de M1, Keycloak 23) trae el mismo realm. Su cliente `m2-front` solo acepta volver a `http://localhost:8083`, así que el panel tiene que quedar en ese puerto (sin el panel de desarrollo corriendo). La prueba automatizada que lo recorre de punta a punta es:

```bash
npm run front:entrega:compartido
```

Cómo apuntar M2 y el panel a una instancia del Keycloak compartido (variables, `KC_HOSTNAME` y el puerto): [Con el Keycloak compartido del consorcio](probar-m2.md#con-el-keycloak-compartido-del-consorcio), en «Probar M2». El acuerdo del consorcio y su porqué están en el [ADR 080](adr/080-keycloak.md).

## 5. Usuarios de ejemplo de desarrollo

En local, el realm de `keycloak/` trae estos usuarios. La contraseña de desarrollo de cada uno está en [Probar el frontend con Keycloak](probar-m2.md#frontend-con-keycloak-spec-083). Son solo locales.

| Usuario | Qué ve |
|---|---|
| `cliente1`, `cliente2` | Mi cuenta. Completan el perfil al primer ingreso y tienen dos viajes precargados en el M6 simulado (uno completado y uno en curso) |
| `operador1` | Operación: bloqueos de clientes. No necesita perfil propio |
| `cliente-operador1` | Mi cuenta y Operación, con el selector de espacio del encabezado |
| `conductor1` | Un rechazo claro: el rol CONDUCTOR solo no habilita operaciones de M2 |

## 6. Tareas del cliente

| Tarea | Dónde | Qué pasa |
|---|---|---|
| Completar el perfil | Aparece solo, al primer ingreso | Nombre, apellido, teléfono y fecha de nacimiento (opcional). Después saluda «Hola, …» en Inicio |
| Editar el perfil | Mi perfil | Solo se manda lo que cambió. «Restablecer» descarta lo escrito |
| Direcciones | Direcciones frecuentes | «Agregar una dirección», «Editar `<alias>`» y «Eliminar `<alias>`», con confirmación |
| Preferencias | Preferencias | Tipos de vehículo, avisos y accesibilidad. «Guardar preferencias» |
| Historial | Historial de viajes | Los viajes que devuelve M6. El completado ofrece «Calificar» |
| Calificar | Desde el historial | Puntaje de 1 a 5 y comentario opcional. Un viaje se califica una sola vez: el segundo intento dice «Ya calificaste este viaje.» |
| Calificaciones | Mis calificaciones | Lo calificado, con su detalle |
| Estado de cuenta | Estado de cuenta | `ACTIVO` o `BLOQUEADO`, con los motivos vigentes. Un bloqueo impide pedir viajes, no usar el panel |

## 7. Tareas del operador

1. En «Operador: bloqueos», escribir el UUID del cliente y «Buscar». Arriba aparece a quién se consulta (nombre y apellido), su ficha de cuenta y su historial de bloqueos.
2. **Bloquear:** escribir el motivo (y, si se quiere, la fecha de fin), «Bloquear cliente» y confirmar con «Bloquear» en el diálogo, que muestra a quién, por qué y hasta cuándo.
3. **Levantar:** «Levantar» en la fila del bloqueo, escribir el motivo del levantamiento y confirmar con «Levantar».

## 8. El espacio de evaluación (solo en modo de desarrollo)

Para ver por dentro lo que hace M2, el panel de desarrollo tiene un espacio aparte, con la barra en gris grafito:
- **Detalle técnico:** cada pedido, con su `curl`.
- **Otro módulo:** el estado de cuenta como lo consultan M5 y M9.
- **M6 simulado:** normal, lento o caído.
- **Demostración:** los casos de la API y las pruebas de integridad.

```bash
docker compose up -d --build --wait
docker compose --profile panel up -d --build --wait m6 bd-puente
npm ci && npm run panel
```

Se abre <http://localhost:8083>, se entra con cualquier rol (la sesión es simulada) y se elige «Evaluación» al pie de la barra lateral. En el modo real (local con Keycloak y Azure) ese espacio no existe. Detalle: [Probar M2](probar-m2.md), sección 7.

## 9. Qué hacer ante cada falla recuperable

| Lo que se ve | Qué pasó | Qué hacer |
|---|---|---|
| «Tu sesión venció» | Venció la sesión de Keycloak o se cerró en otra pestaña | Lo escrito queda en pantalla, con enviar deshabilitado. «Copiar datos» lo guarda en el portapapeles (o lo muestra para seleccionarlo). Después, volver a ingresar |
| «M2 no responde» o un `503` con «Reintentar» | M2, o M6 a través de M2, no contestó a tiempo | «Reintentar» vuelve a pedir lo mismo. Si M6 mandó `Retry-After`, el aviso dice cuántos segundos esperar. Un alta reintentada no se duplica, porque lleva la misma clave |
| «Hay cambios sin guardar» | Se intentó salir (menú, atrás, cerrar sesión o cambiar de espacio) con un formulario a medias | «Cancelar» deja todo como estaba. «Salir sin guardar» descarta lo escrito |
| «El bloqueo pudo haberse registrado: reintentá con los mismos datos.» | M2 no confirmó el alta de un bloqueo | Los campos quedan trabados. «Reintentar» manda lo mismo con la misma clave, así que nunca quedan dos bloqueos. El historial de bloqueos muestra si el primero se guardó |
| «Ya calificaste este viaje.» | El viaje ya tenía calificación | Nada: se ve en Mis calificaciones |

## 10. Las capturas

[`docs/capturas/`](capturas/) tiene las 15 pantallas a 360 y 1280 px, en tema claro y oscuro (60 imágenes). Se llaman `<pantalla>-<ancho>-<tema>.png`, por ejemplo:
- [Inicio a 360 px, claro](capturas/inicio-360-claro.png)
- [Estado de cuenta a 1280 px, oscuro](capturas/estado-cuenta-1280-oscuro.png)
- [Operador a 1280 px, claro](capturas/operador-1280-claro.png)
- [Detalle técnico a 360 px, oscuro](capturas/detalle-tecnico-360-oscuro.png)

Se regeneran con `npm run panel:capturas`, que también mide cada pantalla: axe, contraste, desborde y controles de 44 px.
