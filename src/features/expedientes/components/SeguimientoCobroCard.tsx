"use client";

import { useState } from "react";
import { BellRing, HandCoins, Send } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import AdvertenciasCalculo from "@/features/agenda/components/AdvertenciasCalculo";
import { TACTIL } from "@/lib/tactil";
import { cn } from "@/lib/utils";

import {
  faltaVencimientoSeguimiento,
  formatearFechaCobro,
  resumenAlertaCobro,
  TIPO_DOCUMENTO_COBRO_LABELS,
} from "../lib/cobro";
import type { ExpedienteDetalleResponse } from "../types/types";

import AlertaSeguimientoCobroDialog from "./AlertaSeguimientoCobroDialog";
import QuitarDeCobroDialog from "./QuitarDeCobroDialog";
import RegistrarEnvioCobroDialog from "./RegistrarEnvioCobroDialog";
import SeguimientoCobroEstado from "./SeguimientoCobroEstado";

function formatearFechaHora(value: string) {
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

export default function SeguimientoCobroCard({
  expediente,
  disabled = false,
}: {
  expediente: ExpedienteDetalleResponse;
  disabled?: boolean;
}) {
  const [registrarOpen, setRegistrarOpen] = useState(false);
  const [alertaOpen, setAlertaOpen] = useState(false);
  const [quitarOpen, setQuitarOpen] = useState(false);

  const envio = expediente.envioCobro ?? null;

  return (
    // Toma el color de Expedientes de cobro aunque se muestre dentro del
    // detalle de un expediente judicial.
    <section
      data-seccion="cobro"
      className={cn(
        "@container overflow-hidden rounded-lg border border-t-4 border-t-primary bg-card",
        TACTIL,
      )}
    >
      <header className="flex flex-wrap items-center justify-between gap-3 border-b bg-secondary/40 px-5 py-4">
        <div className="flex items-center gap-3">
          <HandCoins className="size-4 text-primary" />
          <h2 className="text-sm font-semibold">Seguimiento de cobro</h2>
        </div>

        {envio && (
          <Link
            href="/cobro"
            className="text-xs font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:py-2"
          >
            Ver listado de cobro
          </Link>
        )}
      </header>

      {envio ? (
        <div className="space-y-5 p-5">
          <dl className="grid gap-5 @lg:grid-cols-3">
            <div>
              <dt className="text-xs font-medium text-muted-foreground">
                Documento enviado
              </dt>
              <dd className="mt-1 text-sm leading-6">
                {TIPO_DOCUMENTO_COBRO_LABELS[envio.tipoDocumento] ??
                  envio.tipoDocumento}
              </dd>
            </div>

            <div>
              <dt className="text-xs font-medium text-muted-foreground">
                Fecha de envío
              </dt>
              <dd className="mt-1 text-sm leading-6">
                {formatearFechaCobro(envio.fechaEnvio)}
              </dd>
            </div>

            <div>
              <dt className="text-xs font-medium text-muted-foreground">
                {envio.retirado || faltaVencimientoSeguimiento(envio)
                  ? "Seguimiento"
                  : "Seguimiento (120 días hábiles)"}
              </dt>
              <dd className="mt-1">
                <SeguimientoCobroEstado envio={envio} />
              </dd>
            </div>
          </dl>

          {/* Hablan de la fecha calculada: si falta el vencimiento, no corresponden. */}
          {envio.retirado || faltaVencimientoSeguimiento(envio) ? null : (
            <AdvertenciasCalculo advertencias={envio.advertencias} />
          )}

          {envio.retirado && envio.fechaRetiro && (
            <p className="text-sm">
              Retirado el {formatearFechaHora(envio.fechaRetiro)}
              {envio.usuarioRetiro ? ` por ${envio.usuarioRetiro}` : ""}
            </p>
          )}

          <div className="flex flex-col gap-3 border-t pt-4 @md:flex-row @md:items-center @md:justify-between">
            <p className="text-xs text-muted-foreground">
              Registrado el {formatearFechaHora(envio.fechaRegistro)}
              {envio.usuarioRegistro ? ` por ${envio.usuarioRegistro}` : ""}
            </p>

            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setAlertaOpen(true)}>
                <BellRing />
                Ver seguimiento
              </Button>
              {!envio.retirado && (
                <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => setQuitarOpen(true)}>
                  Quitar de cobro
                </Button>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-4 p-5 @md:flex-row @md:items-center @md:justify-between">
          <p className="text-sm text-muted-foreground">
            {expediente.activo
              ? "Todavía no se registró el envío de una cédula u oficio de cobro."
              : "Sin envío de cobro registrado. No se puede registrar en un expediente dado de baja."}
          </p>

          {expediente.activo && (
            <Button
              type="button"
              size="sm"
              className="shrink-0"
              disabled={disabled}
              onClick={() => setRegistrarOpen(true)}
            >
              <Send />
              Registrar envío
            </Button>
          )}
        </div>
      )}

      {registrarOpen && (
        <RegistrarEnvioCobroDialog
          expediente={expediente}
          onClose={() => setRegistrarOpen(false)}
        />
      )}

      {alertaOpen && envio && (
        <AlertaSeguimientoCobroDialog
          entrada={resumenAlertaCobro(envio, expediente)}
          onClose={() => setAlertaOpen(false)}
        />
      )}
      {quitarOpen && (
        <QuitarDeCobroDialog
          expedienteId={expediente.expedienteId}
          onClose={() => setQuitarOpen(false)}
        />
      )}
    </section>
  );
}
