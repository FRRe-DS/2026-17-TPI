import { useEffect, type ReactNode } from 'react';
import type { ApiM2 } from '../api/m2.js';
import { EstadoPantalla } from '../componentes/estado-pantalla.js';
import { CompletarPerfil } from './completar-perfil.js';
import { usarCarga } from '../hooks/usar-carga.js';
import { perfilActual } from '../logica/perfil-actual.js';
import { consultarPerfilPropio } from '../logica/primer-perfil.js';
export function PuertaPerfil({ api, sub, children }: { api: ApiM2; sub: string; children: ReactNode }) {
  const { estado, reintentar } = usarCarga(senal => consultarPerfilPropio(api, sub, senal), [api, sub]);
  // La puerta ya trajo el perfil: el encabezado muestra el nombre en cualquier pantalla, también al recargar fuera de Inicio (#199).
  useEffect(() => {
    if (estado.fase === 'listo' && estado.datos.tipo === 'existente') perfilActual.publicar(estado.datos.perfil);
  }, [estado]);
  return <EstadoPantalla estado={estado} vacio="No hay perfil." alReintentar={reintentar}>{resultado => resultado.tipo === 'existente'
    ? children : <CompletarPerfil api={api} sub={sub} alCompletar={reintentar} />}</EstadoPantalla>;
}
