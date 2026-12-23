"use client";

import Link from "next/link";
import { BellRing, Ban, BriefcaseBusiness, Scale } from "lucide-react";

import { Button } from "@/components/ui/button";
import AdvertenciasCalculo from "@/features/agenda/components/AdvertenciasCalculo";
import { cn } from "@/lib/utils";

import { rutaCaso, rutaExpediente } from "../lib/clienteCobro";
import { faltaVencimientoSeguimiento, formatearFechaCobro, TIPO_DOCUMENTO_COBRO_LABELS } from "../lib/cobro";
import { describirPlazo, envioVigente, PLAZO_NO_REGISTRADO } from "../lib/plazoCobro";
import type { EnvioCobroResponse } from "../types/types";

import SeguimientoCobroEstado from "./SeguimientoCobroEstado";

export function formatearFechaHora(value: string) {
  const fecha = new Date(value);

  if (Number.isNaN(fecha.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat("es-AR", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "America/Argentina/Buenos_Aires",
  }).format(fecha);
}

function Auditoria({ envio }: { envio: EnvioCobroResponse }) {
  return (
    <div className="space-y-0.5 text-xs text-muted-foreground">
      <p>
        Registrado el {formatearFechaHora(envio.fechaRegistro)}
        {envio.usuarioRegistro ? ` por ${envio.usuarioRegistro}` : ""}
      </p>
      {envio.anulado && envio.fechaAnulacion && (
        <p>
          Anulado el {formatearFechaHora(envio.fechaAnulacion)}
          {envio.usuarioAnulacion ? ` por ${envio.usuarioAnulacion}` : ""}
          {envio.motivoAnulacion ? `. Motivo: ${envio.motivoAnulacion}` : ""}
        </p>
      )}
      {envio.retirado && envio.fechaRetiro && (
        <p>
          Retirado de cobro el {formatearFechaHora(envio.fechaRetiro)}
          {envio.usuarioRetiro ? ` por ${envio.usuarioRetiro}` : ""}
        </p>
      )}
    </div>
  );
}

/**
 * Un envío con su seguimiento propio.
 * `judicial` y `administrativo` agregan un enlace a cada uno cuando el contexto no los deja claros.
 */
export default function EnvioCobroItem({
  envio,
  judicial,
  administrativo,
  compacto = false,
  disabled = false,
  onVerSeguimiento,
  onAnular,
}: {
  envio: EnvioCobroResponse;
  judicial?: { caratula: string; numeroExpediente: string | null };
  administrativo?: { titulo: string };
  compacto?: boolean;
  disabled?: boolean;
  onVerSeguimiento: () => void;
  onAnular?: () => void;
}) {
  const vigente = envioVigente(envio);
  const plazo = describirPlazo(envio.plazo);

  return (
    <article
      data-envio-id={envio.envioCobroExpedienteId}
      data-estado-envio={envio.estado}
      className={cn("rounded-md border p-3", !vigente && "bg-muted/30")}
    >
      {(judicial || administrativo) && (
        <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {administrativo && (
            <Link href={rutaCaso(envio.casoId)} className="inline-flex items-center gap-1 hover:text-primary hover:underline pointer-coarse:min-h-10">
              <BriefcaseBusiness className="size-3.5 shrink-0" />
              <span className="line-clamp-1">{administrativo.titulo}</span>
            </Link>
          )}
          {judicial && (
            <Link href={rutaExpediente(envio.expedienteId)} className="inline-flex items-center gap-1 hover:text-primary hover:underline pointer-coarse:min-h-10">
              <Scale className="size-3.5 shrink-0" />
              <span className="line-clamp-1">
                {judicial.caratula}
                {judicial.numeroExpediente ? ` · ${judicial.numeroExpediente}` : ""}
              </span>
            </Link>
          )}
        </div>
      )}

      <dl className={cn("grid gap-3 text-sm", compacto ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-2 @lg:grid-cols-4")}>
        <div>
          <dt className="text-xs text-muted-foreground">Documento</dt>
          <dd className="mt-0.5">{TIPO_DOCUMENTO_COBRO_LABELS[envio.tipoDocumento] ?? envio.tipoDocumento}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Envío</dt>
          <dd className="mt-0.5">{formatearFechaCobro(envio.fechaEnvio)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Plazo</dt>
          <dd className={cn("mt-0.5", plazo === PLAZO_NO_REGISTRADO && "italic text-muted-foreground")}>{plazo}</dd>
        </div>
        <div className="col-span-2 sm:col-span-1">
          <dt className="text-xs text-muted-foreground">Seguimiento</dt>
          <dd className="mt-0.5">
            <SeguimientoCobroEstado envio={envio} compacto />
          </dd>
        </div>
      </dl>

      {/* Hablan de la fecha calculada: si falta el vencimiento o es historial, no corresponden. */}
      {!compacto && vigente && !faltaVencimientoSeguimiento(envio) && (
        <div className="mt-3">
          <AdvertenciasCalculo advertencias={envio.advertencias} />
        </div>
      )}

      <div className="mt-3 flex flex-col gap-2 border-t pt-3 sm:flex-row sm:items-end sm:justify-between">
        {compacto ? <span /> : <Auditoria envio={envio} />}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onVerSeguimiento}>
            <BellRing />
            Ver seguimiento
          </Button>
          {vigente && onAnular && (
            <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={onAnular}>
              <Ban />
              Anular envío
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}
