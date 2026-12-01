# Guía — Spec 189 Meta de rendimiento de obtenerEstadoCuenta en el recorrido crítico

## Visión general (se escribe al validar, 30-60 líneas)

## Tareas

### T1 — Datos de la medición · commit `189/T1`
- Qué cambió: `scripts/rendimiento/datos.mjs:generarDatos` arma 1000 perfiles (`clienteId` con `randomUUID`, nombre «Cliente n», apellido «Rendimiento», teléfono `+549362` y siete dígitos con el número de orden), los mezcla y bloquea a los primeros 200. Devuelve la lista de `clienteId` para k6, los bloqueados y un SQL de una sola transacción (`BEGIN`, dos `INSERT` con varias filas, `COMMIT`). `datos.d.mts` da los tipos a las pruebas en TypeScript.
- Por qué así: RNF-16.189.2 (1000 clientes, 20 % bloqueados, al azar). Se cargan en la base y no por la API porque crear un perfil exige un token CLIENTE de ese mismo `sub`, y harían falta 1000 usuarios en Keycloak (decisión de la spec). Una sola transacción: si algo falla, la base queda vacía y la medición se corta, en vez de medir con datos a medias.
- Cómo se conecta: el orquestador (T6) escribe `sql` en `carga.sql` y lo aplica con `psql` dentro del contenedor `bd`; escribe `clientes` en `clientes.json`, que lee el script de k6 (T4). Las columnas son las de `migraciones/1792723535129_perfil-bloqueos.sql`; el bloqueo queda vigente porque `hasta` y los datos de levantamiento van nulos.
- Tests: `pruebas/unitarias/rendimiento-datos.test.ts` — 1000 UUID únicos; 200 bloqueados dentro de la lista; una sola transacción; cada teléfono cumple la restricción `clientes_telefono_e164`, leída de la migración (si la base la cambia, la prueba lo nota); los 200 bloqueos sin `hasta` ni levantamiento; dos corridas no comparten clientes.
- Para mirar con atención: los `clienteId` no corresponden a ningún usuario de Keycloak, así que esos clientes solo se pueden consultar con un token de SERVICIO, que es justo lo que mide la spec. Los textos son fijos y no llevan comillas, pero `literal()` las escapa igual por si alguien los cambia.
