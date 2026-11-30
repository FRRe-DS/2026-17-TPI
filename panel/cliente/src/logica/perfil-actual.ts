// El nombre que muestra el encabezado (spec 119, RNF-15.119.7, plan, Nombre en el encabezado): lo publican las pantallas que ya
// cargaron el perfil (Mi perfil al cargar y al guardar; Inicio, desde T5) y se limpia al cerrar sesión o cambiar de espacio. Así el
// encabezado no hace un pedido propio a M2. Solo guarda el nombre y el apellido, nada más del perfil.

export type NombreDelPerfil = { nombre: string; apellido: string };

export type PerfilActual = {
  suscribir: (oyente: () => void) => () => void;
  actual: () => NombreDelPerfil | undefined;
  publicar: (perfil: NombreDelPerfil) => void;
  limpiar: () => void;
};

export function crearPerfilActual(): PerfilActual {
  let valor: NombreDelPerfil | undefined;
  const oyentes = new Set<() => void>();
  const avisar = () => {
    for (const oyente of oyentes) oyente();
  };

  return {
    suscribir(oyente) {
      oyentes.add(oyente);
      return () => void oyentes.delete(oyente);
    },
    actual: () => valor,
    // Publicar lo mismo no cambia el objeto: `useSyncExternalStore` vuelve a dibujar solo si cambia.
    publicar({ nombre, apellido }) {
      if (valor?.nombre === nombre && valor.apellido === apellido) return;
      valor = { nombre, apellido };
      avisar();
    },
    limpiar() {
      if (valor === undefined) return;
      valor = undefined;
      avisar();
    },
  };
}

// El de la página: uno solo, compartido por las pantallas que publican y el encabezado.
export const perfilActual = crearPerfilActual();
