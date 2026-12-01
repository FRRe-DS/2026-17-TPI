# 193 · La prueba del broker que vuelve, sin carrera

Issue #193 · rama `fix/193-prueba-broker-que-vuelve` · RNF-07 (pruebas de integración confiables)

## Qué pasaba

La prueba «con el broker detenido, quedan pendientes con su fallo; al volver, salen todos en orden con el mismo eventoId» (`pruebas/integracion/despachador.test.ts`) falló el 2026-12-01 en 2 de 4 corridas completas de `npm test`, con «Llegaron 0 de 4 mensajes en 30000 ms». Corrida sola, pasaba.

La prueba hace esto:

1. Detiene RabbitMQ.
2. Comprueba que los eventos quedan pendientes con su fallo.
3. Levanta **un broker nuevo** en el mismo puerto (`levantarRabbitmq(puerto)`).
4. Recién entonces conecta el consumidor (`escuchar`), que crea su cola y la enlaza a `m2.events`.

Mientras tanto, el despachador reintenta cada 1 s como mucho (`esperaMaxS: 1`). Si reintenta entre el paso 3 y el 4, publica en un broker que todavía no tiene ninguna cola enlazada. El exchange descarta esos mensajes, como define la spec 176: «el exchange descarta los eventos que no tienen una cola enlazada» (RNF-10.176.7, decisión «Suscripción tardía»). El broker igual confirma la publicación, así que el despachador los marca como publicados, y el consumidor ya no los recibe.

Con la suite completa la máquina está cargada y `escuchar` tarda más, así que el despachador gana la carrera más seguido.

## Cómo se confirmó

- Con una espera temporal de 2 s entre `levantarRabbitmq` y `escuchar`, la prueba falla **siempre**, con el mismo «Llegaron 0 de 4 mensajes en 30000 ms».
- Con el arreglo y la misma espera de 2 s, pasa.

No es un error del despachador: hace lo que pide la spec. El issue proponía registrar los intentos y cuánto tardaba RabbitMQ en volver; no hizo falta, porque la reproducción con la espera de 2 s confirma el mecanismo sin depender de esos tiempos.

## Qué cambió

Solo la prueba, en `pruebas/integracion/despachador.test.ts`:

- `despachador({ …, puerta })`: con `puerta.cerrada`, el publicador falla con `FalloPublicacion('sin-conexion')` sin tocar el broker. Con la puerta abierta, publica con el publicador real.
- En la prueba del broker que vuelve, la puerta está abierta mientras el broker está detenido. Así, los fallos que se comprueban (`intentos`, `ultimo_fallo`, avisos sin datos sensibles) son los reales.
- Se cierra justo antes de levantar el broker nuevo y se abre cuando el consumidor ya enlazó su cola. Al abrirla, el publicador real se conecta por primera vez: el despachador se crea con el broker ya detenido, así que todos sus intentos anteriores fallaron. Lo que la prueba comprueba es que, después de esos fallos, el mismo despachador publica solo cuando el broker vuelve (RNF-09.176.2).
- Una publicación que estaba en curso al cerrar la puerta no llega al broker nuevo: el publicador corta cada intento a los `TIEMPO_MS` (1 s), y la prueba espera ese tope después de cerrar la puerta y antes de levantar el broker (revisión de #194).

## Por qué así

- **Una puerta en el publicador y no un despachador nuevo.** Con `detener()` y otro despachador desaparecería la carrera, pero la prueba dejaría de comprobar que el mismo despachador se recupera solo cuando vuelve el broker.
- **No cambiar el producto.** Que M2 declare la cola del consumidor, o publique con `mandatory` para tratar como fallo un evento que nadie escucha, contradice RNF-10.176.7 y la decisión «Suscripción tardía» de la spec 176.
- **No alargar esperas.** Alargar la espera de 30 s no sirve: los mensajes no llegan tarde, se pierden.

## Cómo se verifica

```bash
npx vitest run --project integracion pruebas/integracion/despachador.test.ts
for i in 1 2 3 4 5; do npm test || break; done
```

Resultado en esta rama:

- `despachador.test.ts`: 9 de 9. También pasa con la espera temporal de 2 s que antes fallaba siempre.
- `npm test`, 5 corridas completas seguidas: 6459 de 6459 en cada una.
- Lint en verde.
