import { preparar } from '../entorno-real/preparar.js';
import { ENTORNO } from './entorno.js';

// Levanta el entorno de la entrega desde cero (spec 120, RNF-07.120.3) y lo baja con `docker compose -p <proyecto> down -v` al final.
export default function prepararEntrega() {
  return preparar(ENTORNO);
}
