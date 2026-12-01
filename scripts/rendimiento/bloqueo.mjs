// Un bloqueo para que dos mediciones no compartan el proyecto `m2-rendimiento` (spec 189, RNF-16.189.8; revisión de Codacy en
// #195). Sin él, dos corridas lanzadas a la vez podían pasar las dos la comprobación de «no hay proyecto» antes de que existiera, y
// la primera en terminar borraba los contenedores de la otra. El archivo se crea con `wx`, que falla si ya existe: de dos intentos
// a la vez, solo uno lo toma. Guarda el PID de quien lo tiene.
import { open, readFile, rm } from 'node:fs/promises';

const vive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM: existe, pero es de otro usuario.
    return error.code === 'EPERM';
  }
};

const pidDe = async (archivo) => Number.parseInt(await readFile(archivo, 'utf8').catch(() => ''), 10);

// Toma el bloqueo o falla sin tocar el archivo de otro. Si quien lo tenía ya no existe, no lo borra: pudo dejar el proyecto a
// medias, y quien mide decide (el mensaje dice qué borrar).
export async function tomarBloqueo(archivo) {
  let manija;
  try {
    manija = await open(archivo, 'wx');
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    const pid = await pidDe(archivo);
    if (Number.isInteger(pid) && pid > 0 && vive(pid)) throw new Error(`Hay otra medición en curso (PID ${pid}). No se tocó nada.`, { cause: error });
    throw new Error(
      `Quedó el bloqueo de una medición cortada${Number.isInteger(pid) ? ` (PID ${pid}, que ya no existe)` : ''}. No se tocó nada.\n` +
        `    Si no hay otra medición corriendo, borra ${archivo} y, si quedó, el proyecto: docker compose -p m2-rendimiento down -v`,
      { cause: error },
    );
  }
  try {
    await manija.writeFile(`${process.pid}\n`);
  } finally {
    await manija.close();
  }
}

// Lo suelta solo si es de este proceso.
export async function soltarBloqueo(archivo) {
  if ((await pidDe(archivo)) === process.pid) await rm(archivo, { force: true });
}
