"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { describirAnticipacion, type FechasEntrada } from "../lib/avisosAgenda";
import { BORRADOR_AVISO, borradorModificado, requestDesdeBorrador, type BorradorAviso } from "../lib/borradorAviso";
import type { BaseCalculoRecordatorioAgenda, CrearRecordatorioAgendaRequest } from "../types/types";
import CuandoAviso from "./CuandoAviso";

/** Avisos que se agregan a una entrada nueva, además de los automáticos de su categoría. */
export default function AvisosAdicionalesAlta({ items, fechas, basePredeterminada, onChange, onDraftChange }: {
  items: CrearRecordatorioAgendaRequest[]; fechas: FechasEntrada; basePredeterminada: BaseCalculoRecordatorioAgenda;
  onChange: (items: CrearRecordatorioAgendaRequest[], resetDraft?: boolean) => void; onDraftChange: (dirty: boolean) => void;
}) {
  const [borrador, setBorrador] = useState(BORRADOR_AVISO);
  const [error, setError] = useState<string>();

  function cambiar(next: BorradorAviso) { setBorrador(next); setError(undefined); onDraftChange(borradorModificado(next)); }
  function agregar() {
    try {
      const request = requestDesdeBorrador(borrador, basePredeterminada, !!fechas.fechaVencimiento);
      if (items.some(item => item.baseCalculo === request.baseCalculo && item.minutosAnticipacion === request.minutosAnticipacion)) throw new Error("Este aviso ya está en la lista.");
      onChange([...items, request], true);
      setBorrador(BORRADOR_AVISO); setError(undefined);
    } catch (err) { setError(err instanceof Error ? err.message : "Revisá el aviso."); }
  }

  return <section className="space-y-3 border-t pt-4" aria-label="Avisos al guardar">
    <h3 className="font-medium">Avisos adicionales</h3>
    {items.length ? <ul className="space-y-2">{items.map((item, index) => <li key={`${item.baseCalculo}-${item.minutosAnticipacion}`} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm"><span>{describirAnticipacion(item.minutosAnticipacion, item.baseCalculo)}</span><Button type="button" variant="outline" size="sm" onClick={() => onChange(items.filter((_, i) => i !== index))}>Quitar</Button></li>)}</ul> : null}
    <CuandoAviso id="agenda-alta-aviso" borrador={borrador} basePredeterminada={basePredeterminada} fechas={fechas} onChange={cambiar}>
      <p>Los avisos automáticos de la categoría se crean siempre; acá podés sumar otros. Para reprogramar o quitar uno automático, hacelo desde el detalle después de guardar. Los avisos aparecen sólo dentro del sistema.</p>
    </CuandoAviso>
    {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="outline" onClick={agregar}>Agregar aviso</Button>
      {borradorModificado(borrador) ? <Button type="button" variant="ghost" onClick={() => cambiar(BORRADOR_AVISO)}>Descartar</Button> : null}
    </div>
  </section>;
}
