"use client";

import { useId, useState } from "react";
import { AlertCircle, Link2, Loader2, Search } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DIALOG_PANEL,
  DIALOG_PANEL_ENCABEZADO,
  DIALOG_PIE,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { TACTIL } from "@/lib/tactil";
import { cn } from "@/lib/utils";

import { useExpedientes } from "../hooks/useExpedientes";
import { useVincularExpedienteACaso } from "../hooks/useVincularExpedienteACaso";
import { destinoClienteCobro } from "../lib/clienteCobro";
import { describirAdministrativos, describirClientes, estaVinculado } from "../lib/vincularJudicial";
import type { ExpedienteResponse, TipoExpediente, VincularExpedienteCasoResponse } from "../types/types";

const POR_PAGINA = 10;
const TIPOS: Record<TipoExpediente, string> = { Principal: "Principal", Incidente: "Incidente", Apelacion: "Apelación", Ejecucion: "Ejecución" };

function Selector({ casoId, tituloCaso, vinculadosIds, onCancelar, onVinculado }: {
  casoId: number;
  tituloCaso: string;
  vinculadosIds: readonly number[];
  onCancelar: () => void;
  onVinculado: (resultado: VincularExpedienteCasoResponse, expediente: ExpedienteResponse) => void;
}) {
  const id = useId();
  const [texto, setTexto] = useState("");
  const [page, setPage] = useState(1);
  const [elegido, setElegido] = useState<ExpedienteResponse | null>(null);
  const busqueda = useDebouncedValue(texto.trim(), 350);
  const consulta = useExpedientes({ page, pageSize: POR_PAGINA, busqueda: busqueda || undefined, soloActivos: true });
  const vincular = useVincularExpedienteACaso();
  const ocupado = vincular.isPending;
  const datos = consulta.data;
  const buscando = texto.trim() !== busqueda || (consulta.isFetching && consulta.isPlaceholderData);

  async function confirmar() {
    if (!elegido || ocupado) return;
    try {
      const resultado = await vincular.mutateAsync({ casoId, expedienteId: elegido.expedienteId });
      onVinculado(resultado, elegido);
    } catch {
      // El mensaje de la API se muestra abajo; la selección se conserva para reintentar.
    }
  }

  return (
    <>
      <DialogBody className="pb-4">
        <div className="space-y-2">
          <Label htmlFor={`${id}-buscar`}>Buscar expediente judicial</Label>
          <div className="relative">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id={`${id}-buscar`}
              type="search"
              autoComplete="off"
              className="pl-8"
              value={texto}
              disabled={ocupado}
              aria-describedby={`${id}-ayuda`}
              onChange={e => { setTexto(e.target.value); setPage(1); vincular.reset(); }}
            />
          </div>
          <p id={`${id}-ayuda`} className="text-xs text-muted-foreground">
            Por carátula, número, juzgado, cliente (nombre o DNI) o administrativo. Sólo se listan judiciales activos.
          </p>
        </div>

        <div role="status" aria-live="polite" className="sr-only">
          {consulta.isPending || buscando ? "Buscando…" : datos ? `${datos.totalItems} resultados` : ""}
        </div>

        {consulta.isPending ? (
          <div className="space-y-2" aria-label="Buscando expedientes judiciales">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
          </div>
        ) : consulta.isError ? (
          <div role="alert" className="space-y-2 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm">
            <p>{consulta.error instanceof Error ? consulta.error.message : "No pudimos buscar expedientes judiciales."}</p>
            <Button type="button" variant="outline" size="sm" onClick={() => void consulta.refetch()}>Reintentar</Button>
          </div>
        ) : datos && datos.items.length === 0 ? (
          <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
            {busqueda ? `No hay judiciales activos que coincidan con «${busqueda}».` : "No hay judiciales activos."}
          </p>
        ) : datos ? (
          <fieldset disabled={ocupado} aria-busy={consulta.isFetching} className={cn("min-w-0 space-y-2", buscando && "opacity-60")}>
            <legend className="sr-only">Resultados</legend>
            {datos.items.map(expediente => {
              const vinculado = estaVinculado(expediente, casoId, vinculadosIds);
              const clientes = describirClientes(expediente.clientes ? destinoClienteCobro({ clientes: expediente.clientes, clientePrincipalId: expediente.clientePrincipalId ?? null }) : null);
              const administrativos = describirAdministrativos(expediente);
              const inputId = `${id}-exp-${expediente.expedienteId}`;
              return (
                <label
                  key={expediente.expedienteId}
                  htmlFor={inputId}
                  data-expediente-id={expediente.expedienteId}
                  className={cn(
                    "flex min-w-0 gap-3 rounded-md border p-3 text-sm",
                    vinculado ? "cursor-not-allowed bg-muted/40 text-muted-foreground" : "cursor-pointer hover:bg-muted/30 has-checked:border-primary has-checked:bg-primary/5",
                  )}
                >
                  <input
                    id={inputId}
                    type="radio"
                    name={`${id}-expediente`}
                    className="mt-1 size-4 shrink-0 accent-primary pointer-coarse:size-5"
                    disabled={vinculado}
                    checked={elegido?.expedienteId === expediente.expedienteId}
                    onChange={() => { setElegido(expediente); vincular.reset(); }}
                  />
                  <span className="min-w-0 flex-1 space-y-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="break-words font-medium text-foreground">{expediente.caratula}</span>
                      <Badge variant="outline">{TIPOS[expediente.tipoExpediente]}</Badge>
                      {vinculado ? <Badge variant="secondary">Ya vinculado</Badge> : null}
                    </span>
                    <span className="block break-words text-xs">
                      <span className="text-muted-foreground">Número: </span>{expediente.numeroExpediente ?? "Sin número"}
                      {expediente.juzgadoNombre ? <><span className="text-muted-foreground"> · Juzgado: </span>{expediente.juzgadoNombre}</> : null}
                    </span>
                    {clientes ? (
                      <span className="block break-words text-xs" data-cliente>
                        <span className="text-muted-foreground">{clientes.etiqueta}: </span>{clientes.valor}
                      </span>
                    ) : null}
                    <span className="block break-words text-xs text-muted-foreground">
                      {administrativos.etiqueta}: {administrativos.valor}
                    </span>
                  </span>
                </label>
              );
            })}
          </fieldset>
        ) : null}

        {datos && datos.totalPages > 1 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="text-muted-foreground">Página {datos.page} de {datos.totalPages} · {datos.totalItems} judiciales</span>
            <div className="flex gap-2">
              <Button type="button" variant="outline" size="sm" disabled={page <= 1 || consulta.isFetching || ocupado} onClick={() => setPage(p => p - 1)}>Anterior</Button>
              <Button type="button" variant="outline" size="sm" disabled={!datos.hasNextPage || consulta.isFetching || ocupado} onClick={() => setPage(p => p + 1)}>Siguiente</Button>
            </div>
          </div>
        ) : null}

        {elegido ? (
          <p className="rounded-md border bg-muted/30 p-3 text-sm">
            Se va a vincular <strong className="break-words">{elegido.caratula}</strong> con <strong className="break-words">{tituloCaso}</strong>. Sus otros vínculos se conservan.
          </p>
        ) : null}

        {vincular.isError ? (
          <div role="alert" className="flex gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm">
            <AlertCircle aria-hidden className="mt-0.5 size-4 shrink-0 text-destructive" />
            <p>{vincular.error instanceof Error ? vincular.error.message : "No pudimos vincular el expediente judicial."}</p>
          </div>
        ) : null}
      </DialogBody>

      <div className={DIALOG_PIE}>
        <Button type="button" variant="outline" disabled={ocupado} onClick={onCancelar}>Cancelar</Button>
        <Button type="button" disabled={!elegido || ocupado} onClick={() => void confirmar()}>
          {ocupado ? <Loader2 className="animate-spin" /> : <Link2 />}
          {ocupado ? "Vinculando…" : "Vincular judicial"}
        </Button>
      </div>
    </>
  );
}

export default function VincularJudicialDialog({ open, onOpenChange, casoId, tituloCaso, vinculadosIds, onVinculado }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  casoId: number;
  tituloCaso: string;
  vinculadosIds: readonly number[];
  onVinculado: (resultado: VincularExpedienteCasoResponse, expediente: ExpedienteResponse) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={cn(DIALOG_PANEL, TACTIL, "sm:max-w-2xl")}>
        <DialogHeader className={DIALOG_PANEL_ENCABEZADO}>
          <DialogTitle>Vincular judicial existente</DialogTitle>
          <DialogDescription>Elegí un expediente judicial ya cargado para relacionarlo con este administrativo.</DialogDescription>
        </DialogHeader>
        {open ? (
          <Selector
            casoId={casoId}
            tituloCaso={tituloCaso}
            vinculadosIds={vinculadosIds}
            onCancelar={() => onOpenChange(false)}
            onVinculado={onVinculado}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
