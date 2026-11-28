import { useSyncExternalStore } from 'react';
import { guardarTema, leerTema, temaEfectivo, type AlmacenDeTema, type Tema } from '../logica/tema.js';

// El tema que se ve, en el atributo `data-tema` de `<html>`, que es lo único que mira el CSS (spec 119, plan, Tema). Un solo
// estado para toda la página: lo inicia `main.tsx` antes del primer render, el selector de tema lo cambia con `elegir` y, mientras
// la persona no eligió, sigue los cambios del sistema.

const CONSULTA_OSCURO = '(prefers-color-scheme: dark)';

type EstadoDeTema = { tema: Tema; elegido: Tema | undefined };

let estado: EstadoDeTema = { tema: 'claro', elegido: undefined };
const oyentes = new Set<() => void>();

// Acceder a `localStorage` puede tirar error por sí solo (datos del sitio bloqueados): sin almacén, el tema sigue al sistema.
function almacenLocal(): AlmacenDeTema | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

const consultaOscuro = (): MediaQueryList | undefined => window.matchMedia?.(CONSULTA_OSCURO);

function aplicar(elegido: Tema | undefined): void {
  const tema = temaEfectivo(elegido, consultaOscuro()?.matches ?? false);
  document.documentElement.dataset.tema = tema;
  if (tema === estado.tema && elegido === estado.elegido) return;
  estado = { tema, elegido };
  for (const oyente of oyentes) oyente();
}

let iniciado = false;

// Pone `data-tema` según lo guardado o el sistema, y desde ahí sigue al sistema mientras no haya elección. Se llama una vez, antes
// del primer render, para que la página no aparezca un instante en el otro tema.
export function iniciarTema(): void {
  if (iniciado) return;
  iniciado = true;
  aplicar(leerTema(almacenLocal()));
  consultaOscuro()?.addEventListener('change', () => {
    if (estado.elegido === undefined) aplicar(undefined);
  });
}

// La elección de la persona: se guarda si se puede y se aplica igual, aunque no se haya podido guardar.
export function elegirTema(tema: Tema): void {
  guardarTema(almacenLocal(), tema);
  aplicar(tema);
}

const suscribir = (oyente: () => void) => {
  oyentes.add(oyente);
  return () => void oyentes.delete(oyente);
};
const leerEstado = () => estado;

// Para el selector de tema: el que se ve, el elegido (`undefined` si sigue al sistema) y cómo elegir.
export function usarTema(): EstadoDeTema & { elegir: (tema: Tema) => void } {
  const actual = useSyncExternalStore(suscribir, leerEstado, leerEstado);
  return { ...actual, elegir: elegirTema };
}
