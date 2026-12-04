"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertCircle, CalendarCheck, CalendarDays, ChevronLeft, ChevronRight, ListChecks, List, Plus, Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { TACTIL } from "@/lib/tactil";
import { useAgenda } from "../hooks/useAgenda";
import { fechaHoyAgenda } from "../lib/agendaForm";
import { mensajeAplicacionAgenda } from "../lib/aplicarReglaAgenda";
import { desplazarMes, mesActualArgentina, mostrarFechaAgenda, nombreMes } from "../lib/periodoAgenda";
import { FILTROS_AGENDA_INICIALES, parametrosFiltrosAgenda, type FiltrosAgenda } from "../lib/filtrosAgenda";
import { rangoListadoTodas } from "../lib/listadoAgenda";
import type { ResumenEntradaAgenda } from "../types/types";
import AgendaCalendario from "./AgendaCalendario";
import AgendaFiltros from "./AgendaFiltros";
import AgendaDetalleDialog from "./AgendaDetalleDialog";
import AgendaEntradaItem, { useCompletarAgenda } from "./AgendaEntradaItem";
import AgendaFormDialog, { type EditorAgenda } from "./AgendaFormDialog";
import AgendaPendientes from "./AgendaPendientes";
import MensajeGuardado from "./MensajeGuardado";

// «Próximas» (antes «Pendientes»): todo lo abierto, también con fecha pasada o sin fecha.
type VistaAgenda = "proximas" | "calendario" | "todas";
const PAGE_SIZE = 20;
const VISTAS: { id: VistaAgenda; label: string; icono: typeof List }[] = [
  { id: "proximas", label: "Próximas", icono: ListChecks },
  { id: "calendario", label: "Calendario", icono: CalendarDays },
  { id: "todas", label: "Todas", icono: List },
];

type Mensaje = { texto: string; entrada?: ResumenEntradaAgenda };

function describirRango({ desde, hasta }: FiltrosAgenda) {
  if (desde && hasta) return `Del ${mostrarFechaAgenda(desde)} al ${mostrarFechaAgenda(hasta)}`;
  if (desde) return `Desde el ${mostrarFechaAgenda(desde)}`;
  return hasta ? `Hasta el ${mostrarFechaAgenda(hasta)}` : null;
}

// Controles del mes: anchos fijos para que flechas y selector no se muevan al cambiar de mes,
// de año o mientras carga. «Hoy» va aparte, en el otro extremo, y siempre está (deshabilitado
// en el mes actual), así no aparece debajo del dedo de quien viene avanzando meses.
function NavegacionMes({ mes, onCambiar }: { mes: string; onCambiar: (mes: string) => void }) {
  const actual = mesActualArgentina();
  return <div className="flex items-center justify-between gap-2" role="group" aria-label="Elegir mes">
    <div className="flex shrink-0 items-center gap-1">
      <Button variant="outline" size="icon" aria-label="Mes anterior" disabled={mes === "0001-01"} onClick={() => onCambiar(desplazarMes(mes, -1))}><ChevronLeft /></Button>
      <label className="sr-only" htmlFor="agenda-periodo">Mes</label>
      <input id="agenda-periodo" type="month" min="0001-01" max="9999-12" value={mes} onChange={(event) => onCambiar(event.target.value)} className="h-8 w-44 shrink-0 rounded-md border bg-background px-2 text-sm tabular-nums focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:h-10 max-sm:w-40 max-[359px]:w-32" />
      <Button variant="outline" size="icon" aria-label="Mes siguiente" disabled={mes === "9999-12"} onClick={() => onCambiar(desplazarMes(mes, 1))}><ChevronRight /></Button>
    </div>
    <Button variant="outline" className="w-16 shrink-0 sm:w-20" disabled={mes === actual} title={mes === actual ? "Ya estás en el mes actual" : `Volver a ${nombreMes(actual)}`} onClick={() => onCambiar(actual)}><CalendarCheck className="max-sm:hidden" />Hoy</Button>
  </div>;
}

function ListadoTodas({ filtros, page, setPage, onDetail }: { filtros: FiltrosAgenda; page: number; setPage: (page: number) => void; onDetail: (entrada: ResumenEntradaAgenda) => void }) {
  const agenda = useAgenda({ ...parametrosFiltrosAgenda(filtros), ...rangoListadoTodas(filtros), page, pageSize: PAGE_SIZE, soloActivos: true, incluirVencimientos: true });
  const { completar, pendienteId, aviso } = useCompletarAgenda();
  const hoy = fechaHoyAgenda();
  if (agenda.isPending) return <div className="space-y-3" aria-label="Cargando Agenda" aria-busy="true">{[0, 1, 2].map((id) => <Skeleton key={id} className="h-24 w-full rounded-lg" />)}</div>;
  if (agenda.isError) return <div role="alert" className="rounded-lg border border-destructive/25 bg-card p-6">
    <div className="flex items-center gap-2 font-medium"><AlertCircle className="size-5 text-destructive" />No pudimos cargar la agenda</div>
    <p className="mt-2 break-words text-sm text-muted-foreground">{agenda.error.message}</p>
    <Button className="mt-4" variant="outline" disabled={agenda.isFetching} onClick={() => void agenda.refetch()}>Reintentar</Button>
  </div>;
  return <div className="space-y-3">
    {aviso}
    <p className="text-sm text-muted-foreground" role="status">{agenda.data.totalItems === 1 ? "1 resultado" : `${agenda.data.totalItems} resultados`}</p>
    {agenda.data.items.length === 0 ? <div className="rounded-lg border border-dashed bg-card px-6 py-12 text-center">
      <CalendarDays className="mx-auto size-8 text-muted-foreground" aria-hidden="true" />
      <h2 className="mt-4 font-semibold">No hay entradas</h2>
      <p className="mt-2 text-sm text-muted-foreground">Si aplicaste filtros, probá limpiarlos.</p>
    </div> : <div aria-busy={agenda.isFetching} className="divide-y overflow-hidden rounded-lg border">
      {agenda.data.items.map((entrada) => <AgendaEntradaItem key={entrada.entradaAgendaId} entrada={entrada} hoy={hoy} onDetail={() => onDetail(entrada)} onCompletar={() => void completar(entrada)} completando={pendienteId === entrada.entradaAgendaId} />)}
    </div>}
    {agenda.data.totalPages > 1 ? <nav aria-label="Paginación de Agenda" className="flex flex-wrap items-center justify-between gap-3">
      <span className="text-sm text-muted-foreground">Página {agenda.data.page} de {agenda.data.totalPages}</span>
      <div className="flex gap-2">
        <Button variant="outline" disabled={!agenda.data.hasPreviousPage || agenda.isFetching} onClick={() => setPage(page - 1)}><ChevronLeft />Anterior</Button>
        <Button variant="outline" disabled={!agenda.data.hasNextPage || agenda.isFetching} onClick={() => setPage(page + 1)}>Siguiente<ChevronRight /></Button>
      </div>
    </nav> : null}
  </div>;
}

export default function AgendaScreen() {
  const [mes, setMes] = useState(mesActualArgentina);
  const [vista, setVista] = useState<VistaAgenda>("proximas");
  const [page, setPage] = useState(1);
  const [editor, setEditor] = useState<EditorAgenda>();
  const [detalle, setDetalle] = useState<ResumenEntradaAgenda>();
  const [mensaje, setMensaje] = useState<Mensaje>();
  const [filtros, setFiltros] = useState<FiltrosAgenda>(FILTROS_AGENDA_INICIALES);

  function cambiarMes(nuevoMes: string) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(nuevoMes) || nuevoMes < "0001-01" || nuevoMes > "9999-12") return;
    setMes(nuevoMes);
    setPage(1);
  }
  function agregar() { setMensaje(undefined); setEditor({ modo: "entrada" }); }
  // Desde el calendario se respetan el día elegido y el cliente o expediente por el que se está filtrando.
  function agregarDesdeCalendario(fecha?: string) {
    const lista = (item: FiltrosAgenda["cliente"]) => item ? [item] : [];
    setMensaje(undefined);
    setEditor({ modo: "entrada", fecha, relaciones: { clientes: lista(filtros.cliente), casos: lista(filtros.caso), expedientes: lista(filtros.expediente) } });
  }

  return (
    <div className={cn("mx-auto max-w-5xl space-y-5", TACTIL)}>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Agenda</h1>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/agenda/configuracion" className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:h-10"><Settings className="size-4" aria-hidden="true" />Configuración</Link>
          <Button size="lg" onClick={() => vista === "calendario" ? agregarDesdeCalendario() : agregar()}><Plus />Agregar</Button>
        </div>
      </header>

      {mensaje ? <MensajeGuardado mensaje={mensaje} onVer={(entrada) => { setMensaje(undefined); setDetalle(entrada); }} onClose={() => setMensaje(undefined)} /> : null}
      {editor ? <AgendaFormDialog editor={editor} onClose={() => setEditor(undefined)}
        onReglaAplicada={({ aplicacion, resumen }) => { setEditor(undefined); setPage(1); setMensaje({ texto: mensajeAplicacionAgenda(aplicacion), entrada: resumen }); }}
        onSaved={(resultado) => { setEditor(undefined); setPage(1); setMensaje(resultado ? { texto: resultado.texto, entrada: resultado.entrada } : { texto: "Cambios guardados." }); }} /> : null}
      {detalle ? <AgendaDetalleDialog key={detalle.entradaAgendaId} entrada={detalle} onClose={() => setDetalle(undefined)} onEdit={(entrada) => { setDetalle(undefined); setEditor({ modo: "editar", entrada }); }} /> : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex w-full rounded-lg border bg-muted/40 p-0.5 sm:inline-flex sm:w-auto" role="group" aria-label="Vista de Agenda">
          {VISTAS.map(({ id, label, icono: Icono }) => <Button key={id} variant={vista === id ? "secondary" : "ghost"} className={cn("h-8 flex-1 sm:flex-none", vista === id && "bg-background shadow-sm")} aria-pressed={vista === id} onClick={() => { setVista(id); setPage(1); }}><Icono />{label}</Button>)}
        </div>
        </div>

      <AgendaFiltros key={vista} value={filtros} campos={{ estado: vista !== "proximas", fechas: vista === "todas" }} onApply={(next) => { setFiltros(next); setPage(1); }} />

      {vista === "proximas" ? <AgendaPendientes filtros={{ ...filtros, estado: "", desde: "", hasta: "" }} onDetail={setDetalle} onAgregar={agregar} />
        : vista === "calendario" ? <section aria-labelledby="agenda-mes-titulo" className="space-y-3">
          <h2 id="agenda-mes-titulo" className="text-lg font-semibold first-letter:uppercase">{nombreMes(mes)}</h2>
          <NavegacionMes mes={mes} onCambiar={cambiarMes} />
          <AgendaCalendario key={`${mes}-${JSON.stringify(filtros)}`} mes={mes} filtros={{ ...filtros, desde: "", hasta: "" }} onDetail={setDetalle} onAgregar={agregarDesdeCalendario} />
        </section>
          : <section aria-labelledby="agenda-todas-titulo" className="space-y-3">
            <div>
              <h2 id="agenda-todas-titulo" className="text-lg font-semibold">{describirRango(filtros) ?? "Todas las entradas"}</h2>
              <p className="text-sm text-muted-foreground">De cualquier fecha y estado, de la más antigua a la más reciente{describirRango(filtros) ? "" : ". Las que no tienen fecha van al final"}.</p>
            </div>
            <ListadoTodas filtros={filtros} page={page} setPage={setPage} onDetail={setDetalle} />
          </section>}
    </div>
  );
}
