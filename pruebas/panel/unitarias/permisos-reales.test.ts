import { describe, it, expect } from 'vitest';
import { espacioDeRuta, espaciosDe, permiteRutaReal } from '../../../panel/cliente/src/logica/permisos-reales.js';
describe('permisos reales', () => {
  it('separa espacios sin cambiar identidad y rechaza rutas directas de evaluación', () => {
    const sesion = { sub: 'mismo-usuario', roles: ['CLIENTE', 'OPERADOR'] as const, scopes: ['clientes:read', 'clientes:write', 'clientes.estado:read'] };
    expect(espaciosDe(sesion)).toEqual(['CLIENTE', 'OPERADOR']);
    expect(permiteRutaReal('perfil', sesion, 'CLIENTE')).toBe(true);
    expect(permiteRutaReal('operador', sesion, 'OPERADOR')).toBe(true);
    for (const ruta of ['m6-simulado', 'demostracion', 'otro-modulo']) expect(permiteRutaReal(ruta, sesion, 'CLIENTE')).toBe(false);
    expect(espaciosDe({ roles: ['CONDUCTOR'], scopes: [] })).toEqual([]);
    expect(permiteRutaReal('operador', { roles: ['CLIENTE'], scopes: ['clientes:write'] }, 'CLIENTE')).toBe(false);
    expect(permiteRutaReal('perfil', { roles: ['CLIENTE'], scopes: [] }, 'CLIENTE')).toBe(false);
  });
  // Inicio es la entrada del cliente en el modo real (spec 119, RF-2.1.119.2): pide su perfil, así que necesita `clientes:read`.
  it('admite Inicio en el espacio del cliente con clientes:read', () => {
    expect(permiteRutaReal('inicio', { roles: ['CLIENTE'], scopes: ['clientes:read'] }, 'CLIENTE')).toBe(true);
    expect(permiteRutaReal('inicio', { roles: ['CLIENTE'], scopes: [] }, 'CLIENTE')).toBe(false);
    expect(permiteRutaReal('inicio', { roles: ['CLIENTE', 'OPERADOR'], scopes: ['clientes:read', 'clientes:write'] }, 'OPERADOR')).toBe(false);
  });
  // #187: una cuenta con los dos roles que carga la página en `#/operador` arrancaba en el espacio CLIENTE y veía «Acceso no
  // permitido». El espacio con que arranca el panel sale de la ruta; con él, la ruta cargada queda permitida.
  it('arranca en el espacio de la ruta cargada, y una cuenta con los dos roles no ve «Acceso no permitido» (#187)', () => {
    const sesion = { roles: ['CLIENTE', 'OPERADOR'] as const, scopes: ['clientes:read', 'clientes:write', 'clientes.estado:read'] };
    expect(espacioDeRuta('operador')).toBe('OPERADOR');
    for (const pantalla of ['inicio', 'perfil', 'direcciones', 'preferencias', 'historial', 'calificaciones', 'estado-cuenta', 'detalle-tecnico', 'raiz', 'ingresar']) {
      expect(espacioDeRuta(pantalla)).toBe('CLIENTE');
    }
    for (const pantalla of ['operador', 'inicio', 'perfil', 'estado-cuenta', 'detalle-tecnico']) {
      expect(permiteRutaReal(pantalla, sesion, espacioDeRuta(pantalla))).toBe(true);
    }
  });
});
