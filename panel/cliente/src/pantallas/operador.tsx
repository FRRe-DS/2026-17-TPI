import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ErrorDeApi, type DatosDeError } from '../api/errores.js';
import type { ApiM2 } from '../api/m2.js';
import { Aviso } from '../componentes/aviso.js';
import { BotonAccion } from '../componentes/boton-accion.js';
import { BuscarCliente } from '../componentes/buscar-cliente.js';
import { DialogoConfirmar } from '../componentes/dialogo-confirmar.js';
import { ErrorDeM2 } from '../componentes/error-de-m2.js';
import { EstadoPantalla } from '../componentes/estado-pantalla.js';
import { FichaDeCuenta } from '../componentes/ficha-de-cuenta.js';
import { Campo, Formulario } from '../componentes/formulario.js';
import { IdentidadDelCliente } from '../componentes/identidad-del-cliente.js';
import { Paginacion } from '../componentes/paginacion.js';
import { Titulo } from '../componentes/titulo.js';
import { usarAccion } from '../hooks/usar-accion.js';
import { usarCarga } from '../hooks/usar-carga.js';
import { usarBloqueoNuevo } from '../hooks/usar-bloqueo-nuevo.js';
import { usarGuardia } from '../hooks/usar-guardia.js';
import type { components } from '../generado/contrato.js';
import { accionDelDialogo, AVISO_ALTA_INCIERTA, trasElErrorDelAlta } from '../logica/bloqueo-nuevo.js';
import {
  BLOQUEO_NUEVO,
  cuerpoDeBloqueo,
  cuerpoDeLevantamiento,
  LARGO_MAXIMO_MOTIVO,
  mensajeDeBloqueo,
  nombreDelCliente,
  nombreParaConfirmar,
  resumenDeBloqueo,
  validarLevantamiento,
  type CamposBloqueo,
  type NombreDelCliente,
} from '../logica/bloqueos.js';
import { estadoDeBloqueo } from '../logica/cuenta.js';
import { destinoDelFoco } from '../logica/foco.js';
import { hayDiferencias } from '../logica/guardia.js';
import { instante } from '../logica/historial.js';
import { TAMANO_DE_PAGINA } from '../logica/paginacion.js';
import { TITULOS } from '../rutas.js';
import estilos from './operador.module.css';

type Bloqueo = components['schemas']['Bloqueo'];

// Un `400` o un `409` se corrige o se abandona; repetir el mismo pedido solo sirve si M2 no contestó o falló por su cuenta.
const sePuedeReintentar = (error: DatosDeError | undefined) => error !== undefined && (error.sinRespuesta || error.estado >= 500);

// La vista del operador (RF-2.6.6): busca un cliente por su UUID, muestra su estado de cuenta y su historial de bloqueos, bloquea y
// levanta. Tras cada acción vuelve a pedir el estado a M2, así lo que se ve es lo que M2 tiene.
export function Operador({ api }: { api: ApiM2 }) {
  const [clienteId, setClienteId] = useState<string | undefined>();

  return (
    <>
      <Titulo>{TITULOS.operador}</Titulo>
      <div className={estilos.operador}>
        <BuscarCliente titulo="Buscar un cliente" boton="Buscar" alBuscar={setClienteId} />
        {clienteId !== undefined && <BloqueosDelCliente key={clienteId} api={api} clienteId={clienteId} />}
      </div>
    </>
  );
}

function BloqueosDelCliente({ api, clienteId }: { api: ApiM2; clienteId: string }) {
  const [version, setVersion] = useState(0);
  const [pagina, setPagina] = useState(0);
  const recargar = () => setVersion((actual) => actual + 1);

  // A quién se consulta (RF-2.6.155.1): solo el nombre y el apellido entran al estado. No depende de `version`, porque bloquear o
  // levantar no cambia el nombre. No se publica para el encabezado, que sigue mostrando al operador (RNF-19.155.1).
  const perfil = usarCarga(async (senal) => nombreDelCliente(await api.obtenerCliente(clienteId, { senal })), [api, clienteId]);
  const cuenta = usarCarga((senal) => api.obtenerEstadoCuenta(clienteId, { senal }), [api, clienteId, version]);
  // Sin cliente (404), la ficha ya lo dice con «No hay un cliente con ese UUID.»: la identidad no repite el error.
  const sinCliente = cuenta.estado.fase === 'error' && cuenta.estado.error.estado === 404;
  const historial = usarCarga(
    (senal) => api.listarBloqueos(clienteId, { page: pagina, size: TAMANO_DE_PAGINA }, { senal }),
    [api, clienteId, pagina, version],
    (datos) => datos.totalElementos === 0,
  );

  // «Levantar»: un solo formulario abierto a la vez, dentro de la fila del bloqueo. Su aviso y su error viven acá, no en la fila,
  // porque la fila desaparece al recargar la lista.
  const [levantando, setLevantando] = useState<string | undefined>();
  const [motivo, setMotivo] = useState('');
  const [intentado, setIntentado] = useState(false);
  const levantar = usarAccion({
    ejecutar: async ({ senal }, bloqueoId: string, escrito: string) => {
      try {
        const levantado = await api.levantarBloqueo(clienteId, bloqueoId, cuerpoDeLevantamiento({ motivo: escrito }), { senal });
        setLevantando(undefined);
        setMotivo('');
        setIntentado(false);
        recargar();
        return levantado;
      } catch (error) {
        // Un 409 o un 404 dicen que lo que se ve está viejo: se vuelve a pedir, y el error queda a la vista.
        if (error instanceof ErrorDeApi && (error.estado === 409 || error.estado === 404)) recargar();
        throw error;
      }
    },
    aviso: 'Bloqueo levantado.',
  });
  const errorAlLevantar = levantar.estado.fase === 'fallida' ? levantar.estado.error : undefined;

  const abrirLevantar = (bloqueoId: string) => {
    levantar.reiniciar();
    setMotivo('');
    setIntentado(false);
    setLevantando(bloqueoId);
  };
  const cerrarLevantar = () => {
    if (levantar.esperando) return;
    levantar.reiniciar();
    setLevantando(undefined);
  };
  const enviarLevantar = () => {
    setIntentado(true);
    if (levantando === undefined || validarLevantamiento({ motivo }).motivo !== undefined) return;
    void levantar.enviar(levantando, motivo);
  };

  return (
    <div className={estilos.cliente}>
      {!sinCliente && <IdentidadDelCliente clienteId={clienteId} estado={perfil.estado} alReintentar={perfil.reintentar} />}
      <EstadoPantalla
        estado={cuenta.estado}
        vacio="No hay estado de cuenta para mostrar."
        alReintentar={cuenta.reintentar}
        errorPropio={(error) =>
          error.estado === 404 ? (
            <div role="alert">
              <ErrorDeM2 error={error} mensaje="No hay un cliente con ese UUID." />
            </div>
          ) : undefined
        }
      >
        {(datos) => <FichaDeCuenta cuenta={datos} />}
      </EstadoPantalla>

      {cuenta.estado.fase !== 'error' && (
        <>
          <NuevoBloqueo
            api={api}
            clienteId={clienteId}
            perfil={perfil.estado.fase === 'listo' ? perfil.estado.datos : undefined}
            alCrear={() => {
              setPagina(0);
              recargar();
            }}
          />
          <Aviso estado={levantar.estado} />
          {errorAlLevantar !== undefined && (
            <div role="alert" className={estilos.errorAlLevantar}>
              <ErrorDeM2
                error={errorAlLevantar}
                mensaje={mensajeDeBloqueo(errorAlLevantar)}
                alReintentar={sePuedeReintentar(errorAlLevantar) ? levantar.reintentar : undefined}
              />
            </div>
          )}
          <h2 className={estilos.subtitulo}>Historial de bloqueos</h2>
          <EstadoPantalla estado={historial.estado} vacio="Este cliente nunca tuvo bloqueos." alReintentar={historial.reintentar}>
            {(datos) => (
              <section className={estilos.hoja} aria-label="Bloqueos">
                {datos.items.length === 0 ? (
                  <div className={estilos.vacia}>
                    <p>Esta página quedó vacía.</p>
                    <BotonAccion esperando={false} variante="contorno" onClick={() => setPagina(0)}>
                      Ir a la primera página
                    </BotonAccion>
                  </div>
                ) : (
                  <ul className={estilos.lista}>
                    {datos.items.map((bloqueo) => (
                      <FilaDeBloqueo
                        key={bloqueo.bloqueoId}
                        bloqueo={bloqueo}
                        abierta={levantando === bloqueo.bloqueoId}
                        alAbrir={() => abrirLevantar(bloqueo.bloqueoId)}
                        formulario={
                          <FormularioDeLevantar
                            motivo={motivo}
                            alCambiar={setMotivo}
                            error={intentado ? validarLevantamiento({ motivo }).motivo : undefined}
                            esperando={levantar.esperando}
                            alEnviar={enviarLevantar}
                            alCancelar={cerrarLevantar}
                          />
                        }
                      />
                    ))}
                  </ul>
                )}
                <Paginacion pagina={datos} alCambiar={setPagina} nombre="bloqueos" />
              </section>
            )}
          </EstadoPantalla>
        </>
      )}
    </div>
  );
}

const NOMBRE_DEL_ESTADO = { vigente: 'VIGENTE', levantado: 'LEVANTADO', vencido: 'VENCIDO' } as const;

function FilaDeBloqueo({ bloqueo, abierta, alAbrir, formulario }: { bloqueo: Bloqueo; abierta: boolean; alAbrir: () => void; formulario: ReactNode }) {
  const estado = estadoDeBloqueo(bloqueo);
  return (
    <li className={estilos.bloqueo}>
      <div className={estilos.cabeza}>
        <div className={estilos.contenido}>
          <p className={estilos.nombre}>
            <span className={estado === 'vigente' ? estilos.vigente : estilos.cerrado}>{NOMBRE_DEL_ESTADO[estado]}</span>
            <span>{bloqueo.motivo}</span>
          </p>
          <p className={estilos.dato}>
            Desde {instante(bloqueo.desde ?? bloqueo.creadoEn)}
            {bloqueo.hasta !== undefined && ` · hasta ${instante(bloqueo.hasta)}`} · registrado por {bloqueo.creadoPor}
          </p>
          {bloqueo.levantadoEn !== undefined && (
            <p className={estilos.dato}>
              Levantado el {instante(bloqueo.levantadoEn)} por {bloqueo.levantadoPor ?? 'sin dato'}
              {bloqueo.motivoLevantamiento !== undefined && ` · ${bloqueo.motivoLevantamiento}`}
            </p>
          )}
        </div>
        {estado === 'vigente' && !abierta && (
          <BotonAccion esperando={false} variante="peligro" onClick={alAbrir}>
            Levantar<span className={estilos.oculto}> el bloqueo «{bloqueo.motivo}»</span>
          </BotonAccion>
        )}
      </div>
      {abierta && formulario}
    </li>
  );
}

type PropsLevantar = {
  motivo: string;
  alCambiar: (motivo: string) => void;
  error: string | undefined;
  esperando: boolean;
  alEnviar: () => void;
  alCancelar: () => void;
};

function FormularioDeLevantar({ motivo, alCambiar, error, esperando, alEnviar, alCancelar }: PropsLevantar) {
  const id = useId();
  // El foco pasa al campo al abrirse: quien tocó «Levantar» sigue donde estaba, no se pierde.
  useEffect(() => document.getElementById(`${id}-motivo`)?.focus(), [id]);
  return (
    <Formulario
      titulo="Levantar el bloqueo"
      alEnviar={alEnviar}
      acciones={
        <>
          <BotonAccion variante="contorno" esperando={false} onClick={alCancelar}>
            Cancelar
          </BotonAccion>
          <BotonAccion tipo="submit" variante="peligro" esperando={esperando} textoEsperando="Levantando…">
            Levantar bloqueo
          </BotonAccion>
        </>
      }
    >
      <Campo
        id={`${id}-motivo`}
        numero={1}
        etiqueta="Motivo del levantamiento"
        valor={motivo}
        alCambiar={alCambiar}
        error={error}
        ayuda={`${motivo.trim().length} de ${LARGO_MAXIMO_MOTIVO} caracteres.`}
        multilinea
        autoComplete="off"
      />
    </Formulario>
  );
}

// El alta de un bloqueo con confirmación (spec 155, plan, Alta de un bloqueo). «Bloquear cliente» valida y abre el diálogo con a quién,
// por qué y hasta cuándo; solo «Bloquear» llama a M2, con la `Idempotency-Key` del formulario. Si la respuesta es incierta, los campos
// quedan trabados y solo se reintenta lo mismo (RF-2.6.155.9). Al cerrarse el diálogo, el foco va a un destino que exista (RNF-15.155.5).
function NuevoBloqueo({ api, clienteId, perfil, alCrear }: { api: ApiM2; clienteId: string; perfil: NombreDelCliente | undefined; alCrear: () => void }) {
  const id = useId();
  const alta = usarBloqueoNuevo({
    crear: (campos, clave, senal) => api.crearBloqueo(clienteId, cuerpoDeBloqueo(campos), clave, { senal }),
    alCrear,
  });
  const { estado } = alta;
  usarGuardia(hayDiferencias(BLOQUEO_NUEVO, estado.campos));

  const titulo = useRef<HTMLHeadingElement>(null);
  const bloquear = useRef<HTMLButtonElement>(null);
  const reintentarDelFormulario = useRef<HTMLButtonElement>(null);
  // Quién abrió el diálogo: «Bloquear cliente» o el «Reintentar» del formulario.
  const abrio = useRef<'bloquear' | 'reintentar'>('bloquear');
  const campo = (nombre: keyof CamposBloqueo) => document.getElementById(`${id}-${nombre}`) as HTMLInputElement | null;

  const alEnviar = () => {
    abrio.current = 'bloquear';
    const errores = alta.pedir();
    if (errores.motivo !== undefined) campo('motivo')?.focus();
    else if (errores.hasta !== undefined) campo('hasta')?.focus();
  };
  const reabrir = () => {
    abrio.current = 'reintentar';
    alta.reabrir();
  };

  // Después del render en que el diálogo se cierra (y de que `<dialog>` devuelva el foco a quien lo abrió, si existe), el foco va al
  // primero que esté en pantalla y habilitado: el campo con error, quien abrió el diálogo, el «Reintentar» del formulario, «Bloquear
  // cliente» y, por último, el título (RNF-15.155.5).
  const estabaAbierto = useRef(false);
  useEffect(() => {
    const seCerro = estabaAbierto.current && !estado.dialogoAbierto;
    estabaAbierto.current = estado.dialogoAbierto;
    if (!seCerro) return;
    const { motivo, hasta } = estado.erroresDeCampo;
    const conError = motivo !== undefined ? campo('motivo') : hasta !== undefined ? campo('hasta') : null;
    const queAbrio = abrio.current === 'reintentar' ? reintentarDelFormulario.current : bloquear.current;
    destinoDelFoco([conError, queAbrio, reintentarDelFormulario.current, bloquear.current, titulo.current])?.focus();
  });

  const inciertoCerrado = estado.fase === 'incierto' && !estado.dialogoAbierto;
  const { error } = estado;
  const mensajeDelError = estado.fase === 'incierto' ? AVISO_ALTA_INCIERTA : error === undefined ? undefined : mensajeDeBloqueo(error);
  const resumen = resumenDeBloqueo(estado.campos);

  return (
    <>
      <Formulario
        titulo="Bloquear al cliente"
        refDelTitulo={titulo}
        alEnviar={alEnviar}
        error={inciertoCerrado ? error : undefined}
        mensajeDelError={AVISO_ALTA_INCIERTA}
        alReintentar={reabrir}
        refReintentar={reintentarDelFormulario}
        acciones={
          <BotonAccion ref={bloquear} tipo="submit" variante="peligro" esperando={false} deshabilitado={estado.camposTrabados}>
            Bloquear cliente
          </BotonAccion>
        }
      >
        <Campo
          id={`${id}-motivo`}
          numero={1}
          etiqueta="Motivo"
          valor={estado.campos.motivo}
          alCambiar={(motivo) => alta.cambiar({ motivo })}
          error={estado.erroresDeCampo.motivo}
          ayuda={`${estado.campos.motivo.trim().length} de ${LARGO_MAXIMO_MOTIVO} caracteres.`}
          multilinea
          autoComplete="off"
          deshabilitado={estado.camposTrabados}
        />
        <Campo
          id={`${id}-hasta`}
          numero={2}
          etiqueta="Fin del bloqueo (opcional, hora local)"
          valor={estado.campos.hasta}
          alCambiar={(hasta) => alta.cambiar({ hasta })}
          error={estado.erroresDeCampo.hasta}
          ayuda="Sin fecha, el bloqueo dura hasta que se levante."
          tipo="datetime-local"
          autoComplete="off"
          deshabilitado={estado.camposTrabados}
        />
      </Formulario>
      <Aviso estado={estado.aviso === undefined ? SIN_AVISO : { fase: 'hecha', aviso: estado.aviso, resultado: undefined }} />
      <DialogoConfirmar
        abierto={estado.dialogoAbierto}
        titulo="Confirmar el bloqueo"
        confirmar="Bloquear"
        textoEsperando="Bloqueando…"
        estado={accionDelDialogo(estado)}
        mensajeDelError={mensajeDelError}
        trasElError={trasElErrorDelAlta(estado)}
        alConfirmar={estado.fase === 'incierto' ? alta.reintentar : alta.confirmar}
        alCancelar={alta.cancelar}
      >
        <dl className={estilos.resumen}>
          <div>
            <dt>Cliente</dt>
            <dd>{nombreParaConfirmar(perfil, clienteId)}</dd>
          </div>
          <div>
            <dt>Motivo</dt>
            <dd>{resumen.motivo}</dd>
          </div>
          <div>
            <dt>Fin</dt>
            <dd>{resumen.vigencia}</dd>
          </div>
        </dl>
      </DialogoConfirmar>
    </>
  );
}

const SIN_AVISO = { fase: 'inactiva' } as const;
