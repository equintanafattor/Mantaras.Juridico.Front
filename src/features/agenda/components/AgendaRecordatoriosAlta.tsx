"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BASE_AVISO } from "../lib/avisosAgenda";
import { describirAnticipacion, FACTORES_ANTICIPACION, MAX_MINUTOS_RECORDATORIO, requestDesdeRecordatorioForm, type UnidadAnticipacionAgenda } from "../lib/recordatorioForm";
import type { BaseCalculoRecordatorioAgenda, CrearRecordatorioAgendaRequest } from "../types/types";

const SELECT_CLASS = "h-9 w-full rounded-md border bg-background px-2 text-sm focus-visible:outline-2 focus-visible:outline-ring";
export default function AgendaRecordatoriosAlta({ items, tieneVencimiento, onChange, onDraftChange, predeterminados = false }: {
  items: CrearRecordatorioAgendaRequest[]; tieneVencimiento: boolean; predeterminados?: boolean;
  onChange: (items: CrearRecordatorioAgendaRequest[], resetDraft?: boolean) => void; onDraftChange: (dirty: boolean) => void;
}) {
  const [base, setBase] = useState<BaseCalculoRecordatorioAgenda>("Inicio");
  const [cantidad, setCantidad] = useState("30");
  const [unidad, setUnidad] = useState<UnidadAnticipacionAgenda>("Minutos");
  const [error, setError] = useState<string>();
  function agregar() {
    try {
      if (predeterminados && items.length >= 10) throw new Error("Podés configurar hasta diez avisos automáticos.");
      const request = requestDesdeRecordatorioForm(base, cantidad, unidad, tieneVencimiento);
      if (items.some(item => item.baseCalculo === request.baseCalculo && item.minutosAnticipacion === request.minutosAnticipacion)) throw new Error("Este aviso ya está en la lista.");
      onChange([...items, request], true);
      setBase("Inicio"); setCantidad("30"); setUnidad("Minutos"); setError(undefined);
    } catch (err) { setError(err instanceof Error ? err.message : "Revisá el aviso."); }
  }
  return <section className="space-y-3 border-t pt-4" aria-label="Avisos al guardar">
    <h3 className="font-medium">{predeterminados ? "Avisos automáticos" : "Avisos adicionales"}</h3>
    <p className="text-sm text-muted-foreground">{predeterminados ? "Agregá o quitá avisos y guardá la configuración. Máximo: diez avisos." : "Los avisos automáticos de la categoría se crean siempre; acá podés sumar otros. Para reprogramar o quitar uno automático, hacelo desde el detalle después de guardar."}</p>
    {items.length ? <ul className="space-y-2">{items.map((item, index) => <li key={`${item.baseCalculo}-${item.minutosAnticipacion}`} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm"><span>{describirAnticipacion(item.minutosAnticipacion, item.baseCalculo)}</span><Button type="button" variant="outline" size="sm" onClick={() => onChange(items.filter((_, i) => i !== index))}>Quitar</Button></li>)}</ul> : <p className="text-sm text-muted-foreground">{predeterminados ? "Sin avisos." : "Sin avisos adicionales."}</p>}
    <div className="grid gap-3 @lg:grid-cols-3">
      <div className="space-y-2"><Label htmlFor="agenda-alta-recordatorio-base">Antes de</Label><select id="agenda-alta-recordatorio-base" className={SELECT_CLASS} value={base} onChange={e => { const value = e.target.value as BaseCalculoRecordatorioAgenda; setBase(value); setError(undefined); onDraftChange(value !== "Inicio" || cantidad !== "30" || unidad !== "Minutos"); }}><option value="Inicio">{BASE_AVISO.Inicio}</option><option value="Vencimiento" disabled={!tieneVencimiento}>{BASE_AVISO.Vencimiento}</option></select></div>
      <div className="space-y-2"><Label htmlFor="agenda-alta-recordatorio-cantidad">Anticipación</Label><Input id="agenda-alta-recordatorio-cantidad" type="number" min={0} max={MAX_MINUTOS_RECORDATORIO / FACTORES_ANTICIPACION[unidad]} step={1} value={cantidad} onChange={e => { setCantidad(e.target.value); setError(undefined); onDraftChange(base !== "Inicio" || e.target.value !== "30" || unidad !== "Minutos"); }} /></div>
      <div className="space-y-2"><Label htmlFor="agenda-alta-recordatorio-unidad">Unidad</Label><select id="agenda-alta-recordatorio-unidad" className={SELECT_CLASS} value={unidad} onChange={e => { const value = e.target.value as UnidadAnticipacionAgenda; setUnidad(value); setError(undefined); onDraftChange(base !== "Inicio" || cantidad !== "30" || value !== "Minutos"); }}><option value="Minutos">Minutos</option><option value="Horas">Horas</option><option value="Dias">Días</option></select></div>
    </div>
    <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" onClick={agregar}>Agregar a la lista</Button><Button type="button" variant="ghost" onClick={() => { setBase("Inicio"); setCantidad("30"); setUnidad("Minutos"); setError(undefined); onDraftChange(false); }}>Descartar</Button></div>
    <p className="text-xs text-muted-foreground">Con 0 avisa en el momento. Si la fecha no tiene hora, el aviso se calcula desde las 9:00. Hasta 365 días antes. Los avisos aparecen sólo dentro del sistema.</p>
    {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
  </section>;
}
