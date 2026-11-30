import { preparar } from '../entorno-real/preparar.js';
import { ENTORNO } from './entorno.js';

export default function prepararFrontKeycloak() {
  return preparar(ENTORNO);
}
