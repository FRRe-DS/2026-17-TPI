# Rendimiento de obtenerEstadoCuenta (RNF-16)

Informe generado por `npm run rendimiento:estado-cuenta` (spec 189) el 2026-12-01T17:32:31.711Z, sobre el commit 8d826ec.

## Meta

`GET /api/v1/clientes/{clienteId}/estado-cuenta` (`obtenerEstadoCuenta`), consultada con un token de SERVICIO, responde con un
percentil 95 de 200 ms o menos y sin errores, con 50 usuarios virtuales que consultan sin pausa durante 60 s.

De dónde sale: el consorcio fijó para el recorrido crítico «desde la solicitud hasta la oferta, p95 por debajo de 2 s» (informe del
equipo DevOps sobre M5, `FRRe-DS/2026-13-TPI`, `devops/informe-final.md`, 2026-11-30). Antes de ofertar, M5 consulta a M2 si el
cliente puede operar. Los 200 ms son la parte de M2: un 10 % de los 2 s, porque M5 hace unas cinco llamadas antes de ofertar. Los
50 usuarios son el escenario A de ese informe. La cifra de M2 es un supuesto del grupo (spec 189, Decisiones).

## Resultado

**Meta cumplida**: p95 de 16.2 ms con caché, sin errores.

| | Con caché (Redis) | Sin caché (solo para comparar) |
|---|---|---|
| Consultas | 295849 | 160871 |
| Consultas por segundo | 4890.2 | 2679.2 |
| p50 (ms) | 9.1 | 17.6 |
| p95 (ms) | 16.2 | 25.3 |
| p99 (ms) | 21.5 | 31.2 |
| Máximo (ms) | 133.5 | 469.9 |
| Errores | 0 | 0 |

La meta se juzga solo con caché, que es la configuración normal de M2; la corrida sin Redis muestra cuánto aporta la caché.

Errores por código (todo código distinto de 200; 0 es una consulta sin respuesta en 10 s):
- Con caché: ninguno.
- Sin caché: ninguno.

## Condiciones

- Carga: 50 usuarios virtuales sin pausa durante 60 s en cada corrida, con k6 en un contenedor dentro de la red de compose.
  Cada consulta elige al azar uno de 1000 clientes con perfil (200 con un bloqueo vigente), sin precargar la caché; cada
  consulta se corta a los 10 s.
- Token: uno de SERVICIO de Keycloak para `grupo-13` (el M5 del consorcio) con el scope `clientes.estado:read`, pedido una vez
  antes del período medido.
- Configuración: `ejemplo-keycloak.env` (tokens RS256 de Keycloak, caché de Redis), contenedores sin límites de CPU ni memoria,
  proyecto de compose `m2-rendimiento` en local.
- Máquina: AMD Ryzen 5 4600G with Radeon Graphics (12 núcleos), 13.5 GiB de memoria, Linux 7.2.15-76070215-generic.
- Versiones: Node v24.15.0, Docker 29.1.3, k6 v2.4.0 (commit/dd9395906d, go1.27.3, linux/amd64).
- Commit: 8d826ec. Fecha: 2026-12-01T17:32:31.711Z.

El resultado depende de la máquina. Una corrida que no cumple se repite con la máquina sin otra carga antes de sacar conclusiones.

## Cómo repetirla

```
npm run rendimiento:estado-cuenta
```

Levanta su propio entorno, carga los clientes, mide con y sin caché, reescribe este informe y el resumen completo de k6
(`docs/rendimiento-estado-cuenta.json`) y borra el entorno. Detalle, códigos de salida y puertos: `docs/probar-m2.md`.
