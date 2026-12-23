import { AlertTriangle, CalendarX2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { estadoVisibleAgenda } from "@/features/agenda/lib/estadosAgenda";
import { textoVencio } from "@/features/agenda/lib/situacionAgenda";

import {
  describirPlazoSeguimiento,
  faltaVencimientoSeguimiento,
  fechaHoyArgentina,
  formatearFechaCobro,
  seguimientoCerrado,
  seguimientoVencidoConfirmado,
} from "../lib/cobro";
import { ESTADO_ENVIO_LABELS } from "../lib/plazoCobro";
import type { EnvioCobroResponse } from "../types/types";

export default function SeguimientoCobroEstado({
  envio,
  compacto = false,
}: {
  envio: EnvioCobroResponse;
  compacto?: boolean;
}) {
  // Anulado o retirado: historial. Se muestra la fecha de Agenda tal cual, sin presentarla como plazo en curso.
  if (envio.estado !== "Vigente") {
    return (
      <div className="min-w-0">
        <Badge variant="outline" className="rounded-sm bg-muted text-muted-foreground">
          {ESTADO_ENVIO_LABELS[envio.estado] ?? envio.estado}
        </Badge>
        <p className="mt-1 text-xs text-muted-foreground">
          {envio.fechaVencimiento ? "Vencimiento" : "Fecha en Agenda"}: {formatearFechaCobro(envio.fechaVencimiento ?? envio.fechaSeguimiento)}
          {" · "}
          {estadoVisibleAgenda(envio.estadoSeguimiento)}
        </p>
      </div>
    );
  }

  const plazo = describirPlazoSeguimiento(envio);
  const vencido = seguimientoVencidoConfirmado(envio);
  const faltaVencimiento = faltaVencimientoSeguimiento(envio);

  return (
    <div className="min-w-0">
      {faltaVencimiento ? (
        <div className="space-y-0.5" data-vencimiento="falta">
          <p className="flex items-center gap-1.5 text-sm font-medium text-amber-800 dark:text-amber-400">
            <CalendarX2 className="size-4 shrink-0" aria-hidden="true" />
            Vencimiento sin definir
          </p>
          <p className="text-xs text-muted-foreground">
            {seguimientoCerrado(envio) ? "" : "El estudio tiene que definirlo. "}
            Fecha en Agenda, solo como referencia:{" "}
            {formatearFechaCobro(envio.fechaSeguimiento)}.
          </p>
        </div>
      ) : (
        <p className={compacto ? "text-sm" : "text-sm font-medium"}>
          {formatearFechaCobro(envio.fechaSeguimiento)}
        </p>
      )}

      {/* Vencido: una sola advertencia («Venció el DD/MM»), sin sumar «Pendiente» ni «Vencido». */}
      <div className="mt-1 flex flex-wrap items-center gap-1.5">
        {vencido ? (
          <Badge variant="destructive" className="rounded-sm">
            <AlertTriangle aria-hidden="true" />
            {textoVencio(envio.fechaVencimiento ?? envio.fechaSeguimiento, fechaHoyArgentina())}
          </Badge>
        ) : (
          <>
            <Badge variant="outline" className="rounded-sm">
              {estadoVisibleAgenda(envio.estadoSeguimiento)}
            </Badge>
            {plazo && <span className="text-xs text-muted-foreground">{plazo}</span>}
          </>
        )}
      </div>
    </div>
  );
}
