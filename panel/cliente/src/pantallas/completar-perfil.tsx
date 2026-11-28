import { useId, useState } from 'react';
import type { ApiM2 } from '../api/m2.js';
import { Titulo } from '../componentes/titulo.js';
import { Formulario } from '../componentes/formulario.js';
import { CamposDeCliente } from '../componentes/campos-de-cliente.js';
import { BotonAccion } from '../componentes/boton-accion.js';
import { usarAccion } from '../hooks/usar-accion.js';
import { usarGuardia } from '../hooks/usar-guardia.js';
import { hayDiferencias } from '../logica/guardia.js';
import { cuerpoDeAlta, validarCamposCliente, primerCampoConError, type CamposCliente } from '../logica/campos-cliente.js';
import { crearAltaPropia } from '../logica/primer-perfil.js';
import estilos from './completar-perfil.module.css';

// El primer perfil (spec 083, RF-2.1.83.3) con el diseño de la spec 119 (RF-2.1.119.1): la misma hoja de formulario que Mi perfil,
// con los mismos campos, validaciones y `Idempotency-Key` de antes. Lo escrito y sin enviar cuenta para el aviso de cambios sin
// guardar (spec 119, RNF-15.119.4): cerrar sesión o cambiar de espacio lo perderían.
const VACIOS: CamposCliente = { nombre: '', apellido: '', telefono: '', fechaNacimiento: '' };

export function CompletarPerfil({ api, sub, alCompletar }: { api: ApiM2; sub: string; alCompletar: () => void }) {
  const id = useId(); const [alta] = useState(() => crearAltaPropia(api, sub));
  const [campos, escribir] = useState<CamposCliente>(VACIOS);
  const [intentado, intentar] = useState(false);
  const { estado, esperando, enviar } = usarAccion({ ejecutar: async (_contexto, escritos: CamposCliente) => {
    await alta.enviar(cuerpoDeAlta(escritos)); alCompletar();
  }, aviso: 'Perfil creado.' });
  usarGuardia(estado.fase !== 'hecha' && hayDiferencias(VACIOS, campos));
  const enviarCampos = () => { intentar(true); const primero = primerCampoConError(validarCamposCliente(campos));
    if (primero) { document.getElementById(`${id}-${primero}`)?.focus(); return; } void enviar(campos); };
  return <><Titulo bajada="Completá tus datos para usar Mi cuenta.">Completar perfil</Titulo>
    <div className={estilos.completar}>
      <Formulario titulo="Tus datos" alEnviar={enviarCampos} error={estado.fase === 'fallida' ? estado.error : undefined}
        acciones={<BotonAccion tipo="submit" esperando={esperando} textoEsperando="Guardando…">Completar perfil</BotonAccion>}>
        <CamposDeCliente id={id} campos={campos} errores={intentado ? validarCamposCliente(campos) : {}}
          alCambiar={(campo, valor) => escribir(previos => ({ ...previos, [campo]: valor }))} />
      </Formulario>
    </div></>;
}
