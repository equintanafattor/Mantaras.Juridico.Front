"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DIALOG_ACCIONES } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { useGuardarDiaInhabil, useGuardarPeriodoInhabil } from "../hooks/useDiasInhabilesAgenda";
import { diasDelPeriodo, errorPeriodoInhabil, fechaDiaInhabil, plural, requestDiaInhabil, requestPeriodoInhabil, textoPeriodo } from "../lib/diasInhabilesAgenda";
import type { DiaInhabilOmitido, ResultadoPeriodoInhabil } from "../types/diasInhabiles";
import { useEventosConfiguracionAgenda } from "./AgendaConfiguracionDialog";

const VACIO = { fecha: "", desde: "", hasta: "", descripcion: "" };
const MODOS = [["dia", "Un día"], ["periodo", "Un período"]] as const;
type Modo = (typeof MODOS)[number][0];

// Al cambiar de modo se conserva lo cargado; sólo se envía lo del modo elegido.
export default function AltaDiaInhabil({ onSaved, onPeriodoGuardado }: { onSaved: () => void; onPeriodoGuardado: (resultado: ResultadoPeriodoInhabil) => void }) {
  const { onClose, onDirty, onPending } = useEventosConfiguracionAgenda();
  const [modo, setModo] = useState<Modo>("dia"), [form, setForm] = useState(VACIO);
  // Es un objeto para que repetir el mismo error también vuelva a mostrarlo.
  const [error, setError] = useState<{ texto: string }>(), errorRef = useRef<HTMLParagraphElement>(null);
  // En celular el error puede quedar debajo del pie fijo.
  useEffect(() => { if (error) errorRef.current?.scrollIntoView({ block: "center" }); }, [error]);
  const lock = useRef(false), guardarDia = useGuardarDiaInhabil(), guardarPeriodo = useGuardarPeriodoInhabil();
  const esPeriodo = modo === "periodo", guardando = guardarDia.isPending || guardarPeriodo.isPending;
  const periodo = diasDelPeriodo(form.desde, form.hasta), errorPeriodo = periodo && "error" in periodo ? periodo.error : undefined;

  function cambiar(key: keyof typeof VACIO, value: string) {
    const next = { ...form, [key]: value }; setForm(next); setError(undefined);
    onDirty(Object.values(next).some(Boolean));
  }
  async function guardar() {
    if (esPeriodo) {
      const request = requestPeriodoInhabil(form);
      lock.current = true; onPending(true);
      const resultado = await guardarPeriodo.mutateAsync(request).catch((err: unknown) => { throw new Error(errorPeriodoInhabil(err)); });
      onDirty(false); onPeriodoGuardado(resultado);
    } else {
      const request = requestDiaInhabil(form);
      lock.current = true; onPending(true);
      await guardarDia.mutateAsync({ request });
      onDirty(false); onSaved();
    }
  }

  return <form className="flex flex-1 flex-col gap-4" aria-busy={guardando} onSubmit={async event => {
    event.preventDefault(); if (lock.current) return; setError(undefined);
    try { await guardar(); }
    catch (err) { setError({ texto: err instanceof Error ? err.message : "No pudimos guardar." }); }
    finally { lock.current = false; onPending(false); }
  }}>
    <fieldset disabled={guardando} className="min-w-0 space-y-4">
      <fieldset className="min-w-0">
        <legend className="mb-2 text-sm font-medium">¿Qué querés cargar?</legend>
        <div className="grid grid-cols-2 gap-1 rounded-lg border bg-muted/40 p-1">
          {MODOS.map(([id, etiqueta]) => <label key={id} className={cn("flex min-h-9 cursor-pointer items-center justify-center rounded-md px-2 py-1.5 text-center text-sm has-disabled:cursor-not-allowed has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring pointer-coarse:min-h-11", modo === id ? "bg-background font-semibold text-primary shadow-sm ring-1 ring-primary/30" : "text-muted-foreground hover:bg-background/60 hover:text-foreground")}>
            <input type="radio" name="dia-inhabil-modo" value={id} className="sr-only" checked={modo === id} onChange={() => { setModo(id); setError(undefined); }} />{etiqueta}
          </label>)}
        </div>
      </fieldset>

      {esPeriodo ? <div className="space-y-2">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="min-w-0 space-y-2"><Label htmlFor="dia-inhabil-desde">Desde *</Label><Input id="dia-inhabil-desde" type="date" required min="0001-01-02" max="9999-12-31" aria-describedby="dia-inhabil-cantidad" value={form.desde} onChange={e => cambiar("desde", e.target.value)} /></div>
          <div className="min-w-0 space-y-2"><Label htmlFor="dia-inhabil-hasta">Hasta *</Label><Input id="dia-inhabil-hasta" type="date" required min="0001-01-02" max="9999-12-31" aria-invalid={errorPeriodo ? true : undefined} aria-describedby="dia-inhabil-cantidad" value={form.hasta} onChange={e => cambiar("hasta", e.target.value)} /></div>
        </div>
        <p id="dia-inhabil-cantidad" role="status" className={cn("text-sm", errorPeriodo ? "text-destructive" : periodo ? "font-medium" : "text-muted-foreground")}>
          {!periodo ? "Elegí las dos fechas para ver cuántos días son." : "error" in periodo ? periodo.error : `El período tiene ${plural(periodo.dias, "día", "días")}, contando sábados y domingos.`}
        </p>
      </div> : <div className="space-y-2"><Label htmlFor="dia-inhabil-fecha">Fecha *</Label><Input id="dia-inhabil-fecha" type="date" required min="0001-01-02" max="9999-12-31" value={form.fecha} onChange={e => cambiar("fecha", e.target.value)} /></div>}

      <div className="space-y-2"><Label htmlFor="dia-inhabil-descripcion">Descripción *</Label><Textarea id="dia-inhabil-descripcion" required maxLength={300} placeholder={esPeriodo ? "Ej.: Feria judicial de enero" : undefined} value={form.descripcion} onChange={e => cambiar("descripcion", e.target.value)} /></div>

      {esPeriodo ? <div className="space-y-2 rounded-md border bg-muted/30 p-3 text-sm">
        <p><strong>Desde y Hasta están incluidas.</strong> Se guarda un registro por día, y cada uno se edita por separado.</p>
        <p><strong>Lo que ya está cargado se conserva.</strong> Las fechas existentes no cambian y las inactivas no se reactivan.</p>
        <p className="text-muted-foreground">Cargar una feria no reemplaza la importación de los feriados nacionales del año. Si falta importarlos, hacelo antes: un feriado que ya esté cargado a mano no pasa a figurar como nacional.</p>
      </div> : null}
      <p className="text-xs text-muted-foreground">{esPeriodo ? "" : "Cada fecha tiene un único registro, incluso si está inactivo. "}Los cambios afectan las nuevas generaciones por días hábiles; los vencimientos ya creados conservan su fecha.</p>
    </fieldset>
    {error ? <p ref={errorRef} role="alert" className="text-sm text-destructive">{error.texto}</p> : null}
    <div className={DIALOG_ACCIONES}><Button type="button" variant="outline" disabled={guardando} onClick={onClose}>Cancelar</Button><Button type="submit" disabled={guardando}>{guardando ? "Guardando…" : esPeriodo ? "Guardar período" : "Guardar día inhábil"}</Button></div>
  </form>;
}

function ListaOmitidos({ dias }: { dias: DiaInhabilOmitido[] }) {
  return <ul className="space-y-1">{dias.map(dia => <li key={dia.diaInhabilId} className="break-words"><span className="font-medium tabular-nums">{fechaDiaInhabil(dia.fecha)}</span> · {dia.descripcion}{dia.origen === "FeriadoNacional" ? " (feriado nacional)" : ""}</li>)}</ul>;
}

// Muestra las cantidades que informó el backend, no las que calculó el formulario.
export function ResultadoPeriodoInhabilVista({ resultado: r }: { resultado: ResultadoPeriodoInhabil }) {
  const { onClose } = useEventosConfiguracionAgenda();
  const desde = r.fechaDesde.slice(0, 4), hasta = r.fechaHasta.slice(0, 4);
  const filas: [string, number][] = [["Días del período", r.totalDias], ["Agregados", r.agregados], ["Omitidos activos", r.omitidosActivos], ["Omitidos inactivos", r.omitidosInactivos]];
  return <div className="flex flex-1 flex-col gap-4">
    <div role="status" className={cn("flex gap-3 rounded-lg border p-4 text-sm", r.agregados > 0 ? "border-emerald-600/30 bg-emerald-600/5" : "bg-muted/30")}>
      {r.agregados > 0 ? <CheckCircle2 aria-hidden className="mt-0.5 size-4 shrink-0 text-emerald-700 dark:text-emerald-400" /> : <Info aria-hidden className="mt-0.5 size-4 shrink-0" />}
      <div className="min-w-0 space-y-1">
        <p className="font-medium">{r.agregados > 0 ? `${r.agregados === 1 ? "Se agregó" : "Se agregaron"} ${plural(r.agregados, "día", "días")}` : "No se agregaron días: todas las fechas ya estaban cargadas"}</p>
        <p className="text-muted-foreground">{textoPeriodo(r.fechaDesde, r.fechaHasta)}</p>
      </div>
    </div>
    <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">{filas.map(([nombre, valor]) => <div key={nombre} className={cn("rounded-md border p-2", nombre === "Omitidos inactivos" && valor > 0 && "border-amber-500/50 bg-amber-500/5")}><dt className="text-xs text-muted-foreground">{nombre}</dt><dd className="text-lg font-semibold tabular-nums">{valor}</dd></div>)}</dl>
    {r.omitidosInactivos > 0 ? <section className="space-y-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm" aria-label="Fechas inactivas que no se reactivaron">
      <p><strong>{plural(r.omitidosInactivos, "fecha inactiva no se reactivó", "fechas inactivas no se reactivaron")}.</strong> La carga no cambia lo que ya existe. Mientras una fecha siga inactiva, los cálculos no la excluyen, salvo que sea sábado o domingo. Si corresponde, reactivala desde el listado.</p>
      <ListaOmitidos dias={r.omitidos.filter(dia => !dia.activo)} />
    </section> : null}
    {r.omitidosActivos > 0 ? <details className="rounded-md border text-sm">
      <summary className="cursor-pointer p-3 pointer-coarse:min-h-11">{plural(r.omitidosActivos, "fecha ya estaba activa y no cambió", "fechas ya estaban activas y no cambiaron")}</summary>
      <div className="border-t p-3"><ListaOmitidos dias={r.omitidos.filter(dia => dia.activo)} /></div>
    </details> : null}
    <p className="text-xs text-muted-foreground">Esta carga no importa los feriados nacionales de {desde === hasta ? desde : `${desde} ni de ${hasta}`}. Los vencimientos ya creados conservan su fecha.</p>
    <div className={DIALOG_ACCIONES}><Button onClick={onClose}>Listo</Button></div>
  </div>;
}
