import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { soltarBloqueo, tomarBloqueo } from '../../scripts/rendimiento/bloqueo.mjs';
import { entornoDeLaMedicion } from '../../scripts/rendimiento/entorno.mjs';

// Spec 189, RNF-16.189.8: la medición no toca nada fuera de su proyecto. Revisión de Codacy en #195: el entorno de los procesos no
// hereda variables que redirijan M2 a otra base u otro servicio, y dos mediciones a la vez no pueden compartir el proyecto.

describe('entornoDeLaMedicion (RNF-16.189.8)', () => {
  const terminal = {
    PATH: '/usr/bin',
    HOME: '/home/alguien',
    DOCKER_HOST: 'unix:///run/user/1000/docker.sock',
    XDG_RUNTIME_DIR: '/run/user/1000',
    HTTPS_PROXY: 'http://proxy:3128',
    // Lo que no debe pasar: redirigiría M2 o cambiaría el proyecto.
    M2_URL_BD: 'postgres://otro:clave@produccion:5432/m2',
    POSTGRES_PASSWORD: 'otra',
    M2_URL_REDIS: 'redis://otro:6379',
    M2_MODO_TOKENS: 'hs256',
    COMPOSE_PROFILES: 'panel',
    COMPOSE_PROJECT_NAME: 'otro',
    OTEL_EXPORTER_OTLP_ENDPOINT: 'https://otlp.ejemplo',
    KEYCLOAK_PUERTO: '8080',
    K6_SECRETO_SERVICIO: 'de-la-terminal',
  };
  const puertos = { M2_PUERTO: 18092, KEYCLOAK_PUERTO: 18090 };

  it('deja pasar solo lo que necesitan Docker, git y la red de la máquina', () => {
    const entorno = entornoDeLaMedicion(terminal, puertos);
    expect(entorno).toMatchObject({
      PATH: '/usr/bin',
      HOME: '/home/alguien',
      DOCKER_HOST: 'unix:///run/user/1000/docker.sock',
      XDG_RUNTIME_DIR: '/run/user/1000',
      HTTPS_PROXY: 'http://proxy:3128',
    });
  });

  it('no hereda variables que redirijan M2 o compose, ni el secreto de k6', () => {
    const entorno = entornoDeLaMedicion(terminal, puertos);
    for (const variable of ['M2_URL_BD', 'POSTGRES_PASSWORD', 'M2_URL_REDIS', 'M2_MODO_TOKENS', 'COMPOSE_PROFILES', 'COMPOSE_PROJECT_NAME', 'OTEL_EXPORTER_OTLP_ENDPOINT', 'K6_SECRETO_SERVICIO']) {
      expect(entorno, variable).not.toHaveProperty(variable);
    }
  });

  it('los puertos son los de la medición, aunque la terminal tenga otros', () => {
    expect(entornoDeLaMedicion(terminal, puertos)).toMatchObject({ M2_PUERTO: '18092', KEYCLOAK_PUERTO: '18090' });
  });

  it('reconoce las variables de Windows sin importar mayúsculas', () => {
    const entorno = entornoDeLaMedicion({ Path: 'C:\\Windows', SystemRoot: 'C:\\Windows', USERPROFILE: 'C:\\Users\\a', m2_url_bd: 'x' }, {});
    expect(entorno).toEqual({ Path: 'C:\\Windows', SystemRoot: 'C:\\Windows', USERPROFILE: 'C:\\Users\\a' });
  });

  it('omite las variables sin valor', () => {
    expect(entornoDeLaMedicion({ PATH: '/usr/bin', HOME: undefined }, {})).toEqual({ PATH: '/usr/bin' });
  });
});

describe('tomarBloqueo y soltarBloqueo (RNF-16.189.8)', () => {
  const directorios: string[] = [];
  const archivoNuevo = () => {
    const directorio = mkdtempSync(path.join(os.tmpdir(), 'bloqueo-prueba-'));
    directorios.push(directorio);
    return path.join(directorio, 'm2-rendimiento.lock');
  };
  afterEach(() => {
    for (const directorio of directorios.splice(0)) rmSync(directorio, { recursive: true, force: true });
  });

  it('toma el bloqueo con el PID de este proceso y lo suelta', async () => {
    const archivo = archivoNuevo();
    await tomarBloqueo(archivo);
    expect(readFileSync(archivo, 'utf8').trim()).toBe(String(process.pid));
    await soltarBloqueo(archivo);
    expect(existsSync(archivo)).toBe(false);
  });

  it('si otra medición viva lo tiene, falla con su PID y no lo toca', async () => {
    const archivo = archivoNuevo();
    // El proceso padre de la prueba sigue vivo mientras corre: hace de «otra medición».
    writeFileSync(archivo, `${process.ppid}\n`);
    await expect(tomarBloqueo(archivo)).rejects.toThrow(new RegExp(`otra medición en curso \\(PID ${process.ppid}\\)`));
    expect(readFileSync(archivo, 'utf8').trim()).toBe(String(process.ppid));
  });

  it('si el PID ya no existe, falla nombrando el archivo para borrarlo y no lo toca', async () => {
    const archivo = archivoNuevo();
    const terminado = spawnSync(process.execPath, ['-e', 'process.stdout.write(String(process.pid))'], { encoding: 'utf8' });
    writeFileSync(archivo, `${terminado.stdout}\n`);
    await expect(tomarBloqueo(archivo)).rejects.toThrow(new RegExp(`medición cortada[\\s\\S]*${archivo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
    expect(existsSync(archivo)).toBe(true);
  });

  it('dos intentos a la vez: solo uno lo toma', async () => {
    const archivo = archivoNuevo();
    const resultados = await Promise.allSettled([tomarBloqueo(archivo), tomarBloqueo(archivo)]);
    expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(resultados.filter((r) => r.status === 'rejected')).toHaveLength(1);
  });

  it('soltar no borra un bloqueo que es de otro proceso', async () => {
    const archivo = archivoNuevo();
    writeFileSync(archivo, `${process.ppid}\n`);
    await soltarBloqueo(archivo);
    expect(existsSync(archivo)).toBe(true);
  });
});
