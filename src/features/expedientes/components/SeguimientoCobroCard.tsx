"use client";

import { useState } from "react";
import Link from "next/link";
import { BriefcaseBusiness, HandCoins, Plus, Send } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TACTIL } from "@/lib/tactil";
import { cn } from "@/lib/utils";

import { rutaCaso } from "../lib/clienteCobro";
import { resumenAlertaCobro } from "../lib/cobro";
import {
  administrativosDeCobro,
  puedeCrearAdministrativoCobro,
} from "../lib/cobroAdministrativo";
import { ordenarEnvios } from "../lib/plazoCobro";
import type { EnvioCobroResponse, ExpedienteDetalleResponse } from "../types/types";

import AlertaSeguimientoCobroDialog from "./AlertaSeguimientoCobroDialog";
import AnularEnvioCobroDialog from "./AnularEnvioCobroDialog";
import CrearAdministrativoCobroDialog from "./CrearAdministrativoCobroDialog";
import EnvioCobroItem from "./EnvioCobroItem";
import RegistrarEnvioCobroDialog from "./RegistrarEnvioCobroDialog";

export default function SeguimientoCobroCard({
  expediente,
  disabled = false,
}: {
  expediente: ExpedienteDetalleResponse;
  disabled?: boolean;
}) {
  const [crearOpen, setCrearOpen] = useState(false);
  const [registrarEn, setRegistrarEn] = useState<{ casoId: number; titulo: string } | null>(null);
  const [alerta, setAlerta] = useState<EnvioCobroResponse | null>(null);
  const [anular, setAnular] = useState<EnvioCobroResponse | null>(null);
  const [mostrarHistorial, setMostrarHistorial] = useState(false);

  const administrativos = administrativosDeCobro(expediente.casos);
  const envios = ordenarEnvios(expediente.enviosCobro ?? []);
  const vigentes = envios.filter((envio) => envio.estado === "Vigente");
  const historicos = envios.filter((envio) => envio.estado !== "Vigente");
  const visibles = mostrarHistorial ? envios : vigentes;
  const titulos = new Map(expediente.casos.map((caso) => [caso.casoId, caso.titulo]));
  const varios = new Set(envios.map((envio) => envio.casoId)).size > 1;
  const judicial = [{
    expedienteId: expediente.expedienteId,
    caratula: expediente.caratula,
    numeroExpediente: expediente.numeroExpediente,
  }];

  return (
    // Toma el color de Expedientes de cobro aunque se muestre dentro del detalle de un judicial.
    <section
      data-seccion="cobro"
      className={cn("@container overflow-hidden rounded-lg border border-t-4 border-t-primary bg-card", TACTIL)}
    >
      <header className="flex flex-wrap items-center justify-between gap-3 border-b bg-secondary/40 px-5 py-4">
        <div className="flex items-center gap-3">
          <HandCoins className="size-4 text-primary" />
          <h2 className="text-sm font-semibold">Seguimiento de cobro</h2>
          {expediente.enCobro && <Badge variant="outline" className="rounded-sm">En cobro</Badge>}
        </div>
        {(administrativos.length > 0 || envios.length > 0) && (
          <Link
            href="/cobro"
            className="text-xs font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:py-2"
          >
            Ver listado de cobro
          </Link>
        )}
      </header>

      <div className="space-y-5 p-5">
        {administrativos.length === 0 ? (
          <div className="flex flex-col gap-3 @md:flex-row @md:items-center @md:justify-between">
            <p className="text-sm text-muted-foreground">
              {expediente.activo
                ? "Los envíos de cobro se registran en un administrativo de tipo SENTENCIA JUDICIAL vinculado a este judicial."
                : "No se puede crear un administrativo de cobro para un judicial dado de baja."}
            </p>
            {puedeCrearAdministrativoCobro(expediente) && (
              <Button type="button" size="sm" className="shrink-0" disabled={disabled} onClick={() => setCrearOpen(true)}>
                <Plus />
                Crear administrativo de cobro
              </Button>
            )}
          </div>
        ) : (
          <ul className="space-y-2" aria-label="Administrativos de cobro">
            {administrativos.map((caso) => (
              <li key={caso.casoId} className="flex flex-col gap-2 rounded-md border bg-muted/20 p-3 @md:flex-row @md:items-center @md:justify-between">
                <Link href={rutaCaso(caso.casoId)} className="inline-flex min-w-0 items-center gap-2 text-sm font-medium hover:text-primary hover:underline pointer-coarse:min-h-10">
                  <BriefcaseBusiness className="size-4 shrink-0 text-muted-foreground" />
                  <span className="line-clamp-2">{caso.titulo}</span>
                  {!caso.activo && <Badge variant="outline" className="rounded-sm bg-muted text-muted-foreground">Inactivo</Badge>}
                </Link>
                {caso.activo && expediente.activo && (
                  <Button type="button" size="sm" className="shrink-0" disabled={disabled}
                    onClick={() => setRegistrarEn({ casoId: caso.casoId, titulo: caso.titulo })}>
                    <Send />
                    Registrar envío
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}

        {envios.length > 0 && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                {mostrarHistorial ? "Envíos" : "Envíos vigentes"}
              </h3>
              {historicos.length > 0 && (
                <Button type="button" variant="ghost" size="sm" onClick={() => setMostrarHistorial((v) => !v)}>
                  {mostrarHistorial
                    ? "Ocultar historial"
                    : historicos.length === 1 ? "Ver historial (1)" : `Ver historial (${historicos.length})`}
                </Button>
              )}
            </div>

            {visibles.length === 0 ? (
              <p className="text-sm text-muted-foreground">No hay envíos vigentes.</p>
            ) : (
              <div className="space-y-2">
                {visibles.map((envio) => (
                  <EnvioCobroItem
                    key={envio.envioCobroExpedienteId}
                    envio={envio}
                    administrativo={varios || !administrativos.some((caso) => caso.casoId === envio.casoId)
                      ? { titulo: titulos.get(envio.casoId) ?? `Administrativo #${envio.casoId}` }
                      : undefined}
                    disabled={disabled}
                    onVerSeguimiento={() => setAlerta(envio)}
                    onAnular={() => setAnular(envio)}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {crearOpen && (
        <CrearAdministrativoCobroDialog
          expediente={expediente}
          onClose={() => setCrearOpen(false)}
          onCreado={() => setCrearOpen(false)}
        />
      )}
      {registrarEn && (
        <RegistrarEnvioCobroDialog
          casoId={registrarEn.casoId}
          administrativoTitulo={registrarEn.titulo}
          judiciales={judicial}
          onClose={() => setRegistrarEn(null)}
        />
      )}
      {alerta && (
        <AlertaSeguimientoCobroDialog
          entrada={resumenAlertaCobro(alerta, expediente)}
          onClose={() => setAlerta(null)}
        />
      )}
      {anular && <AnularEnvioCobroDialog envio={anular} onClose={() => setAnular(null)} />}
    </section>
  );
}
