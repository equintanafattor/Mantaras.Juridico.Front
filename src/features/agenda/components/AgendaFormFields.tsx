"use client";
import { useState, type ReactNode, type Ref } from "react";
import { CalendarClock, CalendarDays, ChevronDown, ListTodo, Calculator, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useOpcionesAgenda } from "../hooks/useOpcionesAgenda";
import {
  cambiarClaseAgenda, cambiarFechaAgenda, cambiarHoraAgenda, categoriaCorresponde, categoriaSugerida, elegirSinFecha, estaSinFecha,
  type AgendaForm, type CampoAgenda, type ClaseAgenda, type ErroresAgenda,
} from "../lib/agendaForm";
import { mostrarFechaAgenda } from "../lib/periodoAgenda";
import type { PrioridadAgenda } from "../types/types";
import AgendaRelacionFiltro from "./AgendaRelacionFiltro";
import FechaRapidaAgenda from "./FechaRapidaAgenda";

const SELECT_CLASS = "h-9 w-full rounded-md border bg-background px-2 text-sm focus-visible:outline-2 focus-visible:outline-ring aria-invalid:border-destructive";
const RELACIONES = [{ campo: "clientes", tipo: "cliente", label: "Cliente" }, { campo: "casos", tipo: "caso", label: "Expediente administrativo" }, { campo: "expedientes", tipo: "expediente", label: "Expediente judicial" }] as const;
const CLASES: { id: ClaseAgenda; label: string; ejemplo: string; icono: typeof CalendarDays }[] = [
  { id: "tarea", label: "Tarea", ejemplo: "Ej.: Pedir documentación al cliente", icono: ListTodo },
  { id: "evento", label: "Cita o audiencia", ejemplo: "Ej.: Ir a la audiencia de conciliación", icono: CalendarDays },
  { id: "vencimiento", label: "Vencimiento", ejemplo: "Ej.: Contestar el traslado", icono: CalendarClock },
];

/** Campos que se ven sin abrir «Más opciones», según el tipo. */
export function esCampoPrincipal(campo: CampoAgenda, clase: ClaseAgenda) {
  if (["titulo", "clientes", "casos", "expedientes", "confirmacionAvisos"].includes(campo)) return true;
  if (clase === "vencimiento") return campo === "fechaVencimiento" || campo === "horaVencimiento";
  return campo === "fechaInicio" || campo === "horaInicio" || (clase === "evento" && campo === "horaFin");
}

/** Fechas u horas cargadas que, con este tipo, se ven en «Más opciones». */
function tieneOtrasFechas(form: AgendaForm) {
  if (form.clase === "vencimiento") return Boolean(form.horaInicio || form.fechaFin || form.horaFin || !form.inicioAutomatico);
  return Boolean(form.fechaFin || form.fechaVencimiento || form.horaVencimiento || (form.clase === "tarea" && form.horaFin));
}

function datosEnMasOpciones(form: AgendaForm, avisosAgregados: number) {
  const responsables = form.responsableIds.length;
  return [
    form.descripcion && "notas",
    responsables > 0 && (responsables === 1 ? "1 responsable" : `${responsables} responsables`),
    form.prioridad !== "Normal" && `prioridad ${form.prioridad.toLowerCase()}`,
    form.recurrenciaFrecuencia && "repetición",
    tieneOtrasFechas(form) && "otras fechas",
    avisosAgregados > 0 && (avisosAgregados === 1 ? "1 aviso agregado" : `${avisosAgregados} avisos agregados`),
  ].filter(Boolean).join(", ");
}

export function ErrorCampo({ campo, errores }: { campo: CampoAgenda; errores: ErroresAgenda }) {
  return errores[campo] ? <p id={`agenda-form-${campo}-error`} data-error-campo={campo} role="alert" className="text-sm text-destructive">{errores[campo]}</p> : null;
}
/** Atributos comunes: el error se anuncia con el campo y el foco sabe adónde ir. */
export function atributosCampo(campo: CampoAgenda, errores: ErroresAgenda) {
  return { "data-campo": campo, "data-foco-error": campo, "aria-invalid": errores[campo] ? true : undefined, "aria-describedby": errores[campo] ? `agenda-form-${campo}-error` : undefined } as const;
}

function Campo({ campo, label, errores, children, className }: { campo: CampoAgenda; label: string; errores: ErroresAgenda; children: ReactNode; className?: string }) {
  return <div className={cn("min-w-0 space-y-1.5", className)}><Label htmlFor={`agenda-form-${campo}`}>{label}</Label>{children}<ErrorCampo campo={campo} errores={errores} /></div>;
}

export default function AgendaFormFields({ form, categoriaId, claseOriginal, esAlta, ofrecerSinFecha, errores, tituloRef, abierto, onAbierto, onChange, onCalcularPlazo, avisos, avisosAgregados, masOpciones }: {
  form: AgendaForm;
  // Categoría que se va a guardar: la elegida o, en un alta, la sugerida para el tipo.
  categoriaId: number | null;
  claseOriginal: ClaseAgenda; esAlta: boolean;
  // La API lo permite y la entrada no es parte de una serie.
  ofrecerSinFecha: boolean; errores: ErroresAgenda; tituloRef: Ref<HTMLInputElement>;
  abierto: boolean; onAbierto: (value: boolean) => void;
  onChange: (next: AgendaForm) => void; onCalcularPlazo?: () => void;
  avisos: ReactNode; avisosAgregados: number; masOpciones: ReactNode;
}) {
  const opciones = useOpcionesAgenda();
  const [relacion, setRelacion] = useState<(typeof RELACIONES)[number]["tipo"]>("cliente");
  const [fechasConservadas, setFechasConservadas] = useState(false);
  const clase = form.clase, sinFecha = estaSinFecha(form);
  const tipos = opciones.data?.tiposEntrada;
  const sugerida = categoriaSugerida(clase, tipos);
  const categoria = tipos?.find(item => item.id === categoriaId);
  const ofrecerCategoria = clase !== claseOriginal && form.tipoEntradaAgendaId !== null && categoria && sugerida && !categoriaCorresponde(clase, categoria);
  const relacionadas = RELACIONES.flatMap(({ campo, label }) => form[campo].map(item => ({ campo, label, item })));
  const datos = datosEnMasOpciones(form, avisosAgregados);

  function cambiar<K extends keyof AgendaForm>(key: K, value: AgendaForm[K]) { onChange({ ...form, [key]: value }); }
  function elegirClase(nueva: ClaseAgenda) {
    const next = cambiarClaseAgenda(form, nueva, esAlta);
    const conservadas = tieneOtrasFechas(next);
    setFechasConservadas(conservadas);
    if (conservadas) onAbierto(true);
    onChange(next);
  }

  const campoFecha = (campo: "fechaInicio" | "fechaFin" | "fechaVencimiento", label: string, min = "0001-01-02") =>
    <Campo campo={campo} label={label} errores={errores}><Input id={`agenda-form-${campo}`} {...atributosCampo(campo, errores)} type="date" min={min} max="9999-12-31" value={form[campo]} onChange={e => onChange(cambiarFechaAgenda(form, campo, e.target.value))} /></Campo>;
  const campoHora = (campo: "horaInicio" | "horaFin" | "horaVencimiento", label: string) =>
    <Campo campo={campo} label={label} errores={errores}><Input id={`agenda-form-${campo}`} {...atributosCampo(campo, errores)} type="time" value={form[campo].slice(0, 5)} onChange={e => onChange(cambiarHoraAgenda(form, campo, e.target.value))} /></Campo>;
  const fechaPrincipal = clase === "vencimiento" ? "fechaVencimiento" : "fechaInicio";

  const selectorCategoria = <Campo campo="tipoEntradaAgendaId" label="Categoría" errores={errores} className="@lg:max-w-72">
    <select id="agenda-form-tipoEntradaAgendaId" {...atributosCampo("tipoEntradaAgendaId", errores)} value={categoriaId ?? ""} disabled={!tipos} className={SELECT_CLASS} onChange={(e) => cambiar("tipoEntradaAgendaId", e.target.value ? Number(e.target.value) : null)}>
      {categoriaId === null ? <option value="">Elegir</option> : null}
      {tipos?.filter(item => item.activo || item.id === categoriaId).map(item => <option key={item.id} value={item.id} disabled={!item.activo}>{item.nombre}{!item.activo ? " (inactiva: elegí otra)" : ""}</option>)}
      {categoriaId !== null && tipos && !categoria ? <option value={categoriaId} disabled>Categoría no disponible</option> : null}
    </select>
  </Campo>;
  // Sin una categoría activa para este tipo hay que elegirla: se muestra a la vista, no plegada.
  const categoriaALaVista = esAlta && tipos !== undefined && !sugerida;

  return <div className="space-y-5">
    <fieldset className="min-w-0">
      <legend className="sr-only">Tipo</legend>
      <div className="grid grid-cols-3 gap-1 rounded-lg border bg-muted/40 p-1">
        {CLASES.map(({ id, label, icono: Icono }) => <label key={id} className={cn("flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-md px-1.5 py-1.5 text-center text-sm leading-tight has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring pointer-coarse:min-h-11 max-sm:flex-col max-sm:gap-1 max-sm:text-xs", clase === id ? "bg-background font-semibold text-primary shadow-sm ring-1 ring-primary/30" : "text-muted-foreground hover:bg-background/60 hover:text-foreground")}>
          <input type="radio" name="agenda-clase" value={id} className="sr-only" checked={clase === id} onChange={() => elegirClase(id)} />
          <Icono className="size-4 shrink-0" aria-hidden="true" />{label}
        </label>)}
      </div>
    </fieldset>
    {ofrecerCategoria ? <p role="status" className="rounded-md border border-dashed p-3 text-sm">La categoría sigue siendo «{categoria.nombre}». <Button type="button" variant="link" className="h-auto p-0" onClick={() => cambiar("tipoEntradaAgendaId", sugerida.id)}>Usar «{sugerida.nombre}»</Button></p> : null}
    {fechasConservadas ? <p role="status" className="text-sm text-muted-foreground">Las otras fechas y horas se conservan: están en Más opciones.</p> : null}

    <Campo campo="titulo" label="¿Qué tenés que hacer?" errores={errores}><Input ref={tituloRef} id="agenda-form-titulo" {...atributosCampo("titulo", errores)} className="h-10" aria-required="true" autoComplete="off" maxLength={300} placeholder={CLASES.find(item => item.id === clase)!.ejemplo} value={form.titulo} onChange={(e) => cambiar("titulo", e.target.value)} /></Campo>

    <div className="space-y-3">
      <FechaRapidaAgenda key={fechaPrincipal} campo={fechaPrincipal} label={clase === "vencimiento" ? "¿Cuándo vence?" : "¿Para cuándo?"} value={sinFecha ? "" : form[fechaPrincipal]} error={errores[fechaPrincipal]}
        sinFecha={sinFecha} onSinFecha={clase === "tarea" && ofrecerSinFecha ? () => onChange(elegirSinFecha(form)) : undefined} onChange={valor => onChange(cambiarFechaAgenda(form, fechaPrincipal, valor))} />
      {sinFecha ? <p className="text-sm text-muted-foreground">{ofrecerSinFecha ? "Queda al final de Pendientes. No puede tener hora, otras fechas, repetición ni avisos." : "Esta tarea no tiene fecha. Para guardar cualquier cambio hay que elegir una."}</p> : null}
      <div className="grid grid-cols-2 gap-3 empty:hidden @lg:max-w-96">
        {clase === "evento" ? <>{campoHora("horaInicio", "Desde (opcional)")}{campoHora("horaFin", form.fechaFin && form.fechaFin !== form.fechaInicio ? `Hasta (el ${mostrarFechaAgenda(form.fechaFin)})` : "Hasta (opcional)")}</>
          : clase === "tarea" ? (!sinFecha || form.horaInicio || errores.horaInicio ? campoHora("horaInicio", "Hora (opcional)") : null) : campoHora("horaVencimiento", "Hora límite (opcional)")}
      </div>
      {clase === "vencimiento" ? <>
        {form.fechaInicio && form.fechaVencimiento ? <p className="text-xs text-muted-foreground">Figura en la agenda desde el {mostrarFechaAgenda(form.fechaInicio)}. Podés cambiar esa fecha de inicio en Más opciones.</p> : null}
        {onCalcularPlazo ? <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground"><Button type="button" variant="outline" className="text-foreground" onClick={onCalcularPlazo}><Calculator />Calcular plazo</Button>Si se cuenta en días desde una notificación.</div> : null}
      </> : null}
    </div>

    {categoriaALaVista ? selectorCategoria : null}

    <section className="space-y-2" aria-labelledby="agenda-form-relaciones">
      <h3 id="agenda-form-relaciones" className="text-sm font-medium">Cliente o expediente <span className="font-normal text-muted-foreground">(opcional)</span></h3>
      {relacionadas.length > 0 ? <ul className="flex flex-wrap gap-2">{relacionadas.map(({ campo, label, item }) => <li key={`${campo}-${item.id}`} className="inline-flex max-w-full items-center gap-1 rounded-md border bg-muted/40 py-1 pl-2 pr-1 text-sm">
        <span className="min-w-0 break-words"><span className="text-xs text-muted-foreground">{label}: </span>{item.nombre}</span>
        <Button type="button" variant="ghost" size="icon-xs" aria-label={`Quitar ${item.nombre}`} onClick={() => cambiar(campo, form[campo].filter(x => x.id !== item.id))}><X /></Button>
      </li>)}</ul> : null}
      <div className="grid gap-2 @lg:grid-cols-[14rem_minmax(0,1fr)] @lg:items-start">
        <div><Label htmlFor="agenda-form-relacion-tipo" className="sr-only">Qué querés vincular</Label><select id="agenda-form-relacion-tipo" className={SELECT_CLASS} value={relacion} onChange={e => setRelacion(e.target.value as typeof relacion)}>{RELACIONES.map(item => <option key={item.tipo} value={item.tipo}>{item.label}</option>)}</select></div>
        {RELACIONES.filter(item => item.tipo === relacion).map(({ campo, tipo, label }) => form[campo].length < 100 ? <AgendaRelacionFiltro key={tipo} tipo={tipo} label={`Buscar ${label.toLowerCase()}`} modo="agregar" value={null} soloActivos onChange={(item) => { if (item && !form[campo].some(x => x.id === item.id)) cambiar(campo, [...form[campo], item]); }} /> : <p key={tipo} className="text-sm text-muted-foreground">Llegaste al máximo de 100.</p>)}
      </div>
      {RELACIONES.map(({ campo }) => <ErrorCampo key={campo} campo={campo} errores={errores} />)}
    </section>

    {opciones.isError && !opciones.data ? <div role="alert" className="flex flex-wrap items-center gap-2 rounded-md border border-destructive/40 p-3 text-sm"><p>No pudimos cargar las categorías y los responsables. Sin eso no se puede guardar.</p><Button type="button" variant="outline" size="sm" onClick={() => void opciones.refetch()}>Reintentar</Button></div> : null}

    {avisos}

    <section className="rounded-lg border">
      <button type="button" className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-left text-sm font-medium hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-11" aria-expanded={abierto} aria-controls="agenda-form-mas" onClick={() => onAbierto(!abierto)}>
        <span className="min-w-0">Más opciones <span className="font-normal text-muted-foreground">· {datos ? `ya cargado: ${datos}` : "notas, categoría, responsables, prioridad, repetición y otras fechas"}</span></span>
        <ChevronDown className={cn("size-4 shrink-0 transition-transform", abierto && "rotate-180")} aria-hidden="true" />
      </button>
      {/* Plegado sigue montado: los datos se conservan y se guardan igual. */}
      <div id="agenda-form-mas" hidden={!abierto} className="space-y-4 border-t p-3">
        <Campo campo="descripcion" label="Notas" errores={errores}><Textarea id="agenda-form-descripcion" {...atributosCampo("descripcion", errores)} maxLength={4000} rows={3} value={form.descripcion} onChange={(e) => cambiar("descripcion", e.target.value)} /></Campo>
        {categoriaALaVista ? null : selectorCategoria}
        <section className="space-y-2" aria-labelledby="agenda-form-responsables">
          <h3 id="agenda-form-responsables" className="text-sm font-medium">Responsables</h3>
          {opciones.isPending ? <p role="status" className="text-sm text-muted-foreground">Cargando…</p> : opciones.data ? <div className="flex flex-wrap gap-2">{opciones.data.responsables.filter(item => item.activo || form.responsableIds.includes(item.id)).map(item => <label key={item.id} className={cn("inline-flex max-w-full cursor-pointer items-center gap-2 break-words rounded-md border px-2.5 py-1.5 text-sm has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring pointer-coarse:min-h-10", form.responsableIds.includes(item.id) && "border-primary bg-primary/5")}><input type="checkbox" className="size-4 accent-primary" checked={form.responsableIds.includes(item.id)} onChange={(e) => cambiar("responsableIds", e.target.checked ? [...form.responsableIds, item.id] : form.responsableIds.filter(id => id !== item.id))} />{item.nombre}{!item.activo ? " (inactivo: quitalo para guardar)" : ""}</label>)}</div> : null}
          {form.responsableIds.filter(id => opciones.data && !opciones.data.responsables.some(x => x.id === id)).map(id => <Button key={id} type="button" variant="outline" size="sm" onClick={() => cambiar("responsableIds", form.responsableIds.filter(x => x !== id))}>Quitar responsable no disponible</Button>)}
          <ErrorCampo campo="responsableIds" errores={errores} />
        </section>
        <Campo campo="prioridad" label="Prioridad" errores={errores} className="@lg:max-w-56"><select id="agenda-form-prioridad" {...atributosCampo("prioridad", errores)} value={form.prioridad} className={SELECT_CLASS} onChange={(e) => cambiar("prioridad", e.target.value as PrioridadAgenda)}>{["Baja", "Normal", "Alta", "Urgente"].map(value => <option key={value} value={value}>{value}</option>)}</select></Campo>
        <div className="space-y-2">
          <h3 className="text-sm font-medium">Otras fechas</h3>
          <div className="grid gap-4 @lg:grid-cols-2">
            {clase === "vencimiento" ? <>
              {campoFecha("fechaInicio", "Fecha de inicio")}{campoHora("horaInicio", "Hora de inicio")}
              {form.fechaFin || form.horaFin ? <>{campoFecha("fechaFin", "Termina el", form.fechaInicio || undefined)}{campoHora("horaFin", "Hora en que termina")}</> : null}
            </> : <>
              {campoFecha("fechaVencimiento", "Fecha límite")}{campoHora("horaVencimiento", "Hora límite")}
              {campoFecha("fechaFin", "Termina otro día", form.fechaInicio || undefined)}{clase === "tarea" ? campoHora("horaFin", "Hora en que termina") : null}
            </>}
          </div>
          <p className="text-xs text-muted-foreground">Horarios de Argentina. Dejá la hora vacía si no corresponde.</p>
        </div>
        {masOpciones}
      </div>
    </section>
  </div>;
}
