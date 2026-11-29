import { describe, expect, it, vi } from 'vitest';
import { crearPerfilActual } from '../../../panel/cliente/src/logica/perfil-actual.js';

// El nombre que muestra el encabezado (spec 119, RNF-15.119.7): lo publican las pantallas que ya cargaron el perfil y se limpia al
// cerrar sesión o cambiar de espacio. El encabezado no pide nada a M2.
describe('crearPerfilActual', () => {
  it('empieza vacío', () => {
    expect(crearPerfilActual().actual()).toBeUndefined();
  });

  it('publicar deja el nombre y el apellido, nada más', () => {
    const perfil = crearPerfilActual();

    perfil.publicar({ nombre: 'Ana', apellido: 'Gómez', telefono: '+5491100000000' } as never);

    expect(perfil.actual()).toEqual({ nombre: 'Ana', apellido: 'Gómez' });
  });

  it('limpiar lo deja vacío', () => {
    const perfil = crearPerfilActual();
    perfil.publicar({ nombre: 'Ana', apellido: 'Gómez' });

    perfil.limpiar();

    expect(perfil.actual()).toBeUndefined();
  });

  it('avisa a quien está suscripto al publicar y al limpiar, y deja de avisar al desuscribirse', () => {
    const perfil = crearPerfilActual();
    const oyente = vi.fn();
    const desuscribir = perfil.suscribir(oyente);

    perfil.publicar({ nombre: 'Ana', apellido: 'Gómez' });
    perfil.publicar({ nombre: 'Beatriz', apellido: 'Gómez' });
    perfil.limpiar();
    expect(oyente).toHaveBeenCalledTimes(3);

    desuscribir();
    perfil.publicar({ nombre: 'Ana', apellido: 'Gómez' });
    expect(oyente).toHaveBeenCalledTimes(3);
  });

  // `useSyncExternalStore` vuelve a dibujar si `actual()` devuelve otro objeto: publicar lo mismo no cambia nada.
  it('publicar lo mismo no avisa y devuelve el mismo objeto; limpiar lo vacío, tampoco', () => {
    const perfil = crearPerfilActual();
    const oyente = vi.fn();
    perfil.publicar({ nombre: 'Ana', apellido: 'Gómez' });
    const antes = perfil.actual();
    perfil.suscribir(oyente);

    perfil.publicar({ nombre: 'Ana', apellido: 'Gómez' });
    expect(perfil.actual()).toBe(antes);
    perfil.limpiar();
    perfil.limpiar();

    expect(oyente).toHaveBeenCalledTimes(1);
  });
});
