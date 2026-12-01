"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { DIALOG_PANEL, DIALOG_PANEL_ENCABEZADO, DIALOG_PIE, Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ApiError } from "@/lib/api/apiClient";
import { TACTIL } from "@/lib/tactil";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { actualizarEntradaAgenda, crearEntradaAgenda, crearVencimientoManual, obtenerEntradaAgenda } from "../api/agendaApi";
import { crearRecordatorioAgenda } from "../api/recordatoriosApi";
import { agendaKeys } from "../hooks/agendaKeys";
import { useInvalidarAgenda } from "../hooks/useInvalidarAgenda";
import { useOpcionesAgenda } from "../hooks/useOpcionesAgenda";
import {
  agendaFormDesdeEntrada, agendaFormInicial, categoriaSugerida, erroresDesdeApi, estaSinFecha, huellaAgendaForm, requestDesdeAgendaForm, validarAgendaForm,
  type AgendaForm, type CampoAgenda, type ErroresAgenda, type RelacionesAgenda,
} from "../lib/agendaForm";
import type { DatosPreviosRegla } from "../lib/aplicarReglaAgenda";
import { guardarAgendaConRecordatorios, type ProgresoGuardadoAgenda } from "../lib/guardarAgendaForm";
import { cambianFechasRecordatoriosAgenda, firmaFechasRecordatoriosAgenda } from "../lib/fechasRecordatoriosAgenda";
import { nuevaClaveIdempotencia } from "../lib/claveIdempotencia";
import { fechasAvisoDesdeForm } from "../lib/borradorAviso";
import { requestDesdeRecordatorioForm } from "../lib/recordatorioForm";
import type { ContextoAgenda } from "../lib/agendaContexto";
import type { CrearRecordatorioAgendaRequest, EntradaAgendaResponse, GuardarEntradaAgendaRequest, ResumenEntradaAgenda } from "../types/types";
import { mostrarFechaAgenda } from "../lib/periodoAgenda";
import AgendaFormFields, { atributosCampo, ErrorCampo, esCampoPrincipal } from "./AgendaFormFields";
import AplicarReglaAgendaDialog, { type ResultadoAplicarReglaAgenda } from "./AplicarReglaAgendaDialog";
import AvisosAdicionalesAlta from "./AvisosAdicionalesAlta";
import ResumenAvisosFormulario, { AvisosExistentesFormulario } from "./ResumenAvisosFormulario";

// fecha y relaciones: lo que ya se eligió en el calendario (día y filtros).
export type EditorAgenda = { modo: "entrada"; contexto?: ContextoAgenda; fecha?: string; relaciones?: RelacionesAgenda } | { modo: "editar"; entrada: ResumenEntradaAgenda };
export type ResultadoGuardadoAgenda = { texto: string; entrada: ResumenEntradaAgenda };
// Alta sin respuesta clara. "posible": puede haberse guardado. "guardada": la API confirmó que el primer envío se guardó.
type AltaIncierta = "posible" | "guardada";
type FormEvents = {
  tituloRef: RefObject<HTMLInputElement | null>;
  onClose: () => void; onPending: (value: boolean) => void; onSaved: (resultado?: ResultadoGuardadoAgenda) => void; onChanges: (dirty: boolean, entradaCreada: boolean) => void;
  onIncierta: (value: AltaIncierta | undefined) => void;
  onCalcularPlazo?: (previos: DatosPreviosRegla, hayOtrosDatos: boolean) => void;
};

const CAMPOS_FECHA: CampoAgenda[] = ["fechaInicio", "horaInicio", "fechaFin", "horaFin", "fechaVencimiento", "horaVencimiento"];

// Con lo que devolvió la API: tras un reintento, la entrada puede haber cambiado desde el primer envío.
function resultadoGuardado(entrada: EntradaAgendaResponse, repeticiones: number | null): ResultadoGuardadoAgenda {
  const fecha = entrada.fechaVencimiento ? `vence el ${mostrarFechaAgenda(entrada.fechaVencimiento)}` : entrada.fechaInicio ? `para el ${mostrarFechaAgenda(entrada.fechaInicio)}` : "sin fecha";
  return {
    texto: repeticiones === null ? `Cambios guardados en «${entrada.titulo}».` : `Agendado: «${entrada.titulo}», ${fecha}.${repeticiones > 1 ? ` Se crearon ${repeticiones} repeticiones.` : ""}`,
    entrada: { entradaAgendaId: entrada.entradaAgendaId, recurrenciaAgendaId: entrada.recurrenciaAgendaId, titulo: entrada.titulo, tipoEntradaNombre: entrada.tipoEntradaNombre, clientes: entrada.clientes ?? [], casos: entrada.casos ?? [], expedientes: entrada.expedientes ?? [], responsables: entrada.responsables ?? [] },
  };
}

/** Un campo de fecha u hora a medio escribir llega vacío: sin esto se guardaría como si no tuviera dato. */
function camposIncompletos(formulario: HTMLFormElement): ErroresAgenda {
  const errores: ErroresAgenda = {};
  for (const control of Array.from(formulario.elements)) {
    if (control instanceof HTMLInputElement && control.validity.badInput && control.dataset.campo) {
      errores[control.dataset.campo as CampoAgenda] = control.type === "time" ? "Completá la hora o borrala." : "Completá la fecha.";
    }
  }
  return errores;
}

function Formulario({ inicial, id, esRecurrente = false, tituloRef, onClose, onPending, onSaved, onChanges, onIncierta, onCalcularPlazo }: FormEvents & { inicial: AgendaForm; id?: number; esRecurrente?: boolean }) {
  const esAlta = id === undefined;
  const [original] = useState(inicial);
  const [form, setForm] = useState(inicial);
  const [abierto, setAbierto] = useState(false);
  const [recordatorios, setRecordatorios] = useState<CrearRecordatorioAgendaRequest[]>([]);
  const [draftDirty, setDraftDirty] = useState(false);
  const [progreso, setProgreso] = useState<ProgresoGuardadoAgenda>();
  const [error, setError] = useState<string>();
  const [errores, setErrores] = useState<ErroresAgenda>({});
  const [pedidoFoco, setPedidoFoco] = useState<{ destino: "error" | "avisos" }>();
  const [pending, setPending] = useState(false);
  const [fechasConfirmadas, setFechasConfirmadas] = useState<string>();
  // Una sola clave por alta: se repite en cada reintento, aunque cambien los datos. Con otra se podría duplicar.
  const [clave] = useState(nuevaClaveIdempotencia);
  const [incierta, setIncierta] = useState<AltaIncierta>();
  const envioIncierto = useRef<{ firma: string; request: GuardarEntradaAgendaRequest }>(undefined);
  const guardada = useRef<EntradaAgendaResponse>(undefined);
  const lock = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const avisosRef = useRef<HTMLDivElement>(null);
  const opciones = useOpcionesAgenda();
  const invalidar = useInvalidarAgenda();
  const queryClient = useQueryClient();
  const entradaGuardada = progreso?.entradaId !== undefined;
  const cambianFechas = !esAlta && cambianFechasRecordatoriosAgenda(original, form);
  const firmaFechas = firmaFechasRecordatoriosAgenda(form);
  const permiteSinFecha = opciones.data?.permiteSinFecha === true;
  // Una API anterior ignora la clave sin avisar: ahí reintentar sí puede duplicar.
  const reintentoSeguro = opciones.data?.permiteSinFecha !== undefined;
  const sinFecha = estaSinFecha(form), teniaFecha = !estaSinFecha(original);
  const quitaFecha = !esAlta && teniaFecha && sinFecha, asignaFecha = !esAlta && !teniaFecha && !sinFecha;
  // Mientras nadie elija otra, un alta usa la categoría sugerida para el tipo (y la acompaña si el tipo cambia).
  const categoriaId = form.tipoEntradaAgendaId ?? (esAlta ? categoriaSugerida(form.clase, opciones.data?.tiposEntrada)?.id ?? null : null);
  const completo = { ...form, tipoEntradaAgendaId: categoriaId };
  const categoria = opciones.data?.tiposEntrada.find(x => x.id === categoriaId);

  function informar(nextForm: AgendaForm, nextRecordatorios: CrearRecordatorioAgendaRequest[], nextDraft: boolean) {
    // Al editar, el tipo también se guarda. En un alta, cambiar sólo el tipo no es haber cargado algo.
    onChanges(huellaAgendaForm(nextForm) !== huellaAgendaForm(original) || !esAlta && nextForm.clase !== original.clase || nextRecordatorios.length > 0 || nextDraft, false);
  }
  function marcarIncierta(value: AltaIncierta | undefined) { setIncierta(value); onIncierta(value); }
  function mostrarErrores(next: ErroresAgenda) {
    setErrores(next);
    if ((Object.keys(next) as CampoAgenda[]).some(campo => !esCampoPrincipal(campo, form.clase))) setAbierto(true);
    setPedidoFoco({ destino: "error" });
  }
  function validar(formulario: HTMLFormElement): ErroresAgenda {
    const next: ErroresAgenda = { ...validarAgendaForm(completo, permiteSinFecha), ...camposIncompletos(formulario) };
    if (categoriaId !== null && !categoria?.activo) next.tipoEntradaAgendaId = "Elegí una categoría activa.";
    if (form.responsableIds.some(responsable => !opciones.data?.responsables.some(x => x.id === responsable && x.activo))) next.responsableIds = "Quitá los responsables inactivos o no disponibles.";
    if (recordatorios.length > 0 && sinFecha) next.avisos = "Los avisos necesitan una fecha: elegí una o quitá los que agregaste.";
    else if (draftDirty) next.avisos = "Quedó un aviso sin agregar: tocá «Agregar aviso» o «Descartar».";
    else if (recordatorios.some(item => item.baseCalculo === "Vencimiento") && !form.fechaVencimiento) next.avisos = "Hay un aviso agregado que depende de la fecha límite: indicala o quitá ese aviso.";
    if (cambianFechas && !asignaFecha && fechasConfirmadas !== firmaFechas) next.confirmacionAvisos = quitaFecha ? "Marcá esta casilla para confirmar que se van a quitar los avisos." : "Marcá esta casilla para confirmar que vas a revisar los avisos.";
    return next;
  }

  async function guardar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (lock.current) return; setError(undefined);
    let ultimo: ProgresoGuardadoAgenda = progreso ?? { pendientes: recordatorios };
    let terminado = false;
    // Tras un guardado parcial, sólo se reintentan los recordatorios pendientes.
    const firma = JSON.stringify(form);
    // Reintento sin cambios de un envío incierto: va idéntico. Si ya se había guardado, la API lo devuelve
    // aunque desde entonces se haya dado de baja la categoría, un cliente o un responsable.
    const repetido = reintentoSeguro && envioIncierto.current?.firma === firma ? envioIncierto.current.request : undefined;
    if (!entradaGuardada) {
      const todos = validar(e.currentTarget);
      const next: ErroresAgenda = repetido ? { ...camposIncompletos(e.currentTarget), ...(todos.avisos ? { avisos: todos.avisos } : {}) } : todos;
      if (Object.keys(next).length > 0) { mostrarErrores(next); return; }
      setErrores({});
    }
    lock.current = true;
    let request: GuardarEntradaAgendaRequest | undefined;
    let enviado = false;
    try {
      request = entradaGuardada ? undefined : repetido ?? { ...requestDesdeAgendaForm(completo, permiteSinFecha), ...(esAlta ? { claveIdempotencia: clave } : {}) };
      if (request) for (const item of recordatorios) requestDesdeRecordatorioForm(item.baseCalculo, String(item.minutosAnticipacion), "Minutos", !!request.fechaVencimiento);
      setPending(true); onPending(true);
      enviado = true;
      await guardarAgendaConRecordatorios(ultimo, async () => {
        guardada.current = await (id !== undefined ? actualizarEntradaAgenda(id, request!) : form.clase === "vencimiento" ? crearVencimientoManual(request!) : crearEntradaAgenda(request!));
        return guardada.current;
      }, crearRecordatorioAgenda, next => {
        if (ultimo.entradaId === undefined) { envioIncierto.current = undefined; marcarIncierta(undefined); }
        ultimo = next; setProgreso(next); onChanges(next.pendientes.length > 0, esAlta);
      });
      terminado = true;
    } catch (err) {
      // Sin respuesta, o con una que no dice qué pasó (error del servidor, respuesta cortada): pudo haberse guardado.
      const sinRespuesta = enviado && (!(err instanceof ApiError) || err.status >= 500 || err.status === 408);
      if (ultimo.entradaId === undefined && err instanceof ApiError && err.errors.some(item => item.code === "Agenda.ClaveIdempotenciaConOtrosDatos")) {
        marcarIncierta("guardada");
        setError("El primer intento sí se guardó, con los datos que tenía en ese momento. Los cambios que hiciste después no se guardaron y no se creó otra entrada. Cerrá este formulario, buscala en la Agenda y editala.");
      } else if (ultimo.entradaId === undefined && sinRespuesta) {
        if (esAlta && incierta !== "guardada") {
          if (request) envioIncierto.current = { firma, request };
          marcarIncierta("posible");
        }
        setError(esAlta
          ? reintentoSeguro
            ? "No pudimos confirmar si se guardó. Lo que escribiste sigue acá: tocá Guardar para reintentar. Desde este formulario no se va a duplicar."
            : "No pudimos confirmar si se guardó. Lo que escribiste sigue acá. Antes de volver a guardar, revisá en la Agenda que no se haya creado, para no duplicarla."
          : "No pudimos confirmar si se guardaron los cambios. Lo que escribiste sigue acá: revisá la conexión y volvé a guardar.");
      } else if (ultimo.entradaId === undefined && err instanceof ApiError && err.errors.length > 0) {
        const { campos, generales } = erroresDesdeApi(err.errors);
        if (Object.keys(campos).length > 0) mostrarErrores(campos);
        // El error genérico de formato que acompaña a uno de campo no agrega información.
        if (generales.length > 0 && Object.keys(campos).length === 0) setError(`No se pudo guardar. ${generales.join(" ")}`);
      } else setError(sinRespuesta || !(err instanceof Error) ? "No se pudo completar. Revisá la conexión y probá de nuevo." : `No se pudo guardar. ${err.message}`);
    } finally {
      if (ultimo.entradaId !== undefined) {
        try { await Promise.all([invalidar(), queryClient.invalidateQueries({ queryKey: agendaKeys.entrada(ultimo.entradaId) })]); }
        catch { terminado = false; setError("Se guardó, pero no pudimos actualizar la pantalla. Tocá Reintentar para refrescarla."); }
      }
      lock.current = false; setPending(false); onPending(false);
    }
    if (terminado && guardada.current) onSaved(resultadoGuardado(guardada.current, !esAlta ? null : form.recurrenciaFrecuencia ? form.recurrenciaCantidad : 1));
    else if (terminado) onSaved();
  }

  // El error general se muestra al final del cuerpo: se lleva a la vista para que no quede oculto al desplazar.
  useEffect(() => { if (error) errorRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [error]);
  // Al editar, el campo recién existe cuando termina la carga (en el alta lo enfoca el diálogo).
  useEffect(() => { if (!esAlta) tituloRef.current?.focus(); }, [esAlta, tituloRef]);
  useEffect(() => {
    if (pedidoFoco?.destino === "avisos") {
      avisosRef.current?.scrollIntoView({ block: "start" });
      avisosRef.current?.focus({ preventScroll: true });
    } else if (pedidoFoco) {
      const mensaje = formRef.current?.querySelector<HTMLElement>("[data-error-campo]");
      if (!mensaje) return;
      formRef.current?.querySelector<HTMLElement>(`[data-foco-error="${mensaje.dataset.errorCampo}"]`)?.focus({ preventScroll: true });
      mensaje.scrollIntoView({ block: "center" });
    }
  }, [pedidoFoco]);

  const actualizar = (next: AgendaForm) => {
    // Se borran los errores de lo que cambió; las fechas se validan entre sí.
    const cambioClase = next.clase !== form.clase;
    const cambioFecha = cambioClase || CAMPOS_FECHA.some(campo => next[campo as keyof AgendaForm] !== form[campo as keyof AgendaForm]);
    setErrores(Object.fromEntries((Object.entries(errores) as [CampoAgenda, string][]).filter(([campo]) => {
      if (CAMPOS_FECHA.includes(campo)) return !cambioFecha;
      if (campo === "confirmacionAvisos" || campo === "avisos") return !cambioFecha;
      if (campo === "recurrencia") return !cambioFecha && next.recurrenciaFrecuencia === form.recurrenciaFrecuencia && next.recurrenciaIntervalo === form.recurrenciaIntervalo && next.recurrenciaCantidad === form.recurrenciaCantidad;
      if (campo === "tipoEntradaAgendaId" && cambioClase) return false;
      return next[campo] === form[campo];
    })));
    setForm(next); setError(undefined); informar(next, recordatorios, draftDirty);
  };
  const quitarErrorAvisos = () => setErrores(actuales => ({ ...actuales, avisos: undefined }));

  const masOpciones = esAlta ? <>
    <div className="space-y-2 border-t pt-4">
      <label className="block text-sm font-medium" htmlFor="agenda-recurrencia">Repetir</label>
      <select id="agenda-recurrencia" {...atributosCampo("recurrencia", errores)} className="h-9 w-full rounded-md border bg-background px-2 text-sm @lg:max-w-56" value={form.recurrenciaFrecuencia} onChange={e => actualizar({ ...form, recurrenciaFrecuencia: e.target.value as AgendaForm["recurrenciaFrecuencia"] })}>
        <option value="">No se repite</option><option value="Diaria">Cada día</option><option value="Semanal">Cada semana</option><option value="Mensual">Cada mes</option><option value="Anual">Cada año</option>
      </select>
      {form.recurrenciaFrecuencia ? <div className="grid gap-3 @lg:grid-cols-2">
        <label className="text-sm">Cada cuántos {form.recurrenciaFrecuencia === "Diaria" ? "días" : form.recurrenciaFrecuencia === "Semanal" ? "semanas" : form.recurrenciaFrecuencia === "Mensual" ? "meses" : "años"}<input className="mt-1 h-9 w-full rounded-md border bg-background px-2" type="number" min={1} max={365} value={form.recurrenciaIntervalo} onChange={e => actualizar({ ...form, recurrenciaIntervalo: Number(e.target.value) })} /></label>
        <label className="text-sm">Cantidad total (incluye la primera)<input className="mt-1 h-9 w-full rounded-md border bg-background px-2" type="number" min={2} max={100} value={form.recurrenciaCantidad} onChange={e => actualizar({ ...form, recurrenciaCantidad: Number(e.target.value) })} /></label>
      </div> : null}
      <ErrorCampo campo="recurrencia" errores={errores} />
      {form.recurrenciaFrecuencia ? <p className="text-xs text-muted-foreground">Se crean todas ahora y cada una se completa por separado. Los avisos que agregues abajo son sólo para la primera; los avisos automáticos de la categoría se crean en todas.</p> : null}
    </div>
    <div ref={avisosRef} tabIndex={-1} className="space-y-2 outline-none">
      <AvisosAdicionalesAlta items={recordatorios} fechas={fechasAvisoDesdeForm(form).fechas} basePredeterminada={form.clase === "vencimiento" ? "Vencimiento" : "Inicio"} onChange={(next, resetDraft) => { setRecordatorios(next); if (resetDraft) setDraftDirty(false); setError(undefined); quitarErrorAvisos(); informar(form, next, resetDraft ? false : draftDirty); }} onDraftChange={dirty => { setDraftDirty(dirty); quitarErrorAvisos(); informar(form, recordatorios, dirty); }} />
      <ErrorCampo campo="avisos" errores={errores} />
    </div>
  </> : esRecurrente ? <p className="border-t pt-4 text-sm text-muted-foreground">Es parte de una repetición: los cambios se guardan sólo en esta entrada y la repetición se conserva.</p> : null;

  return <form ref={formRef} noValidate className="flex min-h-0 flex-1 flex-col" onSubmit={guardar}>
    <DialogBody className="pb-4">
    <fieldset disabled={pending || entradaGuardada} className="min-w-0 space-y-4">
      <AgendaFormFields form={form} categoriaId={categoriaId} claseOriginal={original.clase} esAlta={esAlta} ofrecerSinFecha={permiteSinFecha && !esRecurrente} errores={errores} tituloRef={tituloRef} abierto={abierto} onAbierto={setAbierto} onChange={actualizar}
        onCalcularPlazo={esAlta && onCalcularPlazo && !incierta ? () => {
          // Cliente, expedientes y responsables pasan al cálculo. El tipo y la categoría los define la regla.
          const resto = (f: AgendaForm) => huellaAgendaForm({ ...f, clientes: [], casos: [], expedientes: [], responsableIds: [], tipoEntradaAgendaId: null });
          onCalcularPlazo({ clientes: form.clientes, casos: form.casos, expedientes: form.expedientes, responsableIds: form.responsableIds }, resto(form) !== resto(original) || original.fechaElegida || recordatorios.length > 0 || draftDirty);
        } : undefined}
        avisos={id === undefined
          ? <ResumenAvisosFormulario form={completo} adicionales={recordatorios} categoria={categoria?.nombre} onCambiar={() => { setAbierto(true); setPedidoFoco({ destino: "avisos" }); }} />
          : sinFecha && !quitaFecha || asignaFecha ? <ResumenAvisosFormulario form={completo} adicionales={[]} categoria={categoria?.nombre} />
            : <AvisosExistentesFormulario entradaAgendaId={id} seQuitan={quitaFecha} />}
        avisosAgregados={recordatorios.length} masOpciones={masOpciones} />
      {cambianFechas && !asignaFecha ? <div className="space-y-2 rounded-md border border-amber-600/40 bg-amber-50/50 p-3 dark:bg-amber-950/10">{quitaFecha ? <p className="text-sm">Al guardar sin fecha se quitan <strong>todos los avisos no vistos, también los agregados a mano</strong>. Los vistos quedan como historial. Si después le ponés una fecha, se crean los automáticos, pero los agregados a mano no se recuperan.</p> : <p className="text-sm">Cambiaste fechas u horas. Los avisos ya programados <strong>no se mueven solos</strong>: después de guardar, revisalos en el detalle y usá Reprogramar o Quitar.</p>}<label className="flex items-start gap-2 text-sm"><input type="checkbox" {...atributosCampo("confirmacionAvisos", errores)} className="mt-1 size-4 accent-primary" checked={fechasConfirmadas === firmaFechas} onChange={e => { setFechasConfirmadas(e.target.checked ? firmaFechas : undefined); setErrores({ ...errores, confirmacionAvisos: undefined }); }} />{quitaFecha ? "Entendido, se quitan los avisos." : "Entendido, voy a revisar los avisos."}</label><ErrorCampo campo="confirmacionAvisos" errores={errores} /></div> : null}
    </fieldset>
    {entradaGuardada && progreso.pendientes.length > 0 ? <p role="status" className="rounded-md border p-3 text-sm">Ya se guardó, pero faltan {progreso.pendientes.length === 1 ? "1 aviso" : `${progreso.pendientes.length} avisos`}. Tocá «Reintentar» para agregarlos o «Cerrar» para seguir sin ellos.</p> : null}
    {error ? <p ref={errorRef} role="alert" className="whitespace-pre-wrap break-words rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">{error}</p> : null}
    </DialogBody>
    <div className={DIALOG_PIE}><Button type="button" variant="outline" disabled={pending} onClick={onClose}>{entradaGuardada ? "Cerrar" : "Cancelar"}</Button><Button type="submit" disabled={pending || !entradaGuardada && !opciones.data}>{pending ? "Guardando…" : entradaGuardada ? "Reintentar" : esAlta ? "Guardar" : "Guardar cambios"}</Button></div>
  </form>;
}

function Edicion({ entrada, ...props }: FormEvents & { entrada: ResumenEntradaAgenda }) {
  const detalle = useQuery({ queryKey: agendaKeys.entrada(entrada.entradaAgendaId), queryFn: ({ signal }) => obtenerEntradaAgenda(entrada.entradaAgendaId, signal), refetchOnMount: "always", refetchOnWindowFocus: false, refetchOnReconnect: false });
  // Sin tipo guardado se deduce con la clase de su categoría. Si las opciones fallan, alcanza con el nombre.
  const opciones = useOpcionesAgenda();
  if (detalle.isPending || detalle.isFetching && !detalle.isFetchedAfterMount || detalle.data && !detalle.data.clase && opciones.isPending) return <DialogBody className="pb-4"><Skeleton className="h-64 w-full" aria-label="Cargando entrada para editar" /></DialogBody>;
  if (!detalle.data) return <DialogBody className="pb-4"><div role="alert" className="space-y-3"><p className="break-words">{detalle.error?.message ?? "No pudimos cargar la entrada."}</p><Button variant="outline" onClick={() => void detalle.refetch()}>Reintentar</Button></div></DialogBody>;
  const { tipoEntradaAgendaId } = detalle.data;
  const clasePredeterminada = opciones.data?.tiposEntrada.find(item => item.id === tipoEntradaAgendaId)?.clasePredeterminada;
  return <Formulario inicial={agendaFormDesdeEntrada(detalle.data, entrada, clasePredeterminada)} id={entrada.entradaAgendaId} esRecurrente={!!detalle.data.recurrenciaAgendaId} {...props} />;
}

export default function AgendaFormDialog({ editor, onClose, onSaved, onReglaAplicada }: {
  editor: EditorAgenda; onClose: () => void; onSaved: (resultado?: ResultadoGuardadoAgenda) => void;
  // Habilita «Calcular plazo» en un vencimiento nuevo. Se llama cuando el cálculo ya creó la entrada.
  onReglaAplicada?: (resultado: ResultadoAplicarReglaAgenda) => void;
}) {
  const [pending, setPending] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [entradaCreada, setEntradaCreada] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const [incierta, setIncierta] = useState<AltaIncierta>();
  const invalidar = useInvalidarAgenda();
  const [previosRegla, setPreviosRegla] = useState<DatosPreviosRegla>();
  const ocupado = useRef(false);
  const cambios = useRef({ dirty: false, entradaCreada: false });
  const tituloRef = useRef<HTMLInputElement>(null);
  const esAlta = editor.modo === "entrada";
  useEffect(() => {
    if (!dirty && !pending) return;
    const proteger = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", proteger);
    return () => window.removeEventListener("beforeunload", proteger);
  }, [dirty, pending]);
  function pedirCierre() {
    if (ocupado.current) return;
    if (cambios.current.dirty) setConfirmar(true);
    else if (cambios.current.entradaCreada) onSaved();
    else onClose();
  }
  // El formulario sigue montado detrás: si se cancela el cálculo, se vuelve con todo lo cargado.
  function calcularPlazo(previos: DatosPreviosRegla, hayOtrosDatos: boolean) {
    if (hayOtrosDatos && !window.confirm("Calcular plazo crea el vencimiento con el nombre y los datos de la regla. Se llevan el cliente, los expedientes y los responsables; el título, la fecha y lo demás que cargaste no se usan. Si cancelás el cálculo, volvés a este formulario sin perder nada. ¿Seguir?")) return;
    setPreviosRegla(previos);
  }
  // Si se quitó la ficha de origen en el formulario, el cálculo no la vuelve a agregar.
  function contextoRegla(previos: DatosPreviosRegla) {
    if (editor.modo !== "entrada" || !editor.contexto) return undefined;
    const { tipo, id } = editor.contexto;
    const items = tipo === "cliente" ? previos.clientes : tipo === "caso" ? previos.casos : previos.expedientes;
    return items.some(item => item.id === id) ? editor.contexto : undefined;
  }
  const props: FormEvents = { tituloRef, onIncierta: setIncierta, onClose: pedirCierre, onSaved, onCalcularPlazo: onReglaAplicada ? calcularPlazo : undefined, onPending: value => { ocupado.current = value; setPending(value); }, onChanges: (value, creada) => { cambios.current = { dirty: value, entradaCreada: creada }; setDirty(value); setEntradaCreada(creada); } };
  return <Dialog open onOpenChange={(open, details) => { if (!open) { if (ocupado.current || cambios.current.dirty) details.cancel(); pedirCierre(); } }}>
    <DialogContent showCloseButton={!pending} initialFocus={esAlta ? tituloRef : undefined} className={cn(DIALOG_PANEL, TACTIL, "sm:max-w-2xl")}>
      <DialogHeader className={DIALOG_PANEL_ENCABEZADO}><DialogTitle>{esAlta ? "Agregar a la agenda" : "Editar"}</DialogTitle><DialogDescription>{esAlta ? "Con el título y la fecha alcanza. Lo demás es opcional." : "Lo que no cambies queda como está, aunque esté plegado."}</DialogDescription></DialogHeader>
      {editor.modo === "editar" ? <Edicion entrada={editor.entrada} {...props} /> : <Formulario inicial={agendaFormInicial(editor.contexto, editor.fecha, editor.relaciones)} {...props} />}
      {previosRegla && onReglaAplicada ? <AplicarReglaAgendaDialog contexto={contextoRegla(previosRegla)} previos={previosRegla} onClose={() => setPreviosRegla(undefined)} onSaved={onReglaAplicada} /> : null}
      <Dialog open={confirmar} onOpenChange={setConfirmar}>
        <DialogContent className={cn(TACTIL, "sm:max-w-md")}>
          <DialogHeader className="pr-8"><DialogTitle className="leading-snug">{entradaCreada ? "¿Cerrar con avisos pendientes?" : incierta === "posible" ? "¿Cerrar sin confirmar si se guardó?" : incierta === "guardada" ? "¿Cerrar este formulario?" : "¿Descartar los cambios?"}</DialogTitle><DialogDescription>{entradaCreada ? "Lo guardado se conserva. Los avisos que faltan no se agregarán si cerrás ahora."
            : incierta === "posible" ? "Puede haberse guardado. Si cerrás, revisá la Agenda antes de cargarla de nuevo: desde otro formulario sí se podría duplicar."
              : incierta === "guardada" ? "La entrada ya está en la Agenda con los datos del primer intento. Los cambios posteriores que ves acá se perderán."
                : "Tenés cambios sin guardar. Si cerrás ahora, se perderán."}</DialogDescription></DialogHeader>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:justify-end"><Button type="button" variant="outline" onClick={() => setConfirmar(false)}>Seguir en el formulario</Button><Button type="button" variant="destructive" onClick={() => { if (entradaCreada) onSaved(); else { if (incierta) void invalidar(); onClose(); } }}>{entradaCreada || incierta ? "Cerrar" : "Descartar cambios"}</Button></div>
        </DialogContent>
      </Dialog>
    </DialogContent>
  </Dialog>;
}
