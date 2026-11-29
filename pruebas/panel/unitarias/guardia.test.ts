import { describe, expect, it, vi } from 'vitest';
import { crearGuardia, destinoDelClic, hayDiferencias } from '../../../panel/cliente/src/logica/guardia.js';

// La guardia de cambios sin guardar (spec 119, RNF-15.119.4; plan, Guardia de cambios sin guardar), sin React ni DOM: qué
// formularios tienen cambios y qué pasa con lo que saca de ellos. Lo que se ve y los clics de verdad los prueba la de navegador.

describe('crearGuardia: el registro de formularios con cambios', () => {
  it('sin formularios marcados no hay cambios', () => {
    expect(crearGuardia().hayCambios()).toBe(false);
  });

  it('marcar y desmarcar un formulario', () => {
    const guardia = crearGuardia();

    guardia.marcar('perfil', true);
    expect(guardia.hayCambios()).toBe(true);

    guardia.marcar('perfil', false);
    expect(guardia.hayCambios()).toBe(false);
  });

  it('con varios formularios, hay cambios mientras quede alguno marcado', () => {
    const guardia = crearGuardia();
    guardia.marcar('perfil', true);
    guardia.marcar('direccion', true);

    guardia.marcar('perfil', false);
    expect(guardia.hayCambios()).toBe(true);

    guardia.marcar('direccion', false);
    expect(guardia.hayCambios()).toBe(false);
  });

  it('marcar dos veces el mismo formulario cuenta una: con un desmarcado alcanza', () => {
    const guardia = crearGuardia();
    guardia.marcar('perfil', true);
    guardia.marcar('perfil', true);

    guardia.marcar('perfil', false);

    expect(guardia.hayCambios()).toBe(false);
  });

  it('desmarcar un formulario que no estaba marcado no hace nada', () => {
    const guardia = crearGuardia();
    guardia.marcar('perfil', true);

    guardia.marcar('preferencias', false);

    expect(guardia.hayCambios()).toBe(true);
  });
});

describe('salir: lo que saca de un formulario', () => {
  it('sin cambios, la acción se hace enseguida y no queda nada pendiente', () => {
    const guardia = crearGuardia();
    const accion = vi.fn();
    const oyente = vi.fn();
    guardia.suscribir(oyente);

    guardia.salir(accion);

    expect(accion).toHaveBeenCalledOnce();
    expect(guardia.pendiente()).toBe(false);
    expect(oyente).not.toHaveBeenCalled();
  });

  it('con cambios, la acción queda pendiente y avisa, sin hacerse', () => {
    const guardia = crearGuardia();
    const accion = vi.fn();
    const oyente = vi.fn();
    guardia.suscribir(oyente);
    guardia.marcar('perfil', true);

    guardia.salir(accion);

    expect(accion).not.toHaveBeenCalled();
    expect(guardia.pendiente()).toBe(true);
    expect(oyente).toHaveBeenCalledOnce();
  });

  it('cancelar descarta la acción y conserva los cambios: el formulario sigue marcado', () => {
    const guardia = crearGuardia();
    const accion = vi.fn();
    guardia.marcar('perfil', true);
    guardia.salir(accion);

    guardia.cancelar();

    expect(accion).not.toHaveBeenCalled();
    expect(guardia.pendiente()).toBe(false);
    expect(guardia.hayCambios()).toBe(true);
  });

  it('confirmar hace la acción una vez y no desmarca: un formulario que sigue montado vuelve a preguntar en la salida siguiente', () => {
    // El primer perfil del modo real sigue en pantalla después de navegar (la puerta lo dibuja en cualquier ruta): si confirmar
    // borrara las marcas, «Cerrar sesión» perdería después lo escrito sin preguntar. Lo desmarca el formulario al desmontarse.
    const guardia = crearGuardia();
    const accion = vi.fn();
    guardia.marcar('perfil', true);
    guardia.salir(accion);

    guardia.confirmar();
    guardia.confirmar();

    expect(accion).toHaveBeenCalledOnce();
    expect(guardia.pendiente()).toBe(false);
    expect(guardia.hayCambios()).toBe(true);

    const siguiente = vi.fn();
    guardia.salir(siguiente);
    expect(siguiente).not.toHaveBeenCalled();
    expect(guardia.pendiente()).toBe(true);
  });

  it('una segunda salida con otra pendiente reemplaza a la primera', () => {
    const guardia = crearGuardia();
    const primera = vi.fn();
    const segunda = vi.fn();
    guardia.marcar('perfil', true);
    guardia.salir(primera);
    guardia.salir(segunda);

    guardia.confirmar();

    expect(primera).not.toHaveBeenCalled();
    expect(segunda).toHaveBeenCalledOnce();
  });

  it('cancelar sin nada pendiente no avisa', () => {
    const guardia = crearGuardia();
    const oyente = vi.fn();
    guardia.suscribir(oyente);

    guardia.cancelar();

    expect(oyente).not.toHaveBeenCalled();
  });

  it('quien se desuscribe no recibe más avisos', () => {
    const guardia = crearGuardia();
    const oyente = vi.fn();
    const desuscribir = guardia.suscribir(oyente);
    guardia.marcar('perfil', true);

    desuscribir();
    guardia.salir(() => {});

    expect(oyente).not.toHaveBeenCalled();
  });
});

describe('debePreguntar: si un cambio de dirección tiene que pasar por la confirmación', () => {
  it('sin cambios no pregunta; con cambios, sí', () => {
    const guardia = crearGuardia();
    expect(guardia.debePreguntar('#/direcciones')).toBe(false);
    guardia.marcar('perfil', true);
    expect(guardia.debePreguntar('#/direcciones')).toBe(true);
  });

  it('el pase deja pasar una sola vez la navegación ya confirmada a ese destino', () => {
    const guardia = crearGuardia();
    guardia.marcar('perfil', true);
    guardia.dejarPasar('#/direcciones');

    expect(guardia.debePreguntar('#/direcciones')).toBe(false);
    expect(guardia.debePreguntar('#/direcciones')).toBe(true);
  });

  it('un pase a otro destino no vale y se descarta con el primer cambio de dirección', () => {
    const guardia = crearGuardia();
    guardia.marcar('perfil', true);
    guardia.dejarPasar('#/direcciones');

    expect(guardia.debePreguntar('#/preferencias')).toBe(true);
    expect(guardia.debePreguntar('#/direcciones')).toBe(true);
  });
});

describe('destinoDelClic: si un clic en un enlace cambia de pantalla dentro del panel', () => {
  const clic = (href: string | null, cambios: Partial<Parameters<typeof destinoDelClic>[0]> = {}) =>
    destinoDelClic({ href, boton: 0, abreOtraPestana: false, prevenido: false, ...cambios }, '#/perfil');

  it('un enlace del panel a otra pantalla: su hash', () => {
    expect(clic('#/direcciones')).toBe('#/direcciones');
    expect(clic('#/calificar/7d44a3b2-1c10-4e6f-9a7b-1c2d3e4f5a6b')).toBe('#/calificar/7d44a3b2-1c10-4e6f-9a7b-1c2d3e4f5a6b');
  });

  it('el enlace de la pantalla actual no cambia nada', () => {
    expect(clic('#/perfil')).toBeUndefined();
  });

  it('lo que no sale de la página o no es del panel no se intercepta', () => {
    expect(clic(null)).toBeUndefined();
    expect(clic('https://example.org/')).toBeUndefined();
    expect(clic('#contenido')).toBeUndefined();
  });

  it('otro botón, una tecla que abre otra pestaña o un clic que otro ya atendió tampoco', () => {
    expect(clic('#/direcciones', { boton: 1 })).toBeUndefined();
    expect(clic('#/direcciones', { abreOtraPestana: true })).toBeUndefined();
    expect(clic('#/direcciones', { prevenido: true })).toBeUndefined();
  });
});

describe('hayDiferencias: si lo escrito difiere de lo cargado', () => {
  it('textos: cualquier diferencia cuenta, también un espacio o un campo borrado', () => {
    const cargado = { nombre: 'Ana', fechaNacimiento: '1990-05-14' };

    expect(hayDiferencias(cargado, { ...cargado })).toBe(false);
    expect(hayDiferencias(cargado, { ...cargado, nombre: 'Ana ' })).toBe(true);
    expect(hayDiferencias(cargado, { ...cargado, fechaNacimiento: '' })).toBe(true);
  });

  it('listas: los mismos valores en el mismo orden no son cambio; uno de más, de menos u otro, sí', () => {
    const cargado = { canales: ['EMAIL', 'SMS'], observaciones: '' };

    expect(hayDiferencias(cargado, { canales: ['EMAIL', 'SMS'], observaciones: '' })).toBe(false);
    expect(hayDiferencias(cargado, { canales: ['EMAIL'], observaciones: '' })).toBe(true);
    expect(hayDiferencias(cargado, { canales: ['EMAIL', 'SMS', 'PUSH'], observaciones: '' })).toBe(true);
    expect(hayDiferencias(cargado, { canales: ['EMAIL', 'PUSH'], observaciones: '' })).toBe(true);
  });
});
