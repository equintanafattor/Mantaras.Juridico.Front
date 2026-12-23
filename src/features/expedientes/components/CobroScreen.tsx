"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  BriefcaseBusiness,
  ChevronLeft,
  ChevronRight,
  HandCoins,
  RotateCcw,
  Scale,
  Search,
  Send,
  UserRound,
  UsersRound,
  UserX,
} from "lucide-react";

import { ExportarExcel } from "@/components/ExportarExcel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { ApiError } from "@/lib/api/apiClient";
import { TACTIL } from "@/lib/tactil";
import { cn } from "@/lib/utils";

import { filtrosCobro } from "../api/cobroApi";
import { useCobro } from "../hooks/useCobro";
import {
  destinoClienteCobro,
  documentoCliente,
  rutaCaso,
  rutaCliente,
  rutaExpediente,
  type DestinoClienteCobro,
} from "../lib/clienteCobro";
import { faltaVencimientoSeguimiento, formatearFechaCobro, resumenAlertaCobro } from "../lib/cobro";
import { resumenFilaCobro } from "../lib/cobroAdministrativo";
import { ordenarEnvios } from "../lib/plazoCobro";
import type {
  AdministrativoCobroResponse,
  ClienteExpedienteCobroResponse,
  EnvioCobroResponse,
  JudicialCobroResponse,
} from "../types/types";

import AlertaSeguimientoCobroDialog from "./AlertaSeguimientoCobroDialog";
import AnularEnvioCobroDialog from "./AnularEnvioCobroDialog";
import EnvioCobroItem from "./EnvioCobroItem";
import RegistrarEnvioCobroDialog from "./RegistrarEnvioCobroDialog";

const PAGE_SIZE = 20;

type FiltroSeguimiento = "todos" | "pendientes" | "vencidos";

const FILTROS_SEGUIMIENTO: Record<FiltroSeguimiento, boolean | undefined> = {
  todos: undefined,
  pendientes: false,
  vencidos: true,
};

const ENLACE =
  "rounded-sm hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

const BADGE_APAGADO = "rounded-sm bg-muted text-muted-foreground";

function mensajeError(error: unknown) {
  if (error instanceof ApiError && error.status === 404) {
    return "El listado de cobro por administrativo todavía no está disponible en el servidor.";
  }
  return error instanceof Error ? error.message : "Ocurrió un error al consultar la información.";
}

function EnlaceCliente({ cliente, className }: { cliente: ClienteExpedienteCobroResponse; className?: string }) {
  return (
    <Link href={rutaCliente(cliente.clienteId)} className={cn(ENLACE, className)}>
      {cliente.nombreCompleto}
    </Link>
  );
}

function ClienteCobro({ destino }: { destino: DestinoClienteCobro }) {
  if (destino.tipo === "sin-cliente") {
    return (
      <div className="flex items-start gap-2">
        <UserX className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-500" />
        <p className="font-medium text-amber-800 dark:text-amber-400">Sin cliente asociado</p>
      </div>
    );
  }

  if (destino.tipo === "varios") {
    return (
      <div className="flex items-start gap-2">
        <UsersRound className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted-foreground">
            {destino.clientes.length} clientes, sin principal único:
          </p>
          <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
            {destino.clientes.map((cliente) => (
              <li key={cliente.clienteId}>
                <EnlaceCliente cliente={cliente} className="font-medium pointer-coarse:inline-flex pointer-coarse:min-h-10 pointer-coarse:items-center" />
                {!cliente.activo && <Badge variant="outline" className={cn(BADGE_APAGADO, "ml-1")}>Inactivo</Badge>}
              </li>
            ))}
          </ul>
        </div>
      </div>
    );
  }

  const { cliente, otros } = destino;
  const documento = documentoCliente(cliente);

  return (
    <div className="flex items-start gap-2">
      <UserRound className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0">
        <EnlaceCliente cliente={cliente} className="font-medium leading-5 pointer-coarse:inline-flex pointer-coarse:min-h-10 pointer-coarse:items-center" />
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          {documento && <span>{documento}</span>}
          {otros.length > 0 && (
            <span title={otros.map((otro) => otro.nombreCompleto).join(" · ")}>
              {otros.length === 1 ? "y 1 cliente más" : `y ${otros.length} clientes más`}
            </span>
          )}
          {!cliente.activo && <Badge variant="outline" className={BADGE_APAGADO}>Cliente inactivo</Badge>}
        </div>
      </div>
    </div>
  );
}

function JudicialEncabezado({ judicial }: { judicial: JudicialCobroResponse }) {
  return (
    <div className="min-w-0 text-sm">
      <Link
        href={rutaExpediente(judicial.expedienteId)}
        className={cn(ENLACE, "inline-flex items-start gap-1.5 pointer-coarse:min-h-10")}
        aria-label={`Abrir expediente judicial ${judicial.caratula}`}
      >
        <Scale className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
        <span className="line-clamp-2">{judicial.caratula}</span>
      </Link>
      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 pl-5 text-xs text-muted-foreground">
        <span>{judicial.numeroExpediente || "Sin número"}</span>
        {judicial.juzgadoNombre && <span>{judicial.juzgadoNombre}</span>}
        {!judicial.activo && <Badge variant="outline" className={BADGE_APAGADO}>Inactivo</Badge>}
        {!judicial.vinculado && <Badge variant="outline" className={BADGE_APAGADO}>Ya no vinculado</Badge>}
      </div>
      {judicial.otrosCasos.length > 0 && (
        <p className="mt-1 pl-5 text-xs text-muted-foreground">
          También en:{" "}
          {judicial.otrosCasos.map((caso, i) => (
            <span key={caso.casoId}>
              {i > 0 && " · "}
              <Link href={rutaCaso(caso.casoId)} className={ENLACE}>{caso.titulo}</Link>
            </span>
          ))}
        </p>
      )}
    </div>
  );
}

function ProximoVencimiento({ fila }: { fila: AdministrativoCobroResponse }) {
  if (fila.tieneVencidos) {
    return (
      <Badge variant="destructive" className="rounded-sm">
        <AlertTriangle aria-hidden="true" />
        Con plazo vencido
      </Badge>
    );
  }
  if (fila.proximoVencimiento) {
    return (
      <span className="text-sm">
        Próximo vencimiento: <span className="font-medium">{formatearFechaCobro(fila.proximoVencimiento)}</span>
      </span>
    );
  }
  return null;
}

function FilaCobro({
  fila,
  onRegistrar,
  onVerSeguimiento,
  onAnular,
}: {
  fila: AdministrativoCobroResponse;
  onRegistrar: (fila: AdministrativoCobroResponse) => void;
  onVerSeguimiento: (envio: EnvioCobroResponse, judicial: JudicialCobroResponse) => void;
  onAnular: (envio: EnvioCobroResponse) => void;
}) {
  const destino = destinoClienteCobro(fila);
  const judicialesParaEnvio = fila.judiciales.filter((judicial) => judicial.activo && judicial.vinculado);
  const puedeRegistrar = fila.esSentenciaJudicial && fila.activo && judicialesParaEnvio.length > 0;

  return (
    <article data-caso-id={fila.casoId} className="@container rounded-lg border bg-card">
      <header className="flex flex-col gap-3 border-b p-4 @2xl:flex-row @2xl:items-start @2xl:justify-between">
        <div className="grid min-w-0 flex-1 gap-3 @xl:grid-cols-2">
          <ClienteCobro destino={destino} />
          <div className="min-w-0">
            <Link href={rutaCaso(fila.casoId)} className={cn(ENLACE, "inline-flex items-start gap-1.5 text-sm font-medium pointer-coarse:min-h-10")}>
              <BriefcaseBusiness className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
              <span className="line-clamp-2">{fila.titulo}</span>
            </Link>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 pl-5 text-xs text-muted-foreground">
              {fila.numeroExpedienteAnses && <span>ANSES {fila.numeroExpedienteAnses}</span>}
              {!fila.esSentenciaJudicial && (
                <Badge variant="outline" className={BADGE_APAGADO}>
                  {fila.tipoExpedienteAdministrativoNombre ?? "Sin tipo"} · solo historial
                </Badge>
              )}
              {!fila.activo && <Badge variant="outline" className={BADGE_APAGADO}>Inactivo</Badge>}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 @2xl:flex-col @2xl:items-end">
          <ProximoVencimiento fila={fila} />
          <span className="text-xs text-muted-foreground">{resumenFilaCobro(fila)}</span>
          {puedeRegistrar && (
            <Button type="button" size="sm" onClick={() => onRegistrar(fila)}>
              <Send />
              Registrar envío
            </Button>
          )}
        </div>
      </header>

      {fila.judiciales.length === 0 ? (
        <p className="p-4 text-sm text-muted-foreground">
          Sin expediente judicial vinculado. Vinculalo desde el administrativo para registrar envíos.
        </p>
      ) : (
        <ul className="divide-y">
          {fila.judiciales.map((judicial) => (
            <li key={judicial.expedienteId} className="space-y-2 p-4">
              <JudicialEncabezado judicial={judicial} />
              {judicial.envios.length === 0 ? (
                <p className="pl-5 text-xs text-muted-foreground">Sin envíos registrados.</p>
              ) : (
                <div className="space-y-2 @lg:pl-5">
                  {ordenarEnvios(judicial.envios).map((envio) => (
                    <EnvioCobroItem
                      key={envio.envioCobroExpedienteId}
                      envio={envio}
                      compacto
                      onVerSeguimiento={() => onVerSeguimiento(envio, judicial)}
                      onAnular={() => onAnular(envio)}
                    />
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}

function CobroSkeleton() {
  return (
    <div className="space-y-3">
      {Array.from({ length: 3 }).map((_, index) => (
        <div key={index} className="space-y-3 rounded-lg border bg-card p-4">
          <Skeleton className="h-4 w-64" />
          <Skeleton className="h-3 w-40" />
          <Skeleton className="h-16 w-full" />
        </div>
      ))}
    </div>
  );
}

export default function CobroScreen() {
  const [busqueda, setBusqueda] = useState("");
  const [filtroSeguimiento, setFiltroSeguimiento] = useState<FiltroSeguimiento>("todos");
  const [soloActivos, setSoloActivos] = useState(true);
  const [incluirHistoricos, setIncluirHistoricos] = useState(false);
  const [page, setPage] = useState(1);
  const [alerta, setAlerta] = useState<{ envio: EnvioCobroResponse; judicial: JudicialCobroResponse; fila: AdministrativoCobroResponse } | null>(null);
  const [anular, setAnular] = useState<EnvioCobroResponse | null>(null);
  const [registrar, setRegistrar] = useState<AdministrativoCobroResponse | null>(null);

  const busquedaDebounced = useDebouncedValue(busqueda.trim(), 400);

  const parametros = {
    page,
    pageSize: PAGE_SIZE,
    busqueda: busquedaDebounced || undefined,
    soloActivos,
    incluirHistoricos,
    seguimientoVencido: FILTROS_SEGUIMIENTO[filtroSeguimiento],
  };
  const { data, isLoading, isFetching, isPlaceholderData, isError, error, refetch } = useCobro(parametros);

  // Si una anulación vació la última página, volver a la anterior.
  if (data && !isPlaceholderData && page > Math.max(1, data.totalPages)) {
    setPage(Math.max(1, data.totalPages));
  }

  const hayFiltros =
    busqueda.trim().length > 0 || filtroSeguimiento !== "todos" || !soloActivos || incluirHistoricos;

  const limpiarFiltros = () => {
    setBusqueda("");
    setFiltroSeguimiento("todos");
    setSoloActivos(true);
    setIncluirHistoricos(false);
    setPage(1);
  };

  const faltaVencimiento = data?.items.some((fila) =>
    fila.judiciales.some((judicial) =>
      judicial.envios.some((envio) => envio.estado === "Vigente" && faltaVencimientoSeguimiento(envio)),
    ),
  );

  return (
    <div className={cn("mx-auto flex w-full max-w-6xl flex-col gap-6", TACTIL)}>
      <section className="rounded-lg border border-primary/20 border-l-4 border-l-primary bg-secondary/45 p-5">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Expedientes de cobro</h1>
      </section>

      <section aria-label="Filtros de expedientes de cobro" className="rounded-lg border bg-card p-4">
        <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center">
          <div className="relative min-w-0 flex-1 md:basis-full lg:basis-56">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={busqueda}
              onChange={(event) => {
                setBusqueda(event.target.value);
                setPage(1);
              }}
              placeholder="Buscar por cliente, DNI, CUIL, administrativo, carátula o número…"
              className="h-10 bg-background pl-9"
              aria-label="Buscar expedientes de cobro"
              aria-describedby="ayuda-busqueda-cobro"
            />
          </div>

          <select
            value={filtroSeguimiento}
            onChange={(event) => {
              setFiltroSeguimiento(event.target.value as FiltroSeguimiento);
              setPage(1);
            }}
            className="h-10 rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring md:flex-1 lg:max-w-56 lg:flex-none"
            aria-label="Filtrar por estado del seguimiento"
          >
            <option value="todos">Todos los seguimientos</option>
            <option value="pendientes">Sin plazos vencidos</option>
            <option value="vencidos">Con plazo vencido</option>
          </select>

          <label className="flex h-10 cursor-pointer items-center gap-2 whitespace-nowrap rounded-md border border-input bg-background px-3 text-sm">
            <input
              type="checkbox"
              checked={!soloActivos}
              onChange={(event) => {
                setSoloActivos(!event.target.checked);
                setPage(1);
              }}
              className="size-4 rounded border-input accent-primary"
            />
            Incluir inactivos
          </label>

          <label className="flex h-10 cursor-pointer items-center gap-2 whitespace-nowrap rounded-md border border-input bg-background px-3 text-sm">
            <input
              type="checkbox"
              checked={incluirHistoricos}
              onChange={(event) => {
                setIncluirHistoricos(event.target.checked);
                setPage(1);
              }}
              className="size-4 rounded border-input accent-primary"
            />
            Incluir anulados y retirados
          </label>

          {hayFiltros && (
            <Button type="button" variant="ghost" size="sm" className="h-10 text-muted-foreground" onClick={limpiarFiltros}>
              <RotateCcw />
              Limpiar
            </Button>
          )}
          <ExportarExcel
            listado="cobro"
            filtros={filtrosCobro(parametros)}
            disabled={!data || isPlaceholderData || isError}
          />
        </div>

        <p id="ayuda-busqueda-cobro" className="mt-2 text-xs text-muted-foreground">
          Busca por nombre, DNI o CUIL del cliente; título, ANSES y beneficio del administrativo, y carátula,
          número y juzgado de sus judiciales.
        </p>
      </section>

      {isError ? (
        <section className="flex flex-col items-center rounded-lg border border-destructive/30 bg-card px-6 py-12 text-center">
          <span className="flex size-10 items-center justify-center rounded-full bg-destructive/10 text-destructive">
            <AlertCircle className="size-5" />
          </span>
          <h2 className="mt-4 font-semibold">No pudimos cargar los expedientes de cobro</h2>
          <p className="mt-2 max-w-md text-sm text-muted-foreground">{mensajeError(error)}</p>
          <Button variant="outline" className="mt-5" onClick={() => refetch()}>Reintentar</Button>
        </section>
      ) : isLoading ? (
        <CobroSkeleton />
      ) : data && data.items.length === 0 ? (
        <section className="flex flex-col items-center rounded-lg border bg-card px-6 py-14 text-center">
          <span className="flex size-11 items-center justify-center rounded-full bg-secondary text-secondary-foreground">
            <HandCoins className="size-5" />
          </span>
          <h2 className="mt-4 font-semibold">No hay expedientes de cobro</h2>
          <p className="mt-2 max-w-md text-sm text-muted-foreground">
            {hayFiltros
              ? "Probá modificando o limpiando los filtros aplicados."
              : "Un administrativo aparece acá cuando es de tipo SENTENCIA JUDICIAL. Se crea desde el detalle de su expediente judicial."}
          </p>
          {hayFiltros && (
            <Button type="button" variant="outline" size="sm" className="mt-5" onClick={limpiarFiltros}>
              <RotateCcw />
              Limpiar filtros
            </Button>
          )}
        </section>
      ) : data ? (
        <>
          <section
            aria-label="Resultados de expedientes de cobro"
            className={isFetching ? "space-y-3 opacity-60 transition-opacity" : "space-y-3 transition-opacity"}
          >
            {faltaVencimiento && (
              <p role="note" className="rounded-md border border-amber-600/40 bg-amber-50/50 px-3 py-2 text-sm dark:bg-amber-950/10">
                Hay seguimientos con el vencimiento sin definir. Para no ocultarlos, se ordenan y filtran según
                su fecha en Agenda, que no confirma cuándo vencen.
              </p>
            )}

            {data.items.map((fila) => (
              <FilaCobro
                key={fila.casoId}
                fila={fila}
                onRegistrar={setRegistrar}
                onVerSeguimiento={(envio, judicial) => setAlerta({ envio, judicial, fila })}
                onAnular={setAnular}
              />
            ))}
          </section>

          <footer className="flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted-foreground">
              {data.totalItems === 1 ? "1 administrativo de cobro" : `${data.totalItems} administrativos de cobro`}
              {data.totalPages > 0 && ` · Página ${data.page} de ${data.totalPages}`}
            </p>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={!data.hasPreviousPage || isFetching}
                onClick={() => setPage((actual) => Math.max(1, actual - 1))}>
                <ChevronLeft />
                Anterior
              </Button>
              <Button variant="outline" size="sm" disabled={!data.hasNextPage || isFetching}
                onClick={() => setPage((actual) => actual + 1)}>
                Siguiente
                <ChevronRight />
              </Button>
            </div>
          </footer>
        </>
      ) : null}

      {alerta && (
        <AlertaSeguimientoCobroDialog
          entrada={resumenAlertaCobro(alerta.envio, {
            expedienteId: alerta.judicial.expedienteId,
            caratula: alerta.judicial.caratula,
            numeroExpediente: alerta.judicial.numeroExpediente,
            casos: [{ casoId: alerta.fila.casoId, titulo: alerta.fila.titulo, numeroExpedienteAnses: alerta.fila.numeroExpedienteAnses }],
          })}
          onClose={() => setAlerta(null)}
        />
      )}
      {anular && <AnularEnvioCobroDialog envio={anular} onClose={() => setAnular(null)} />}
      {registrar && (
        <RegistrarEnvioCobroDialog
          casoId={registrar.casoId}
          administrativoTitulo={registrar.titulo}
          judiciales={registrar.judiciales.filter((judicial) => judicial.activo && judicial.vinculado)}
          onClose={() => setRegistrar(null)}
        />
      )}
    </div>
  );
}
