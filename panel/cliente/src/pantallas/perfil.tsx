import { useEffect, useId, useState } from 'react';
import type { ApiM2 } from '../api/m2.js';
import { Aviso } from '../componentes/aviso.js';
import { BotonAccion } from '../componentes/boton-accion.js';
import { CamposDeCliente } from '../componentes/campos-de-cliente.js';
import { EstadoPantalla } from '../componentes/estado-pantalla.js';
import { Formulario } from '../componentes/formulario.js';
import { Titulo } from '../componentes/titulo.js';
import type { Sesion } from '../fuentes/fuente-de-sesion.js';
import type { FuenteDeViajes } from '../fuentes/viajes-simulados.js';
import { usarAccion } from '../hooks/usar-accion.js';
import { usarCarga } from '../hooks/usar-carga.js';
import { usarGuardia } from '../hooks/usar-guardia.js';
import { calcularCambios, camposDePerfil, guardarCambios, validarEdicion } from '../logica/cambios.js';
import { hayDiferencias } from '../logica/guardia.js';
import { primerCampoConError, type CamposCliente } from '../logica/campos-cliente.js';
import { instante } from '../logica/historial.js';
import { perfilActual } from '../logica/perfil-actual.js';
import type { components } from '../generado/contrato.js';
import { TITULOS } from '../rutas.js';
import { CargarEjemplo } from './cargar-ejemplo.js';
import estilos from './perfil.module.css';

type Cliente = components['schemas']['Cliente'];
type Props = { api: ApiM2; viajes?: FuenteDeViajes | undefined; sesion: Sesion };

// El perfil de quien tiene la sesión (RF-2.1.8, RF-2.1.9): se carga con `obtenerCliente` y se edita con `actualizarCliente`,
// que recibe solo lo modificado. El CONDUCTOR llega acá también y ve el error de M2.
export function Perfil({ api, viajes, sesion }: Props) {
  const { estado, reintentar } = usarCarga((senal) => api.obtenerCliente(sesion.sub, { senal }), [api, sesion.sub]);

  return (
    <>
      <Titulo bajada="Tus datos de contacto y los de tu cuenta en M2.">{TITULOS.perfil}</Titulo>
      <EstadoPantalla estado={estado} vacio="No hay perfil para mostrar." alReintentar={reintentar}>
        {(perfil) => <EditarPerfil key={perfil.clienteId} api={api} viajes={viajes} inicial={perfil} />}
      </EstadoPantalla>
    </>
  );
}

function EditarPerfil({ api, viajes, inicial }: { api: ApiM2; viajes?: FuenteDeViajes | undefined; inicial: Cliente }) {
  const id = useId();
  // El perfil de M2: el que se cargó, o el que devolvió el último guardado.
  const [perfil, setPerfil] = useState(inicial);
  const [campos, setCampos] = useState<CamposCliente>(() => camposDePerfil(inicial));
  const [intentado, setIntentado] = useState(false);
  const errores = intentado ? validarEdicion(perfil, campos) : {};

  // El nombre del encabezado (spec 119, RNF-15.119.7): el del perfil cargado y, después de guardar, el que devolvió M2.
  useEffect(() => perfilActual.publicar(perfil), [perfil]);

  const { estado, esperando, enviar, reintentar, reiniciar } = usarAccion({
    ejecutar: async ({ senal }, escritos: CamposCliente) => {
      const resultado = await guardarCambios(api, perfil, escritos, { senal });
      if (resultado.tipo === 'guardado') {
        setPerfil(resultado.perfil);
        setCampos(camposDePerfil(resultado.perfil));
        setIntentado(false);
      }
      return resultado;
    },
    aviso: (resultado) => (resultado.tipo === 'guardado' ? 'Perfil guardado.' : 'No hay cambios que guardar.'),
  });

  const alEnviar = () => {
    setIntentado(true);
    const primero = primerCampoConError(validarEdicion(perfil, campos));
    if (primero !== undefined) return document.getElementById(`${id}-${primero}`)?.focus();
    void enviar(campos);
  };

  // Seguir escribiendo después de guardar borra el aviso viejo; lo escrito no se toca.
  const alCambiar = (campo: keyof CamposCliente, valor: string) => {
    if (estado.fase === 'hecha') reiniciar();
    setCampos((previos) => ({ ...previos, [campo]: valor }));
  };

  const descartar = () => {
    if (esperando) return;
    reiniciar();
    setIntentado(false);
    setCampos(camposDePerfil(perfil));
  };

  const hayCambios = calcularCambios(perfil, campos) !== undefined;
  // La guardia mira lo escrito tal cual, no lo que se mandaría: un espacio de más o una fecha borrada también se perderían al salir
  // (spec 119, RNF-15.119.4). Guardar bien deja los campos iguales al perfil que devolvió M2.
  usarGuardia(hayDiferencias(camposDePerfil(perfil), campos));
  // Un 400 se corrige escribiendo otra cosa; repetir el mismo pedido solo sirve si M2 no contestó o falló por su cuenta.
  const error = estado.fase === 'fallida' ? estado.error : undefined;
  const sePuedeReintentar = error !== undefined && (error.sinRespuesta || error.estado >= 500);

  return (
    <div className={estilos.perfil}>
      <section className={estilos.datos} aria-label="Datos de M2">
        <dl className={estilos.filas}>
          <div className={estilos.fila}>
            <dt>Estado</dt>
            {/* Con palabras y un punto de color, como la franja de estado de la maqueta de #119; el valor del contrato está en el
                detalle técnico. */}
            <dd>
              <span className={perfil.estado === 'ACTIVO' ? estilos.activo : estilos.bloqueado}>
                {perfil.estado === 'ACTIVO' ? 'Cuenta activa' : 'Cuenta bloqueada'}
              </span>
            </dd>
          </div>
          <div className={estilos.fila}>
            <dt>Identificador</dt>
            <dd className={estilos.dato}>{perfil.clienteId}</dd>
          </div>
          <div className={estilos.fila}>
            <dt>Creado</dt>
            <dd className={estilos.dato}>{instante(perfil.creadoEn)}</dd>
          </div>
          <div className={estilos.fila}>
            <dt>Actualizado</dt>
            <dd className={estilos.dato}>{instante(perfil.actualizadoEn)}</dd>
          </div>
        </dl>
      </section>

      <Formulario
        titulo="Datos del perfil"
        alEnviar={alEnviar}
        error={error}
        alReintentar={sePuedeReintentar ? reintentar : undefined}
        acciones={
          <>
            <BotonAccion variante="contorno" esperando={false} onClick={descartar}>
              {hayCambios ? 'Descartar cambios' : 'Restablecer'}
            </BotonAccion>
            <BotonAccion tipo="submit" esperando={esperando} textoEsperando="Guardando…">
              Guardar cambios
            </BotonAccion>
          </>
        }
      >
        <CamposDeCliente id={id} campos={campos} errores={errores} alCambiar={alCambiar} />
      </Formulario>
      <Aviso estado={estado} />
      {viajes && <CargarEjemplo api={api} viajes={viajes} clienteId={perfil.clienteId} />}
    </div>
  );
}
