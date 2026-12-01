import { rm } from 'node:fs/promises';
import { preparar } from '../entorno-real/preparar.js';
import { copiarJuego, DIRECTORIO_CAPTURAS } from './capturar.js';
import { ENTORNO } from './entorno.js';

// Antes de capturar: borra las capturas y la revisión de la corrida anterior, así `revision.json` describe solo esta corrida, y
// levanta el entorno `m2-capturas` desde cero. Al terminar el proyecto copia el juego de 360 y 1280 a `docs/capturas/` (solo si la
// corrida sacó las 120) y baja el entorno con `docker compose -p m2-capturas down -v`.
export default async function prepararCapturas() {
  await rm(DIRECTORIO_CAPTURAS, { recursive: true, force: true });
  const cerrar = await preparar(ENTORNO);
  return async () => {
    try {
      const copiadas = await copiarJuego();
      console.log(copiadas === undefined
        ? 'docs/capturas/ no cambia: la corrida no sacó las 120 capturas.'
        : `docs/capturas/: ${copiadas} capturas copiadas.`);
    } finally {
      await cerrar();
    }
  };
}
