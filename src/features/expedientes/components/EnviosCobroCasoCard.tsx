"use client";

import { useState } from "react";
import Link from "next/link";
import { HandCoins, Send } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { CasoDetalleResponse } from "@/features/casos/types/types";
import { TACTIL } from "@/lib/tactil";
import { cn } from "@/lib/utils";

import { useEnviosCobroCaso } from "../hooks/useCobro";
import { resumenAlertaCobro } from "../lib/cobro";
import { ordenarEnvios } from "../lib/plazoCobro";
import type { EnvioCobroResponse } from "../types/types";

import AlertaSeguimientoCobroDialog from "./AlertaSeguimientoCobroDialog";
import AnularEnvioCobroDialog from "./AnularEnvioCobroDialog";
import EnvioCobroItem from "./EnvioCobroItem";
import RegistrarEnvioCobroDialog from "./RegistrarEnvioCobroDialog";

/**
 * Envíos de cobro del administrativo. Se muestra en los SENTENCIA JUDICIAL y, como historial,
 * en los de otro tipo que tienen envíos anteriores a cobro por administrativo.
 */
export default function EnviosCobroCasoCard({
  caso,
  disabled = false,
}: {
  caso: CasoDetalleResponse;
  disabled?: boolean;
}) {
  const query = useEnviosCobroCaso(caso.casoId);
  const [registrar, setRegistrar] = useState(false);
  const [alerta, setAlerta] = useState<EnvioCobroResponse | null>(null);
  const [anular, setAnular] = useState<EnvioCobroResponse | null>(null);

  const esCobro = caso.esSentenciaJudicial === true;
  const envios = ordenarEnvios(query.data ?? []);

  if (!esCobro && envios.length === 0) return null;

  const judiciales = caso.expedientes.filter((expediente) => expediente.activo);
  const datosJudicial = new Map(caso.expedientes.map((expediente) => [expediente.expedienteId, expediente]));
  const puedeRegistrar = esCobro && caso.activo && judiciales.length > 0;
  const vigentes = envios.filter((envio) => envio.estado === "Vigente").length;

  return (
    <section
      data-seccion="cobro"
      className={cn("@container overflow-hidden rounded-lg border border-t-4 border-t-primary bg-card", TACTIL)}
    >
      <header className="flex flex-wrap items-center justify-between gap-3 border-b bg-secondary/40 px-5 py-4">
        <div className="flex items-center gap-3">
          <HandCoins className="size-4 text-primary" />
          <h2 className="text-sm font-semibold">Envíos de cobro</h2>
          {vigentes > 0 && (
            <Badge variant="outline" className="rounded-sm">
              {vigentes === 1 ? "1 vigente" : `${vigentes} vigentes`}
            </Badge>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link href="/cobro" className="text-xs font-medium text-primary underline-offset-4 hover:underline pointer-coarse:py-2">
            Ver listado de cobro
          </Link>
          {puedeRegistrar && (
            <Button type="button" size="sm" disabled={disabled} onClick={() => setRegistrar(true)}>
              <Send />
              Registrar envío
            </Button>
          )}
        </div>
      </header>

      <div className="space-y-3 p-5">
        {!esCobro && (
          <p className="text-sm text-muted-foreground">
            Este administrativo no es de cobro: sus envíos se conservan como historial. Los envíos nuevos se
            registran en un administrativo SENTENCIA JUDICIAL.
          </p>
        )}
        {esCobro && judiciales.length === 0 && (
          <p className="text-sm text-muted-foreground">
            Vinculá un expediente judicial activo para registrar envíos.
          </p>
        )}

        {query.isPending ? (
          <Skeleton className="h-24 w-full" />
        ) : query.isError ? (
          <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-destructive">
            <span>{query.error instanceof Error ? query.error.message : "No pudimos cargar los envíos."}</span>
            <Button type="button" variant="outline" size="sm" onClick={() => void query.refetch()}>Reintentar</Button>
          </div>
        ) : envios.length === 0 ? (
          <p className="text-sm text-muted-foreground">Todavía no hay envíos registrados.</p>
        ) : (
          envios.map((envio) => {
            const judicial = datosJudicial.get(envio.expedienteId);
            return (
              <EnvioCobroItem
                key={envio.envioCobroExpedienteId}
                envio={envio}
                judicial={{
                  caratula: judicial?.caratula ?? `Judicial #${envio.expedienteId}`,
                  numeroExpediente: judicial?.numeroExpediente ?? null,
                }}
                disabled={disabled}
                onVerSeguimiento={() => setAlerta(envio)}
                onAnular={() => setAnular(envio)}
              />
            );
          })
        )}
      </div>

      {registrar && (
        <RegistrarEnvioCobroDialog
          casoId={caso.casoId}
          administrativoTitulo={caso.titulo}
          judiciales={judiciales}
          onClose={() => setRegistrar(false)}
        />
      )}
      {alerta && (
        <AlertaSeguimientoCobroDialog
          entrada={resumenAlertaCobro(alerta, {
            expedienteId: alerta.expedienteId,
            caratula: datosJudicial.get(alerta.expedienteId)?.caratula ?? `Judicial #${alerta.expedienteId}`,
            numeroExpediente: datosJudicial.get(alerta.expedienteId)?.numeroExpediente ?? null,
            casos: [{ casoId: caso.casoId, titulo: caso.titulo, numeroExpedienteAnses: caso.numeroExpedienteAnses }],
          })}
          onClose={() => setAlerta(null)}
        />
      )}
      {anular && <AnularEnvioCobroDialog envio={anular} onClose={() => setAnular(null)} />}
    </section>
  );
}
