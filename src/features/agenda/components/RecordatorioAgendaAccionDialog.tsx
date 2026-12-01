"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { DIALOG_ACCIONES } from "@/components/ui/dialog";
import { useReprogramarRecordatorioAgenda, useQuitarRecordatorioAgenda } from "../hooks/useRecordatoriosAgenda";
import { borradorDesdeAviso, borradorModificado, fechaDesdeBorrador, requestDesdeBorrador } from "../lib/borradorAviso";
import { fechaHoraAviso } from "../lib/avisosAgenda";
import type { BaseCalculoRecordatorioAgenda, EntradaAgendaResponse, RecordatorioAgendaResponse } from "../types/types";
import AgendaConfiguracionDialog, { useEventosConfiguracionAgenda } from "./AgendaConfiguracionDialog";
import CuandoAviso from "./CuandoAviso";

export type AccionRecordatorioAgenda = { modo: "quitar" | "reprogramar"; recordatorio: RecordatorioAgendaResponse };
type Props = { accion: AccionRecordatorioAgenda; entrada: EntradaAgendaResponse; basePredeterminada: BaseCalculoRecordatorioAgenda };
function Formulario({ accion, entrada, basePredeterminada, onSaved }: Props & { onSaved: () => void }) {
  const { onClose, onDirty, onPending } = useEventosConfiguracionAgenda();
  const [inicial] = useState(() => borradorDesdeAviso(accion.recordatorio.fechaProgramadaUtc, entrada, basePredeterminada));
  const [borrador, setBorrador] = useState(inicial);
  // Si la fecha no cambia, no se envía nada: abrir y confirmar nunca mueve el aviso.
  const sinCambios = accion.modo === "reprogramar" && fechaDesdeBorrador(borrador, basePredeterminada, entrada)?.getTime() === Date.parse(accion.recordatorio.fechaProgramadaUtc);
  const [error, setError] = useState<string>();
  const reprogramar = useReprogramarRecordatorioAgenda(), quitar = useQuitarRecordatorioAgenda(), lock = useRef(false);
  const pending = reprogramar.isPending || quitar.isPending;
  return <form className="flex flex-1 flex-col gap-4" onSubmit={async event => {
    event.preventDefault(); if (lock.current || sinCambios) return; setError(undefined);
    try {
      if (accion.recordatorio.atendido) throw new Error("Los avisos vistos quedan como historial.");
      const request = accion.modo === "reprogramar" ? requestDesdeBorrador(borrador, basePredeterminada, !!entrada.fechaVencimiento) : undefined;
      lock.current = true; onPending(true);
      if (request) await reprogramar.mutateAsync({ id: accion.recordatorio.recordatorioAgendaId, request });
      else await quitar.mutateAsync(accion.recordatorio.recordatorioAgendaId);
      onDirty(false); onSaved();
    } catch (err) { setError(err instanceof Error ? err.message : "No pudimos actualizar el aviso."); }
    finally { lock.current = false; onPending(false); }
  }}>
    <p className="text-sm">Fecha del aviso: <strong>{fechaHoraAviso(accion.recordatorio.fechaProgramadaUtc)}</strong> (hora de Argentina)</p>
    {accion.modo === "quitar" ? <p className="text-sm">Este aviso deja de mostrarse. La entrada y sus demás avisos se conservan.</p> : <>
      {inicial.opcion === null ? <p className="rounded-md border border-amber-600/40 bg-amber-50/50 px-3 py-2 text-sm dark:bg-amber-950/10">Con las fechas actuales de la entrada, ninguna anticipación da la fecha de este aviso. Se conserva mientras no lo reprogrames.</p> : null}
      <fieldset disabled={pending} className="min-w-0"><CuandoAviso id="reprogramar-aviso" borrador={borrador} basePredeterminada={basePredeterminada} fechas={entrada} onChange={next => { setBorrador(next); onDirty(borradorModificado(next, inicial)); setError(undefined); }} /></fieldset>
      {sinCambios ? <p className="text-sm text-muted-foreground">Es la fecha que ya tiene el aviso.</p> : null}
    </>}
    {error ? <p role="alert" className="whitespace-pre-wrap text-sm text-destructive">{error}</p> : null}
    <div className={DIALOG_ACCIONES}><Button type="button" variant="outline" disabled={pending} onClick={onClose}>Cancelar</Button><Button type="submit" variant={accion.modo === "quitar" ? "destructive" : "default"} disabled={pending || sinCambios}>{pending ? "Guardando…" : accion.modo === "quitar" ? "Quitar aviso" : "Reprogramar aviso"}</Button></div>
  </form>;
}
export default function RecordatorioAgendaAccionDialog({ accion, entrada, basePredeterminada, onClose, onSaved }: Props & { onClose: () => void; onSaved: () => void }) {
  return <AgendaConfiguracionDialog titulo={accion.modo === "quitar" ? "Quitar aviso" : "Reprogramar aviso"} descripcion="Los avisos vistos quedan como historial." onClose={onClose}><Formulario accion={accion} entrada={entrada} basePredeterminada={basePredeterminada} onSaved={onSaved} /></AgendaConfiguracionDialog>;
}
