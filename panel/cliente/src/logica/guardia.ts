// La guardia de cambios sin guardar (spec 119, RNF-15.119.4, RF-2.1.83.5; plan, Guardia de cambios sin guardar), sin React ni DOM.
// Cada formulario se marca mientras lo escrito difiere de lo cargado y se desmarca al guardar bien o al desmontarse. Lo que saca de
// un formulario (un enlace del panel, «atrás», cerrar sesión, cambiar de espacio) pasa por `salir`: sin cambios se hace enseguida;
// con cambios queda pendiente hasta que la persona confirme o cancele. Cancelar no toca nada: lo escrito sigue en el formulario.
// Confirmar tampoco desmarca: un formulario que sigue montado después de salir (el primer perfil del modo real, que la puerta dibuja
// en cualquier ruta) sigue con lo escrito y vuelve a preguntar. Para que el cambio de dirección que provoca la acción confirmada no
// vuelva a preguntar, quien navega deja un pase de un solo uso a ese destino (`dejarPasar`), que consume `debePreguntar`.

export type Guardia = {
  marcar: (id: string, sucio: boolean) => void;
  hayCambios: () => boolean;
  salir: (accion: () => void) => void;
  // Si hay una salida esperando confirmación: lo lee el diálogo.
  pendiente: () => boolean;
  confirmar: () => void;
  cancelar: () => void;
  dejarPasar: (destino: string) => void;
  // Si un cambio de dirección a `destino` tiene que preguntar. Consume el pase, sea o no de ese destino.
  debePreguntar: (destino: string) => boolean;
  suscribir: (oyente: () => void) => () => void;
};

export function crearGuardia(): Guardia {
  const sucios = new Set<string>();
  let pendiente: (() => void) | undefined;
  let pase: string | undefined;
  const oyentes = new Set<() => void>();
  const avisar = () => {
    for (const oyente of oyentes) oyente();
  };

  return {
    marcar(id, sucio) {
      if (sucio) sucios.add(id);
      else sucios.delete(id);
    },
    hayCambios: () => sucios.size > 0,
    // Una segunda salida mientras otra espera la reemplaza: vale la última que pidió la persona.
    salir(accion) {
      if (sucios.size === 0) return accion();
      pendiente = accion;
      avisar();
    },
    pendiente: () => pendiente !== undefined,
    confirmar() {
      const accion = pendiente;
      if (accion === undefined) return;
      pendiente = undefined;
      avisar();
      accion();
    },
    cancelar() {
      if (pendiente === undefined) return;
      pendiente = undefined;
      avisar();
    },
    dejarPasar(destino) {
      pase = destino;
    },
    debePreguntar(destino) {
      const pasa = pase === destino;
      pase = undefined;
      return !pasa && sucios.size > 0;
    },
    suscribir(oyente) {
      oyentes.add(oyente);
      return () => void oyentes.delete(oyente);
    },
  };
}

// La de la página: una sola, compartida por los formularios y `GuardiaDeNavegacion`.
export const guardia = crearGuardia();

export type Clic = { href: string | null; boton: number; abreOtraPestana: boolean; prevenido: boolean };

// El hash al que lleva un clic en un enlace, o `undefined` si el clic no cambia de pantalla dentro del panel: un enlace que no es
// `#/…`, el de la pantalla actual, otro botón del mouse, una tecla o un `target` que abre otra pestaña (ahí no se pierde nada), o
// un clic que otro ya atendió.
export function destinoDelClic({ href, boton, abreOtraPestana, prevenido }: Clic, hashActual: string): string | undefined {
  if (prevenido || boton !== 0 || abreOtraPestana || href === null || !href.startsWith('#/')) return undefined;
  return href === hashActual ? undefined : href;
}

type Campos = Record<string, string | readonly string[]>;

// Si lo escrito difiere de lo cargado, campo por campo, tal cual: un espacio de más o un campo borrado también cuentan, aunque
// después no se manden a M2. Las listas se comparan en orden: las del panel quedan siempre en el orden del contrato.
export function hayDiferencias<T extends Campos>(cargado: T, escrito: T): boolean {
  return Object.keys(cargado).some((clave) => {
    const antes = cargado[clave];
    const ahora = escrito[clave];
    if (typeof antes === 'string' || typeof ahora === 'string') return antes !== ahora;
    return antes?.length !== ahora?.length || antes.some((valor, indice) => valor !== ahora?.[indice]);
  });
}
