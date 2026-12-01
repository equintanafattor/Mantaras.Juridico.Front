"use client";

import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { BASE_AVISO, fechaHoraAviso, type FechasEntrada } from "../lib/avisosAgenda";
import { fechaDesdeBorrador, type BorradorAviso, type OpcionAviso } from "../lib/borradorAviso";
import { mostrarFechaAgenda } from "../lib/periodoAgenda";
import { FACTORES_ANTICIPACION, MAX_MINUTOS_RECORDATORIO, type UnidadAnticipacionAgenda } from "../lib/recordatorioForm";
import type { BaseCalculoRecordatorioAgenda } from "../types/types";

const SELECT_CLASS = "h-9 w-full rounded-md border bg-background px-2 text-sm focus-visible:outline-2 focus-visible:outline-ring";
const OPCIONES: { id: OpcionAviso; texto: string }[] = [
  { id: "mismoDia", texto: "El mismo día" },
  { id: "unDia", texto: "1 día antes" },
  { id: "otra", texto: "Otra anticipación" },
];

/** Cuándo aparece un aviso de una entrada. No pide hora: la API la toma de la fecha de referencia. */
export default function CuandoAviso({ id, borrador, basePredeterminada, fechas, onChange, children }: {
  id: string; borrador: BorradorAviso; basePredeterminada: BaseCalculoRecordatorioAgenda; fechas: FechasEntrada;
  onChange: (next: BorradorAviso) => void;
  // Explicaciones propias de cada pantalla, dentro de «Más opciones del aviso».
  children?: ReactNode;
}) {
  const [abiertoEn] = useState(() => Date.now());
  const base = borrador.base ?? basePredeterminada;
  const [fechaBase, horaBase] = base === "Inicio" ? [fechas.fechaInicio, fechas.horaInicio] : [fechas.fechaVencimiento, fechas.horaVencimiento];
  const fecha = fechaDesdeBorrador(borrador, basePredeterminada, fechas);

  function cambiar(cambios: Partial<BorradorAviso>) { onChange({ ...borrador, ...cambios }); }

  return <div className="min-w-0 space-y-3">
    <div role="group" aria-labelledby={`${id}-cuando`} className="space-y-2">
      <p id={`${id}-cuando`} className="text-sm font-medium leading-none">Cuándo</p>
      <div className="flex flex-wrap gap-2">
        {OPCIONES.map(opcion => {
          const activa = borrador.opcion === opcion.id;
          return <Button key={opcion.id} type="button" variant="outline" aria-pressed={activa} className={cn("h-9 px-3", activa && "border-primary bg-primary/10 font-semibold text-primary hover:bg-primary/15 hover:text-primary")} onClick={() => cambiar({ opcion: opcion.id })}>{opcion.texto}</Button>;
        })}
      </div>
    </div>
    {borrador.opcion === "otra" ? <div className="grid grid-cols-2 gap-3 @lg:max-w-80">
      <div className="min-w-0 space-y-2"><Label htmlFor={`${id}-cantidad`}>Anticipación</Label><Input id={`${id}-cantidad`} type="number" min={0} max={MAX_MINUTOS_RECORDATORIO / FACTORES_ANTICIPACION[borrador.unidad]} step={1} required value={borrador.cantidad} onChange={e => cambiar({ cantidad: e.target.value })} /></div>
      <div className="min-w-0 space-y-2"><Label htmlFor={`${id}-unidad`}>Unidad</Label><select id={`${id}-unidad`} className={SELECT_CLASS} value={borrador.unidad} onChange={e => cambiar({ unidad: e.target.value as UnidadAnticipacionAgenda })}><option value="Minutos">Minutos</option><option value="Horas">Horas</option><option value="Dias">Días</option></select></div>
    </div> : null}
    <p className="text-sm text-muted-foreground" data-referencia-aviso={base}>
      {fechaBase ? `Según ${base === "Inicio" ? "el inicio del evento" : "la fecha límite"}: ${mostrarFechaAgenda(fechaBase)}, ${horaBase ? horaBase.slice(0, 5) : "sin hora"}.`
        : `Según ${base === "Inicio" ? "el inicio del evento: falta elegir esa fecha" : "la fecha límite: falta indicarla"}.`}
    </p>
    {fecha ? <div role="status" className="space-y-1 text-sm">
      <p>Aparecerá el <strong className="font-medium">{fechaHoraAviso(fecha)}</strong>.</p>
      {fecha.getTime() <= abiertoEn ? <p className="rounded-md border border-amber-600/40 bg-amber-50/50 px-3 py-2 dark:bg-amber-950/10">Ese horario ya pasó: el aviso va a quedar como pendiente de ver apenas se guarde.</p> : null}
    </div> : null}
    <details className="text-sm">
      <summary className="w-fit cursor-pointer rounded-sm py-1 text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:py-2.5">Más opciones del aviso</summary>
      <div className="space-y-3 pt-2">
        <div className="space-y-2 @lg:max-w-80"><Label htmlFor={`${id}-base`}>Calcular según</Label><select id={`${id}-base`} className={SELECT_CLASS} value={base} onChange={e => cambiar({ base: e.target.value as BaseCalculoRecordatorioAgenda })}><option value="Inicio">{BASE_AVISO.Inicio}</option><option value="Vencimiento" disabled={!fechas.fechaVencimiento}>{BASE_AVISO.Vencimiento}</option></select></div>
        <div className="space-y-1 text-xs text-muted-foreground">
          <p>El aviso usa la hora de la fecha de referencia; si no tiene, las 9:00. «El mismo día» avisa en ese momento. Podés avisar hasta 365 días antes. Horarios de Argentina.</p>
          {children}
        </div>
      </div>
    </details>
  </div>;
}
