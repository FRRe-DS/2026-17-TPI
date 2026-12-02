import { useEffect, useId, useRef, useState } from 'react';
import { ErrorDeApi } from '../api/errores.js';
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
  trasFalloDeLevantamiento,
  validarLevantamiento,
  type CamposBloqueo,
  type NombreDelCliente,
} from '../logica/bloqueos.js';
import { estadoDeBloqueo } from '../logica/cuenta.js';
import { destinoDelFoco } from '../logica/foco.js';
import { guardia, hayDiferencias } from '../logica/guardia.js';
import { instante } from '../logica/historial.js';
import { TAMANO_DE_PAGINA } from '../logica/paginacion.js';
import { TITULOS } from '../rutas.js';
import estilos from './operador.module.css';

type Bloqueo = components['schemas']['Bloqueo'];


// La vista del operador (RF-2.6.6): busca un cliente por su UUID, muestra su estado de cuenta y su historial de bloqueos, bloquea y
// levanta. Tras cada acción vuelve a pedir el estado a M2, así lo que se ve es lo que M2 tiene.
export function Operador({ api }: { api: ApiM2 }) {
  const [clienteId, setClienteId] = useState<string | undefined>();
  // Si se consulta otro UUID con cambios sin guardar (incluida la fase `incierto`), pasa por la guardia antes de desmontar (RNF-15.155.6).
  const buscar = (nuevoId: string) => {
    if (nuevoId === clienteId) return;
    guardia.salir(() => setClienteId(nuevoId));
  };

  return (
    <>
      <Titulo>{TITULOS.operador}</Titulo>
      <div className={estilos.operador}>
        <BuscarCliente titulo="Buscar un cliente" boton="Buscar" alBuscar={buscar} />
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
  // Si la cuenta ya cargó al menos una vez, una falla al recargar no desmonta `NuevoBloqueo` (conserva su Idempotency-Key, #171).
  const [cuentaCargada, setCuentaCargada] = useState(false);
  useEffect(() => {
    if (cuenta.estado.fase === 'listo') setCuentaCargada(true);
  }, [cuenta.estado.fase]);
  // Sin cliente (404), la ficha ya lo dice con «No hay un cliente con ese UUID.»: la identidad no repite el error.
  const sinCliente = cuenta.estado.fase === 'error' && cuenta.estado.error.estado === 404;
  const historial = usarCarga(
    (senal) => api.listarBloqueos(clienteId, { page: pagina, size: TAMANO_DE_PAGINA }, { senal }),
    [api, clienteId, pagina, version],
    (datos) => datos.totalElementos === 0,
  );

  // «Levantar» (RF-2.6.155.4): un diálogo con el motivo del bloqueo y el campo del motivo del levantamiento. Lo escrito vive acá
  // mientras el diálogo está abierto y se descarta al cerrarlo (RF-2.6.155.5).
  const [levantando, setLevantando] = useState<Bloqueo | undefined>();
  const [motivo, setMotivo] = useState('');
  const [intentado, setIntentado] = useState(false);
  usarGuardia(levantando !== undefined && motivo !== '');
  const id = useId();
  const tituloDelHistorial = useRef<HTMLHeadingElement>(null);
  // El «Levantar» que abrió el diálogo, y si se cerró por un éxito: entonces el botón ya no existe y el foco va al historial.
  const queAbrio = useRef<HTMLButtonElement | null>(null);
  const levantado = useRef(false);

  const levantar = usarAccion({
    ejecutar: async ({ senal }, bloqueoId: string, escrito: string) => {
      try {
        const resultado = await api.levantarBloqueo(clienteId, bloqueoId, cuerpoDeLevantamiento({ motivo: escrito }), { senal });
        levantado.current = true;
        setLevantando(undefined);
        setMotivo('');
        setIntentado(false);
        recargar();
        return resultado;
      } catch (error) {
        // Un 404 o un 409 dicen que lo que se ve está viejo: se vuelve a pedir, y el error queda en el diálogo (RF-2.6.155.7). Un 2xx que
        // no se pudo leer también: el levantamiento pudo aplicarse, y la lista lo muestra.
        if (error instanceof ErrorDeApi && (error.estado === 404 || error.estado === 409 || (error.estado >= 200 && error.estado < 300))) recargar();
        throw error;
      }
    },
    aviso: 'Bloqueo levantado.',
  });
  const errorAlLevantar = levantar.estado.fase === 'fallida' ? levantar.estado.error : undefined;

  const abrirLevantar = (bloqueo: Bloqueo, boton: HTMLButtonElement | null) => {
    levantar.reiniciar();
    queAbrio.current = boton;
    levantado.current = false;
    setMotivo('');
    setIntentado(false);
    setLevantando(bloqueo);
  };
  // «Cancelar» o Escape: cierra sin llamar a M2 y descarta lo escrito. Mientras espera no hace nada.
  const cerrarLevantar = () => {
    if (levantar.esperando) return;
    levantar.reiniciar();
    setLevantando(undefined);
    setMotivo('');
    setIntentado(false);
  };
  // «Levantar» en el diálogo: valida y manda. También tras un 400 (corregir) o un 5xx (reintentar), con lo que haya en el campo.
  const enviarLevantar = () => {
    setIntentado(true);
    if (levantando === undefined || validarLevantamiento({ motivo }).motivo !== undefined) return document.getElementById(`${id}-motivo`)?.focus();
    void levantar.enviar(levantando.bloqueoId, motivo);
  };

  // Al cerrarse el diálogo, el foco va al «Levantar» que lo abrió si sigue en pantalla, o al título del historial (RNF-15.155.5).
  const estabaAbierto = useRef(false);
  useEffect(() => {
    const seCerro = estabaAbierto.current && levantando === undefined;
    estabaAbierto.current = levantando !== undefined;
    if (!seCerro) return;
    const candidatos = levantado.current ? [tituloDelHistorial.current] : [queAbrio.current, tituloDelHistorial.current];
    destinoDelFoco(candidatos)?.focus();
  });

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

      {!sinCliente && (cuenta.estado.fase !== 'error' || cuentaCargada) && (
        <>
          <NuevoBloqueo
            api={api}
            clienteId={clienteId}
            perfil={perfil.estado.fase === 'listo' ? perfil.estado.datos : undefined}
            cargandoPerfil={perfil.estado.fase === 'cargando'}
            alCrear={() => {
              setPagina(0);
              recargar();
            }}
          />
          <Aviso estado={levantar.estado.fase === 'hecha' ? levantar.estado : SIN_AVISO} />
        </>
      )}
      {cuenta.estado.fase !== 'error' && (
        <>
          <h2 ref={tituloDelHistorial} tabIndex={-1} className={estilos.subtitulo}>
            Historial de bloqueos
          </h2>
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
                  <ul className={estilos.lista} data-escalonar>
                    {datos.items.map((bloqueo) => (
                      <FilaDeBloqueo key={bloqueo.bloqueoId} bloqueo={bloqueo} alAbrir={(boton) => abrirLevantar(bloqueo, boton)} />
                    ))}
                  </ul>
                )}
                <Paginacion pagina={datos} alCambiar={setPagina} nombre="bloqueos" />
              </section>
            )}
          </EstadoPantalla>
        </>
      )}

      <DialogoConfirmar
        abierto={levantando !== undefined}
        titulo="Levantar el bloqueo"
        confirmar="Levantar"
        textoEsperando="Levantando…"
        estado={levantar.estado.fase === 'hecha' ? SIN_AVISO : levantar.estado}
        mensajeDelError={errorAlLevantar === undefined ? undefined : mensajeDeBloqueo(errorAlLevantar)}
        trasElError={errorAlLevantar === undefined ? undefined : trasFalloDeLevantamiento(errorAlLevantar)}
        alConfirmar={enviarLevantar}
        alCancelar={cerrarLevantar}
        campo={
          <Campo
            id={`${id}-motivo`}
            etiqueta="Motivo del levantamiento"
            valor={motivo}
            alCambiar={setMotivo}
            error={intentado ? validarLevantamiento({ motivo }).motivo : undefined}
            ayuda={`${motivo.trim().length} de ${LARGO_MAXIMO_MOTIVO} caracteres.`}
            multilinea
            autoComplete="off"
          />
        }
      >
        <dl className={estilos.resumen}>
          <div>
            <dt>Bloqueo</dt>
            <dd>{levantando?.motivo}</dd>
          </div>
        </dl>
      </DialogoConfirmar>
    </div>
  );
}

const NOMBRE_DEL_ESTADO = { vigente: 'VIGENTE', levantado: 'LEVANTADO', vencido: 'VENCIDO' } as const;

function FilaDeBloqueo({ bloqueo, alAbrir }: { bloqueo: Bloqueo; alAbrir: (boton: HTMLButtonElement | null) => void }) {
  const estado = estadoDeBloqueo(bloqueo);
  const boton = useRef<HTMLButtonElement>(null);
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
        {estado === 'vigente' && (
          <BotonAccion ref={boton} esperando={false} variante="peligro" onClick={() => alAbrir(boton.current)}>
            Levantar<span className={estilos.oculto}> el bloqueo «{bloqueo.motivo}»</span>
          </BotonAccion>
        )}
      </div>
    </li>
  );
}

// El alta de un bloqueo con confirmación (spec 155, plan, Alta de un bloqueo). «Bloquear cliente» valida y abre el diálogo con a quién,
// por qué y hasta cuándo; solo «Bloquear» llama a M2, con la `Idempotency-Key` del formulario. Si la respuesta es incierta, los campos
// quedan trabados y solo se reintenta lo mismo (RF-2.6.155.9). Al cerrarse el diálogo, el foco va a un destino que exista (RNF-15.155.5).
function NuevoBloqueo({
  api,
  clienteId,
  perfil,
  cargandoPerfil,
  alCrear,
}: {
  api: ApiM2;
  clienteId: string;
  perfil: NombreDelCliente | undefined;
  cargandoPerfil: boolean;
  alCrear: () => void;
}) {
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
  const confirmarBloqueo = () => {
    if (cargandoPerfil) return;
    if (estado.fase === 'incierto') alta.reintentar();
    else alta.confirmar();
  };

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
        confirmarDeshabilitado={cargandoPerfil}
        alConfirmar={confirmarBloqueo}
        alCancelar={alta.cancelar}
      >
        <dl className={estilos.resumen}>
          <div>
            <dt>Cliente</dt>
            <dd>{cargandoPerfil ? 'Cargando nombre…' : nombreParaConfirmar(perfil, clienteId)}</dd>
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
