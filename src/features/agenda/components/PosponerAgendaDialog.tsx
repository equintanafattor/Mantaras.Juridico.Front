"use client";

import { useRef, useState } from "react";
import { AlertTriangle, CalendarClock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ApiError } from "@/lib/api/apiClient";
import { TACTIL } from "@/lib/tactil";
import { cn } from "@/lib/utils";
import { usePosponerAgenda, useVistaPreviaPosponerAgenda } from "../hooks/useAgenda";
import { fechaHoyAgenda } from "../lib/agendaForm";
import {
  advertenciaAvisosPosponer, campoPosponer, detallePosponer, fechaActualPosponer, fechaMinimaPosponer,
  mensajeErrorPosponer, nombreFechaPosponer, textoAvisosPosponer, validarPosponer,
} from "../lib/posponerAgenda";
import { mostrarFechaAgenda } from "../lib/periodoAgenda";
import { sumarDias } from "../lib/situacionAgenda";
import type { EntradaAgendaResponse } from "../types/types";

function mensajeError(err: unknown) {
  return err instanceof ApiError ? mensajeErrorPosponer(err.errors, err.message) : mensajeErrorPosponer(undefined, err instanceof Error ? err.message : undefined);
}

// Elegir una nueva fecha y posponer en una sola operación (POST /posponer): fecha, estado y avisos se guardan juntos.
// Antes de confirmar, el servidor informa cuántos avisos se mueven y si alguno queda en el pasado (vista previa).
export default function PosponerAgendaDialog({ entrada, onClose, onPospuesta }: {
  entrada: EntradaAgendaResponse; onClose: () => void; onPospuesta: (actualizada: EntradaAgendaResponse, avisosMovidos: number) => void;
}) {
  const hoy = fechaHoyAgenda();
  const posponer = usePosponerAgenda();
  const enviando = useRef(false);
  const actual = fechaActualPosponer(entrada);
  const minima = fechaMinimaPosponer(entrada, hoy);
  const base = actual && actual > hoy ? actual : hoy;
  const rapidas = [
    { label: "Mañana", fecha: sumarDias(hoy, 1) },
    { label: "En 1 semana", fecha: sumarDias(base, 7) },
    { label: "En 1 mes", fecha: sumarDias(base, 30) },
  ].filter(item => !validarPosponer(entrada, item.fecha, hoy));
  const [fecha, setFecha] = useState(() => rapidas[0]?.fecha ?? minima);
  const [error, setError] = useState<string>();
  const invalida = validarPosponer(entrada, fecha, hoy);
  const vistaPrevia = useVistaPreviaPosponerAgenda(entrada.entradaAgendaId, invalida ? undefined : fecha);
  const vista = vistaPrevia.data?.fecha === fecha ? vistaPrevia.data : undefined;
  const nombre = nombreFechaPosponer(entrada);
  const sinFecha = campoPosponer(entrada) === "sin-fecha";
  const advertencia = advertenciaAvisosPosponer(vista);
  const listo = !invalida && vista !== undefined && !vistaPrevia.isError;

  function elegir(valor: string) { setFecha(valor); setError(undefined); }

  async function confirmar() {
    if (enviando.current) return;
    if (invalida) { setError(invalida); return; }
    if (!listo) return;
    enviando.current = true; setError(undefined);
    try {
      const movidos = vista?.avisosAMover ?? 0;
      onPospuesta(await posponer.mutateAsync({ id: entrada.entradaAgendaId, request: { fecha } }), movidos);
    } catch (err) { setError(mensajeError(err)); }
    finally { enviando.current = false; }
  }

  return <Dialog open onOpenChange={open => { if (!open && !posponer.isPending) onClose(); }}>
    <DialogContent showCloseButton={!posponer.isPending} className={cn(TACTIL, "max-h-[92dvh] overflow-y-auto sm:max-w-md")}>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2"><CalendarClock className="size-5 shrink-0" aria-hidden="true" />Posponer</DialogTitle>
        <DialogDescription className="break-words">{entrada.titulo}</DialogDescription>
      </DialogHeader>
      <form className="space-y-4" onSubmit={event => { event.preventDefault(); void confirmar(); }}>
        <p className="text-sm">
          {sinFecha ? "Todavía no tiene fecha. " : <>{nombre} actual: <strong>{actual ? mostrarFechaAgenda(actual) : "—"}</strong>. </>}
          Se cambia la <strong>{nombre.toLowerCase()}</strong> y queda pendiente.
        </p>
        <fieldset disabled={posponer.isPending} className="min-w-0 space-y-2">
          <Label htmlFor="posponer-fecha">Nueva {nombre.toLowerCase()}</Label>
          {rapidas.length > 0 ? <div className="flex flex-wrap gap-2" role="group" aria-label="Fechas rápidas">
            {rapidas.map(item => <Button key={item.label} type="button" size="sm" variant={fecha === item.fecha ? "secondary" : "outline"} aria-pressed={fecha === item.fecha} onClick={() => elegir(item.fecha)}>{item.label}</Button>)}
          </div> : null}
          <Input id="posponer-fecha" type="date" min={minima} max="9999-12-31" value={fecha} required aria-invalid={invalida && fecha ? true : undefined} aria-describedby="posponer-ayuda posponer-detalle" onChange={event => elegir(event.target.value)} />
          <p id="posponer-ayuda" className="text-xs text-muted-foreground">Tiene que ser posterior a la actual y no anterior a hoy.</p>
          {invalida && fecha ? <p className="text-sm text-destructive">{invalida}</p> : !invalida ? <p className="text-sm text-muted-foreground">Nueva fecha: <strong className="text-foreground">{mostrarFechaAgenda(fecha)}</strong></p> : null}
        </fieldset>
        <div id="posponer-detalle" className="space-y-2" aria-live="polite">
          <ul className="list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">
            {detallePosponer(entrada, hoy).map(linea => <li key={linea}>{linea}</li>)}
          </ul>
          {invalida ? null : vistaPrevia.isError ? <p role="alert" className="text-sm text-destructive">{mensajeError(vistaPrevia.error)}</p>
            : !vista ? <p className="text-sm text-muted-foreground">Revisando los avisos…</p>
              : <section aria-label="Avisos" className="space-y-1.5 rounded-md border bg-muted/30 px-3 py-2 text-sm">
                <ul className="space-y-0.5">{textoAvisosPosponer(vista, actual).map(linea => <li key={linea}>{linea}</li>)}</ul>
                {advertencia ? <p role="status" className="flex items-start gap-1.5 text-amber-900 dark:text-amber-200"><AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{advertencia}</p> : null}
              </section>}
        </div>
        {error ? <p role="alert" className="whitespace-pre-wrap text-sm text-destructive">{error}</p> : null}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" disabled={posponer.isPending} onClick={onClose}>Volver</Button>
          <Button type="submit" disabled={posponer.isPending || !listo}>{posponer.isPending ? "Guardando…" : "Posponer"}</Button>
        </div>
      </form>
    </DialogContent>
  </Dialog>;
}
