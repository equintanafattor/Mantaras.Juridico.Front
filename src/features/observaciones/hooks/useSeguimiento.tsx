import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, apiRequest } from "@/lib/api/apiClient";
import { obtenerOpcionesAgenda } from "@/features/agenda/api/agendaApi";
import AdvertenciasCalculo from "@/features/agenda/components/AdvertenciasCalculo";
import { useRecordatoriosPredeterminados } from "@/features/agenda/hooks/useRecordatoriosAgenda";
import { categoriaSugerida } from "@/features/agenda/lib/agendaForm";
import { fechaHoraAviso, resumenAvisosFormulario } from "@/features/agenda/lib/avisosAgenda";
import { requestDesdeBorrador } from "@/features/agenda/lib/borradorAviso";
import { nuevaClaveIdempotencia } from "@/features/agenda/lib/claveIdempotencia";
import { invalidarConsultas } from "@/features/agenda/lib/invalidarConsultas";
import type { ResumenEntradaAgenda } from "@/features/agenda/types/types";
import { crearObservacion } from "../api/observacionesApi";
import type { SeguimientoForm } from "../components/CamposSeguimiento";
import { fechaHoyMovimiento, fechaMovimientoValida, formatearFechaMovimiento } from "../lib/fechasMovimientos";
import type { DatosSeguimiento, EntidadObservacion, VistaSeguimiento } from "../types/types";
import { observacionesQueryKey } from "./useObservaciones";

function preparar(form: SeguimientoForm, movimiento: string, tipo?: number): DatosSeguimiento | undefined {
  const titulo = form.titulo.trim();
  if (!tipo || !titulo || !fechaMovimientoValida(movimiento)) return;
  const fechaBase = form.base ?? movimiento;
  const diasHabiles = Number(form.dias);
  if (form.habiles ? !fechaMovimientoValida(fechaBase) || !Number.isInteger(diasHabiles)
    || diasHabiles < 1 || diasHabiles > 36500 : !fechaMovimientoValida(form.fecha)) return;
  return {
    tipoEntradaAgendaId: tipo, titulo,
    ...(form.habiles ? { fechaBase, diasHabiles } : { fechaExacta: form.fecha }),
    aviso: form.avisar ? requestDesdeBorrador(form.aviso, "Vencimiento", true) : undefined,
  };
}

export function useSeguimiento(entidad: EntidadObservacion, id: number, fechaMovimiento: string, form: SeguimientoForm, texto: string) {
  const client = useQueryClient();
  const activo = entidad !== "clientes" && form.activo;
  const clave = useRef<string | null>(null);
  const [cambio, setCambio] = useState(false);
  const opciones = useQuery({
    queryKey: ["agenda", "opciones"], enabled: activo,
    queryFn: ({ signal }) => obtenerOpcionesAgenda(signal),
  });
  const tipo = categoriaSugerida("tarea", opciones.data?.tiposEntrada);
  const automaticos = useRecordatoriosPredeterminados("tipos-entrada", activo ? tipo?.id : undefined);
  let datos: DatosSeguimiento | undefined;
  let validacion: string | undefined;
  try {
    if (activo) datos = preparar(form, fechaMovimiento, tipo?.id);
  } catch (error) {
    validacion = (error as Error).message;
  }

  const body = { fechaMovimiento, seguimiento: datos };
  const queryKey = ["vistaSeguimiento", entidad, id, body];
  const previa = useQuery({
    queryKey,
    enabled: !!datos, retry: false, gcTime: 0, refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      await new Promise(resolve => setTimeout(resolve, 300));
      signal.throwIfAborted();
      return apiRequest<VistaSeguimiento>(`/api/${entidad}/${id}/observaciones/seguimiento/vista-previa`,
        { method: "POST", body, signal });
    },
  });
  const vista = previa.data;
  const limite = vista?.fechaCalculada;
  const avisos = resumenAvisosFormulario({
    fechaInicio: limite ?? null, fechaVencimiento: limite ?? null, horaInicio: null, horaVencimiento: null,
  }, automaticos.data ?? [], datos?.aviso ? [datos.aviso] : []);
  const vencido = !!limite && limite < fechaHoyMovimiento();
  function avisoPasado() {
    return avisos.some(item => item.fecha && item.fecha.getTime() <= Date.now());
  }
  const alta = useMutation({
    mutationFn: async (seguimiento: DatosSeguimiento & { fechaConfirmada: string; claveIdempotencia: string }) => {
      const resultado = await crearObservacion(entidad, id, { texto, fechaMovimiento, seguimiento });
      if (!resultado.seguimiento?.entradaAgendaId) throw new Error("La API no confirmó el seguimiento. Revisá el historial antes de reintentar.");
      return {
        entradaAgendaId: resultado.seguimiento.entradaAgendaId, titulo: seguimiento.titulo,
        tipoEntradaNombre: tipo!.nombre, clientes: [], casos: [], expedientes: [], responsables: [],
      } satisfies ResumenEntradaAgenda;
    },
    onSuccess: async () => {
      clave.current = null;
      setCambio(false);
      await invalidarConsultas(client, [observacionesQueryKey(entidad, id), ["agenda"], ["panel"],
        ["casos"], ["expedientes"], ["cliente"], ["clientes"]]);
    },
    onError: error => {
      if (error instanceof ApiError && error.status === 409 && error.errors.some(e => e.code === "Seguimiento.FechaCambiada")) {
        setCambio(true);
        const actualizada = error.vistaPrevia as VistaSeguimiento | undefined;
        if (actualizada?.fechaCalculada) client.setQueryData(queryKey, actualizada);
        else void previa.refetch();
      }
    },
  });
  const errorConsulta = opciones.error ?? automaticos.error ?? previa.error;
  const mensajeAlta = alta.error instanceof TypeError && alta.error.message === "Failed to fetch"
    ? "No se pudo confirmar el guardado. Reintentá sin cambiar los datos para evitar duplicados."
    : alta.error?.message;
  const error = validacion ?? errorConsulta?.message ?? mensajeAlta ??
    (opciones.data && !tipo ? "No hay una categoría activa para tareas en Agenda." : undefined);
  const puedeGuardar = !alta.isPending && (!activo || (!!datos && !!limite && !!automaticos.data &&
    !errorConsulta && !previa.isFetching && !automaticos.isFetching));

  async function guardar() {
    if (!datos || !limite || !puedeGuardar) return false;
    const advertir = vencido || avisoPasado();
    if ((cambio || advertir) && !window.confirm([
      cambio && "Cambió la fecha calculada.",
      advertir && "El seguimiento o un aviso quedará en el pasado.",
      `¿Confirmás guardar con fecha límite ${formatearFechaMovimiento(limite)}?`,
    ].filter(Boolean).join("\n"))) return false;
    clave.current ??= nuevaClaveIdempotencia();
    await alta.mutateAsync({ ...datos, fechaConfirmada: limite, claveIdempotencia: clave.current });
    return true;
  }

  function limpiar() {
    if (alta.isError || alta.isSuccess) alta.reset();
  }

  const resumen = activo && <div className="mt-3 space-y-2 text-sm [overflow-wrap:anywhere]" aria-live="polite">
    {previa.isFetching ? <p>Calculando fecha límite…</p> : vista && limite && <>
      <p className="font-medium">Tarea pendiente · Fecha límite {formatearFechaMovimiento(limite)}</p>
      <p>Avisos automáticos ({tipo?.nombre}): {vista.avisosAutomaticos}</p>
      {avisos.filter(a => a.automatico && a.fecha).map(a => <p key={a.clave}>{fechaHoraAviso(a.fecha!)}</p>)}
      {datos?.aviso && !vista.avisoManualCreado && <p>El aviso coincide con uno automático. Se guardará una sola vez.</p>}
      <AdvertenciasCalculo advertencias={vista.advertencias} />
      {vista.advertenciasFechas.includes("MovimientoRetroactivo") && <p>La fecha del movimiento ya pasó.</p>}
      {vista.advertenciasFechas.includes("BaseRetroactiva") && <p>La fecha base ya pasó.</p>}
      {vencido && <p role="alert">La fecha límite ya pasó.</p>}
      {avisoPasado() && <p role="alert">Hay avisos que ya deberían haber aparecido.</p>}
    </>}
    {error && <p role="alert" className="text-destructive">{error}</p>}
    {errorConsulta && <button type="button" className="underline" onClick={() => {
      if (opciones.error) void opciones.refetch();
      if (automaticos.error) void automaticos.refetch();
      if (previa.error) void previa.refetch();
    }}>Reintentar vista previa</button>}
  </div>;
  return { guardar, limpiar, puedeGuardar, limite, resumen, entrada: alta.data, guardando: alta.isPending };
}
