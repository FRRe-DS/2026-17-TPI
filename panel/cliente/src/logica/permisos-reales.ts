export type Espacio = 'CLIENTE' | 'OPERADOR';
type Permisos = { roles: readonly string[]; scopes: readonly string[] };
export const espaciosDe = ({ roles }: Permisos): Espacio[] => (['CLIENTE', 'OPERADOR'] as const).filter(rol => roles.includes(rol));
const CUENTA = ['inicio', 'perfil', 'direcciones', 'preferencias', 'historial', 'calificar', 'calificaciones', 'estado-cuenta'];
// El espacio con el que arranca el panel al cargar una dirección (#187): `operador` es la única pantalla del espacio OPERADOR; el
// resto, el de CLIENTE. Una cuenta con los dos roles que recarga en `#/operador` queda así en su espacio y no ve «Acceso no
// permitido». Una cuenta sin el rol del espacio de la ruta sigue sin acceso: `AppReal` cae a su primer espacio.
export const espacioDeRuta = (pantalla: string): Espacio => (pantalla === 'operador' ? 'OPERADOR' : 'CLIENTE');
export function permiteRutaReal(pantalla: string, sesion: Permisos, espacio: Espacio): boolean {
  if (!sesion.roles.includes(espacio)) return false;
  if (pantalla === 'detalle-tecnico') return true;
  if (espacio === 'OPERADOR') return pantalla === 'operador' && sesion.scopes.includes('clientes:write');
  return CUENTA.includes(pantalla) && sesion.scopes.includes(pantalla === 'estado-cuenta' ? 'clientes.estado:read' : 'clientes:read');
}
