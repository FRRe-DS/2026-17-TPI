# 171 · Seguimiento de la revisión de la PR #170 (spec 155)

Corrige dos observaciones del issue #171 sobre el alta de bloqueos en la pantalla del operador (la segunda observación —confirmar al buscar otro UUID con texto sin guardar— queda para evaluación posterior vía `sdd-change`).

## Qué cambió y por qué

- `panel/cliente/src/pantallas/operador.tsx:BloqueosDelCliente`: registra `cuentaCargada` cuando `cuenta.estado.fase === 'listo'` y mantiene montados `NuevoBloqueo` y el `Aviso` de levantamiento mientras `!sinCliente && (cuenta.estado.fase !== 'error' || cuentaCargada)`. Así, si un alta queda en `incierto` y luego falla una recarga de `obtenerEstadoCuenta`, el formulario no se desmonta ni pierde la `Idempotency-Key` y los campos trabados, ni se oculta el aviso del levantamiento.
- `panel/cliente/src/componentes/dialogo-confirmar.tsx:DialogoConfirmar`: incorpora la prop opcional `confirmarDeshabilitado` y la pasa a `BotonAccion`.
- `panel/cliente/src/pantallas/operador.tsx:NuevoBloqueo`: recibe `cargandoPerfil` (`perfil.estado.fase === 'cargando'`). Mientras el perfil carga, muestra «Cargando nombre…» en lugar del UUID, deshabilita el botón «Bloquear» y bloquea `alConfirmar`. Al resolver muestra `nombre apellido`, y si falla muestra el UUID según RF-2.6.155.3.

## Cómo se conecta

`BloqueosDelCliente` coordina las cargas independientes de `perfil` y `cuenta`. `NuevoBloqueo` consume `cargandoPerfil` para gobernar `DialogoConfirmar` sin alterar `usarBloqueoNuevo` ni `nombreParaConfirmar`.

## Qué prueban los tests

- `pruebas/panel/navegador/operador.test.ts`:
  - Alta incierta seguida de `503` al recargar `estado-cuenta` (al levantar otro bloqueo): verifica que `NuevoBloqueo` conserva el aviso, los campos trabados y reintenta con la misma `Idempotency-Key`.
  - Respuesta lenta de `obtenerCliente`: verifica que el diálogo muestra «Cargando nombre…» sin exponer el UUID ni habilitar «Bloquear» hasta que responda.
- `pruebas/panel/unitarias/componentes.test.ts`:
  - `confirmarDeshabilitado`: verifica que deshabilita la confirmación sin marcar espera y respeta los demás estados.

## Qué mirar con atención

- Si `cuenta` falla en la carga inicial (sin haber cargado nunca), `NuevoBloqueo` sigue oculto hasta que `cuenta` responda.
- `npm run panel:navegador` y `npm test` (integración) requieren Docker activo y Chrome; en entorno Windows nativo con espacio en la ruta, los tests unitarios que usan `new URL(..., import.meta.url)` en `pruebas/panel/unitarias/` requieren correr en Linux/WSL.
