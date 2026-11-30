// Adónde va el foco al cerrar un diálogo del operador (spec 155, RNF-15.155.5): al primero de los candidatos que esté en la página, se
// vea y esté habilitado. Si ninguno cumple, al último, que es el título de la sección (`tabIndex={-1}`) y siempre lo acepta. Hace falta
// porque `<dialog>` devuelve el foco al elemento que lo tenía al abrirse, aunque ya no exista (el «Levantar» de una lista recargada)
// o esté deshabilitado (tras un `401` del modo real), y entonces queda en `body`. Sin DOM: recibe lo que necesita mirar de cada uno.

export type Enfocable = {
  readonly isConnected: boolean;
  checkVisibility(opciones?: { visibilityProperty?: boolean }): boolean;
  focus(): void;
  // Solo lo tienen los controles; un título no.
  disabled?: boolean;
};

const sirve = (candidato: Enfocable) => candidato.isConnected && candidato.checkVisibility({ visibilityProperty: true }) && candidato.disabled !== true;

export function destinoDelFoco<T extends Enfocable>(candidatos: readonly (T | null | undefined)[]): T | undefined {
  for (const candidato of candidatos) if (candidato != null && sirve(candidato)) return candidato;
  return candidatos.at(-1) ?? undefined;
}
