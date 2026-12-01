import type { Browser, BrowserContext } from 'playwright-core';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { abrirChrome, abrirContexto, DIRECTORIO_CLIENTE, esperarPantalla, irA, prepararCliente, type DatosDeRecorrido } from '../panel/ayudas/navegador.js';
import { levantarPanelConM2, type PanelConM2 } from '../panel/ayudas/panel-con-m2.js';
import type { Rol } from '../../panel/cliente/src/rutas.js';
import { capturar, reportarRevision, type Entrada } from './capturar.js';

// Las cuatro herramientas del espacio de evaluación (spec 120, T5; RNF-15.120.1 y RNF-15.120.2), que en el modo real no existen: se
// capturan en el modo de desarrollo, con el panel servido por su servidor, M2 de verdad y el M6 simulado, como `rediseno.test.ts`.
// El cliente de `prepararCliente` tiene direcciones, una calificación y un bloqueo vigente, así ninguna herramienta sale vacía.

let panel: PanelConM2;
let chrome: Browser;
let datos: DatosDeRecorrido;
beforeAll(async () => {
  [panel, chrome] = await Promise.all([levantarPanelConM2({ directorioCliente: DIRECTORIO_CLIENTE }), abrirChrome()]);
  datos = await prepararCliente(panel);
}, 120_000);
afterAll(async () => {
  await chrome?.close();
  await panel?.cerrar();
});

let contexto: BrowserContext | undefined;
afterAll(async () => { await contexto?.close(); });

// Otro módulo necesita el rol SERVICIO (con el `sub` de `rediseno.test.ts`); las demás se abren con el cliente de la sesión.
const HERRAMIENTAS: { pantalla: string; rol: Rol; titulo: string }[] = [
  { pantalla: 'otro-modulo', rol: 'SERVICIO', titulo: 'Consulta de otro módulo' },
  { pantalla: 'detalle-tecnico', rol: 'CLIENTE', titulo: 'Detalle técnico' },
  { pantalla: 'm6-simulado', rol: 'CLIENTE', titulo: 'M6 simulado' },
  { pantalla: 'demostracion', rol: 'CLIENTE', titulo: 'Demostración' },
];

it('captura y mide las 4 herramientas de evaluación en modo de desarrollo: 32 capturas', async () => {
  const entradas: Entrada[] = [];
  for (const { pantalla, rol, titulo } of HERRAMIENTAS) {
    await contexto?.close();
    contexto = await abrirContexto(chrome, { ancho: 1280, esquema: 'light', sesion: { rol, sub: rol === 'CLIENTE' ? datos.clienteId : 'm5-despacho' } });
    const pagina = await contexto.newPage();
    await irA(pagina, panel.origen, `#/${pantalla}`);
    await pagina.getByRole('heading', { level: 1, name: titulo, exact: true }).waitFor();
    // Otro módulo, con el cliente consultado: la ficha de cuenta es lo que esa herramienta muestra.
    if (pantalla === 'otro-modulo') {
      await pagina.getByRole('textbox', { name: 'UUID del cliente', exact: true }).fill(datos.clienteId);
      await pagina.getByRole('button', { name: 'Consultar', exact: true }).click();
      await pagina.getByRole('region', { name: 'Estado de cuenta' }).waitFor();
      await esperarPantalla(pagina);
    }
    entradas.push(...(await capturar(pagina, pantalla, panel.origen)));
  }

  expect(new Set(entradas.map((e) => e.pantalla)).size).toBe(4);
  expect(entradas).toHaveLength(32);
  await reportarRevision();
});
