// El tema del panel (spec 119, RNF-15.119.2): sigue al sistema hasta que la persona elige claro u oscuro, y la elección se guarda en
// el navegador. Funciones puras: quien las usa pasa el almacén (`localStorage`) y si el sistema está en oscuro. Leer y escribir
// están protegidos: en una ventana privada o con los datos del sitio bloqueados, el almacén puede tirar error, y entonces el tema
// sigue al sistema sin avisar nada.

export type Tema = 'claro' | 'oscuro';

// La única clave que el rediseño agrega al almacenamiento del navegador (RNF-19.119.1).
export const CLAVE_TEMA = 'panel.tema';

export type AlmacenDeTema = Pick<Storage, 'getItem' | 'setItem'>;

const esTema = (valor: unknown): valor is Tema => valor === 'claro' || valor === 'oscuro';

// Manda la elección guardada; si no hay una válida, el sistema.
export function temaEfectivo(guardado: unknown, sistemaOscuro: boolean): Tema {
  if (esTema(guardado)) return guardado;
  return sistemaOscuro ? 'oscuro' : 'claro';
}

// La elección guardada, o `undefined` si no hay, si no es un tema o si el almacén falla.
export function leerTema(almacen: AlmacenDeTema | undefined): Tema | undefined {
  try {
    const valor = almacen?.getItem(CLAVE_TEMA);
    return esTema(valor) ? valor : undefined;
  } catch {
    return undefined;
  }
}

// Guarda la elección; `false` si no pudo (sin almacén o con uno que tira error).
export function guardarTema(almacen: AlmacenDeTema | undefined, tema: Tema): boolean {
  if (almacen === undefined) return false;
  try {
    almacen.setItem(CLAVE_TEMA, tema);
    return true;
  } catch {
    return false;
  }
}
