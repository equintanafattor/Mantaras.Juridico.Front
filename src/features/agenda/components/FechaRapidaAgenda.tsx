"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { fechaHoyAgenda } from "../lib/agendaForm";
import { mostrarFechaCorta, SIN_FECHA, sumarDias } from "../lib/situacionAgenda";

/**
 * Hoy, Mañana (días de Argentina) o una fecha elegida.
 * «Sin fecha» sólo aparece con onSinFecha, cuando la API la permite. Es una elección explícita:
 * borrar el campo de fecha no equivale a elegirla.
 */
export default function FechaRapidaAgenda({ campo, label, value, error, sinFecha = false, onSinFecha, onChange }: {
  campo: "fechaInicio" | "fechaVencimiento"; label: string; value: string; error?: string; sinFecha?: boolean; onSinFecha?: () => void; onChange: (value: string) => void;
}) {
  const [eligiendo, setEligiendo] = useState(false);
  const id = `agenda-form-${campo}`;
  const hoy = fechaHoyAgenda(), manana = sumarDias(hoy, 1);
  const otra = eligiendo || (value !== "" && value !== hoy && value !== manana);
  const opciones = [
    { texto: "Hoy", activa: !otra && value === hoy, elegir: () => { setEligiendo(false); onChange(hoy); } },
    { texto: "Mañana", activa: !otra && value === manana, elegir: () => { setEligiendo(false); onChange(manana); } },
    { texto: "Elegir fecha", activa: otra, elegir: () => {
      setEligiendo(true);
      // Deja de ser «Sin fecha»: hasta completar la fecha, no se puede guardar.
      if (sinFecha) onChange("");
    } },
    ...(onSinFecha ? [{ texto: SIN_FECHA, activa: sinFecha && !otra, elegir: () => { setEligiendo(false); onSinFecha(); } }] : []),
  ];
  return <div className="min-w-0 space-y-2" role="group" aria-labelledby={`${id}-label`}>
    <p id={`${id}-label`} className="text-sm font-medium leading-none">{label}</p>
    <div className="flex flex-wrap items-center gap-2">
      {opciones.map(({ texto, activa, elegir }, indice) => <Button key={texto} type="button" variant="outline" aria-pressed={activa}
        data-foco-error={indice === 0 && !otra ? campo : undefined} aria-describedby={error ? `${id}-error` : undefined}
        className={cn("h-9 px-3", activa && "border-primary bg-primary/10 font-semibold text-primary hover:bg-primary/15 hover:text-primary")} onClick={elegir}>{texto}</Button>)}
      {otra ? <Input id={id} data-campo={campo} data-foco-error={campo} autoFocus={eligiendo} type="date" min="0001-01-02" max="9999-12-31" className="h-9 w-full @sm:w-44"
        aria-label={`${label} Fecha`} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : undefined} value={value}
        onChange={e => { setEligiendo(true); onChange(e.target.value); }} /> : null}
      {value ? <span className="text-sm text-muted-foreground" data-fecha-elegida={value}>{mostrarFechaCorta(value, hoy)}</span> : null}
    </div>
    {error ? <p id={`${id}-error`} data-error-campo={campo} role="alert" className="text-sm text-destructive">{error}</p> : null}
  </div>;
}
