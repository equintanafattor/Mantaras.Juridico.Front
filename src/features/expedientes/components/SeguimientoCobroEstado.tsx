import { AlertTriangle, CalendarX2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { NOMBRES_ESTADO_AGENDA } from "@/features/agenda/lib/estadosAgenda";

import {
  describirPlazoSeguimiento,
  faltaVencimientoSeguimiento,
  formatearFechaCobro,
  seguimientoCerrado,
  seguimientoVencidoConfirmado,
} from "../lib/cobro";
import type { EnvioCobroResponse } from "../types/types";

export default function SeguimientoCobroEstado({
  envio,
  compacto = false,
}: {
  envio: EnvioCobroResponse;
  compacto?: boolean;
}) {
  if (envio.retirado) {
    return <Badge variant="outline" className="rounded-sm">Retirado de cobro</Badge>;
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

      <div className="mt-1 flex flex-wrap items-center gap-1.5">
        <Badge variant="outline" className="rounded-sm">
          {NOMBRES_ESTADO_AGENDA[envio.estadoSeguimiento] ??
            envio.estadoSeguimiento}
        </Badge>

        {vencido && (
          <Badge variant="destructive" className="rounded-sm">
            <AlertTriangle aria-hidden="true" />
            Vencido
          </Badge>
        )}

        {plazo && (
          <span
            className={
              vencido
                ? "text-xs text-destructive"
                : "text-xs text-muted-foreground"
            }
          >
            {plazo}
          </span>
        )}
      </div>
    </div>
  );
}
