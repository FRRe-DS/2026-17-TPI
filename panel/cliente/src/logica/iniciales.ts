// Las iniciales del círculo del encabezado (spec 119, RNF-15.119.7): la primera letra del nombre y la del apellido, en mayúsculas.
// Se normaliza a NFC para que una tilde escrita aparte (A + ◌́) quede en la misma letra, y se recorre por punto de código para no
// partir un carácter en dos.

function primeraLetra(texto: string): string {
  const [letra] = Array.from(texto.trim().normalize('NFC'));
  return letra === undefined ? '' : letra.toLocaleUpperCase('es');
}

export const iniciales = (nombre: string, apellido: string): string => primeraLetra(nombre) + primeraLetra(apellido);
