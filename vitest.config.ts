import { defineConfig } from 'vitest/config';
import { OrdenDeArchivos } from './pruebas/distribuida/ayudas/orden.js';

// Seis proyectos (RNF-07.1, RNF-07.5). `unitarias` no necesita Docker: se corre sola con `vitest run --project unitarias`.
// `integracion` levanta una base real en un contenedor, uno solo por corrida (pruebas/ayudas/global.ts).
// `navegador` necesita Chrome y la misma base en un contenedor, y queda fuera de `npm test`: se corre con `npm run panel:navegador`,
// que antes compila el panel.
// `distribuida` (spec 081) prueba M2 contra el M6 real del Grupo 12 levantado con compose: tampoco entra en `npm test`, se corre con
// `npm run integracion:m6`. Sus archivos van de a uno porque comparten M2 y M6, y el que apaga a M6, al final (`OrdenDeArchivos`).
// `keycloak` (spec 080) prueba M2 en modo jwks contra Keycloak real levantado con compose: tampoco entra en `npm test`, se corre con
// `npm run keycloak:test`. Sus archivos van de a uno porque comparten M2 y Keycloak.
export default defineConfig({
  test: {
    sequence: { sequencer: OrdenDeArchivos },
    projects: [
      {
        test: {
          name: 'unitarias',
          include: ['pruebas/unitarias/**/*.test.ts', 'pruebas/http/**/*.test.ts', 'pruebas/modulos/**/*.test.ts', 'pruebas/panel/unitarias/**/*.test.ts', 'pruebas/panel/http/**/*.test.ts'],
        },
      },
      {
        test: {
          name: 'integracion',
          include: ['pruebas/integracion/**/*.test.ts', 'pruebas/panel/integracion/**/*.test.ts'],
          globalSetup: ['pruebas/ayudas/global.ts'],
        },
      },
      {
        test: {
          name: 'navegador',
          include: ['pruebas/panel/navegador/**/*.test.ts'],
          globalSetup: ['pruebas/ayudas/global.ts'],
          testTimeout: 30_000,
        },
      },
      {
        test: {
          name: 'distribuida',
          include: ['pruebas/distribuida/**/*.test.ts'],
          globalSetup: ['pruebas/distribuida/global.ts'],
          fileParallelism: false,
          testTimeout: 60_000,
          hookTimeout: 15 * 60_000,
        },
      },
      {
        test: {
          name: 'keycloak',
          include: ['pruebas/keycloak/**/*.test.ts'],
          globalSetup: ['pruebas/keycloak/global.ts'],
          fileParallelism: false,
          testTimeout: 60_000,
          hookTimeout: 15 * 60_000,
        },
      },
      { test: { name: 'front-keycloak', include: ['pruebas/front-keycloak/**/*.test.ts'], globalSetup: ['pruebas/front-keycloak/global.ts'],
        fileParallelism: false, testTimeout: 120_000, hookTimeout: 600_000 } },
      // `entrega` (spec 120) recorre el frontend de punta a punta con Keycloak real, en su propio entorno (`m2-entrega`, o
      // `m2-entrega-compartido` con `ENTREGA_KEYCLOAK=compartido`). Fuera de `npm test`: `npm run front:entrega`.
      { test: { name: 'entrega', include: ['pruebas/entrega/**/*.test.ts'], globalSetup: ['pruebas/entrega/global.ts'],
        fileParallelism: false, testTimeout: 300_000, hookTimeout: 600_000 } },
      // `capturas` (spec 120) saca y mide cada pantalla en 4 anchos y 2 temas: la app en modo real, en su propio entorno
      // (`m2-capturas`), y la evaluación en modo de desarrollo, con la base de Testcontainers de `navegador`. Fuera de `npm test`:
      // `npm run panel:capturas`.
      { test: { name: 'capturas', include: ['pruebas/capturas/**/*.test.ts'], globalSetup: ['pruebas/ayudas/global.ts', 'pruebas/capturas/global.ts'],
        fileParallelism: false, testTimeout: 900_000, hookTimeout: 600_000 } },
    ],
  },
});
