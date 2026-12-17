"use client";

import { useRef, useState, type FormEvent } from "react";
import CamposSeguimiento, { inicial } from "./CamposSeguimiento";
import { useSeguimiento } from "../hooks/useSeguimiento";
import SeguimientoGuardado from "./SeguimientoGuardado";
import Link from "next/link";
import {
  AlertCircle,
  Clock3,
  Loader2,
  MessageSquareText,
  Send,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { fechaHoyMovimiento, fechaMovimientoValida, fechaEfectivaMovimiento, ordenarHistorial, formatearFechaMovimiento } from "../lib/fechasMovimientos";

import { useCrearObservacion } from "../hooks/useCrearObservacion";
import { useObservaciones } from "../hooks/useObservaciones";
import type { EntidadObservacion } from "../types/types";

type HistorialObservacionesProps = {
  entidad: EntidadObservacion;
  propietarioId: number;
  mostrarTodos?: boolean;
};

function formatearFechaHora(value: string) {
  const fecha = new Date(value);

  if (Number.isNaN(fecha.getTime())) {
    return "Fecha no disponible";
  }

  return new Intl.DateTimeFormat("es-AR", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(fecha);
}

export default function HistorialObservaciones({
  entidad,
  propietarioId,
  mostrarTodos = false,
}: HistorialObservacionesProps) {
  const [texto, setTexto] = useState("");
  const [fechaMovimiento, setFechaMovimiento] = useState(fechaHoyMovimiento);
  const esMovimiento = entidad !== "clientes";
  const enviando = useRef(false);
  const [form, setForm] = useState(inicial);
  const seguimiento = useSeguimiento(entidad, propietarioId, fechaMovimiento, form, texto.trim());

  const observacionesQuery = useObservaciones(entidad, propietarioId);
  const crearObservacionMutation = useCrearObservacion(entidad, propietarioId);

  const textoNormalizado = texto.trim();

  const puedeGuardar =
    textoNormalizado.length > 0 &&
    textoNormalizado.length <= 2000 &&
    (!esMovimiento || fechaMovimientoValida(fechaMovimiento)) &&
    !crearObservacionMutation.isPending && seguimiento.puedeGuardar;

  const cambiarTexto = (value: string) => {
    setTexto(value);

    if (
      crearObservacionMutation.isError ||
      crearObservacionMutation.isSuccess
    ) {
      crearObservacionMutation.reset();
    }
  };

  const guardar = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!puedeGuardar || enviando.current) return;
    enviando.current = true;

    try {
      if (esMovimiento && form.activo) {
        if (!await seguimiento.guardar()) return;
      } else {
        await crearObservacionMutation.mutateAsync({
          texto: textoNormalizado,
          ...(esMovimiento ? { fechaMovimiento } : {}),
        });
      }
      setForm(inicial);
      setTexto("");
    } catch {
      // El error se muestra mediante la mutation.
    } finally {
      enviando.current = false;
    }
  };

  const esResumen = !mostrarTodos;
  const plural = esMovimiento ? "movimientos" : "observaciones";

  const datos = observacionesQuery.data ?? [];

  const observaciones = ordenarHistorial(datos, esMovimiento);

  const visibles = esResumen ? observaciones.slice(0, 3) : observaciones;

  return (
    <section className="overflow-hidden rounded-lg border bg-card">
      <header className="flex items-center justify-between gap-3 border-b bg-muted/30 px-4 py-3 sm:px-5">
        <div className="flex items-center gap-3">
          <MessageSquareText className="size-4 text-primary" />

          <div>
            <h2 className="text-sm font-semibold">
              {esMovimiento
                ? mostrarTodos
                  ? "Historial de movimientos"
                  : "Movimientos"
                : "Historial de observaciones"}
            </h2>

            <p className="mt-0.5 text-xs text-muted-foreground">
              {esResumen
                ? esMovimiento
                  ? "Últimos tres movimientos."
                  : "Últimas tres observaciones."
                : "Ordenado por fecha de más reciente a más antigua."}
            </p>
          </div>
        </div>

        {observacionesQuery.isSuccess && (
          <Badge variant="outline">{observaciones.length}</Badge>
        )}
      </header>

      <form
        className={
          esResumen ? "border-b bg-muted/10 p-4" : "border-b bg-muted/10 p-5"
        }
        onSubmit={guardar}
      >
        <fieldset className="min-w-0" disabled={seguimiento.guardando || crearObservacionMutation.isPending} onChange={seguimiento.limpiar}>
        {esMovimiento && (
          <div className="mb-3 max-w-xs space-y-2">
            <label htmlFor={`fecha-movimiento-${entidad}-${propietarioId}`} className="text-sm font-medium">Fecha del movimiento</label>
            <Input
              id={`fecha-movimiento-${entidad}-${propietarioId}`}
              type="date"
              min="0001-01-02"
              max="9999-12-31"
              value={fechaMovimiento}
              required
              disabled={crearObservacionMutation.isPending}
              onChange={(event) => { setFechaMovimiento(event.target.value); crearObservacionMutation.reset(); }}
            />
          </div>
        )}
        <label
          htmlFor={`observacion-${entidad}-${propietarioId}`}
          className="text-sm font-medium"
        >
          {esMovimiento ? "Nuevo movimiento" : "Nueva observación"}
        </label>

        <Textarea
          id={`observacion-${entidad}-${propietarioId}`}
          value={texto}
          disabled={crearObservacionMutation.isPending}
          maxLength={2000}
          rows={esResumen ? 2 : 3}
          className="mt-2 resize-y bg-background"
          placeholder={
            esMovimiento
              ? "Escribí el movimiento del expediente..."
              : "Escribí una nota interna relevante..."
          }
          aria-describedby={`observacion-ayuda-${entidad}-${propietarioId}`}
          onChange={(event) => cambiarTexto(event.target.value)}
        />

        {esMovimiento && <>
          <CamposSeguimiento form={form} fechaMovimiento={fechaMovimiento} limite={seguimiento.limite}
            onChange={next => {
              crearObservacionMutation.reset();
              seguimiento.limpiar();
              setForm(next);
            }} />
          {seguimiento.resumen}
        </>}
        </fieldset>
        <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p
            id={`observacion-ayuda-${entidad}-${propietarioId}`}
            className="text-xs text-muted-foreground"
          >
          </p>

          <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end">
            <span className="text-xs tabular-nums text-muted-foreground">
              {texto.length}/2000
            </span>

            <Button type="submit" size="sm" disabled={!puedeGuardar}>
              {crearObservacionMutation.isPending || seguimiento.guardando ? (
                <Loader2 className="animate-spin" />
              ) : (
                <Send />
              )}

              {crearObservacionMutation.isPending || seguimiento.guardando
                ? "Agregando..."
                : esMovimiento
                  ? "Agregar movimiento"
                  : "Agregar observación"}
            </Button>
          </div>
        </div>

        {seguimiento.entrada && <SeguimientoGuardado entrada={seguimiento.entrada} />}
        {crearObservacionMutation.isSuccess && (
          <div
            role="status"
            className="mt-4 rounded-md border border-emerald-700/20 bg-emerald-600/5 p-3 text-sm text-emerald-800 dark:text-emerald-300"
          >
            {esMovimiento
              ? "El movimiento se agregó correctamente."
              : "La observación se agregó correctamente."}
          </div>
        )}

        {crearObservacionMutation.isError && (
          <div
            role="alert"
            className="mt-4 flex gap-3 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" />

            <p className="text-muted-foreground">
              {crearObservacionMutation.error instanceof Error
                ? crearObservacionMutation.error.message
                : esMovimiento
                  ? "No pudimos agregar el movimiento."
                  : "No pudimos agregar la observación."}
            </p>
          </div>
        )}
      </form>

      {observacionesQuery.isLoading ? (
        <div className={esResumen ? "space-y-3 p-4" : "space-y-5 p-5"}>
          {Array.from({ length: 2 }).map((_, index) => (
            <div key={index} className="flex items-start gap-3">
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-3/4" />
              </div>
            </div>
          ))}
        </div>
      ) : observacionesQuery.isError ? (
        <div
          role="alert"
          className="flex flex-col items-center px-5 py-9 text-center"
        >
          <AlertCircle className="size-5 text-destructive" />

          <p className="mt-3 text-sm font-medium">
            No pudimos cargar{" "}
            {esMovimiento ? "los movimientos" : "las observaciones"}
          </p>

          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-4"
            onClick={() => observacionesQuery.refetch()}
          >
            Reintentar
          </Button>
        </div>
      ) : observaciones.length === 0 ? (
        <div className="px-5 py-9 text-center">
          <span className="mx-auto flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <MessageSquareText className="size-4" />
          </span>

          <p className="mt-3 text-sm font-medium">Sin {plural}</p>

          <p className="mt-1 text-sm text-muted-foreground">
            {esMovimiento
              ? "Todavía no se registraron movimientos en este expediente."
              : "Todavía no se registraron notas en este historial."}
          </p>
        </div>
      ) : (
        <ol className="divide-y">
          {visibles.map((observacion) => (
            <li
              key={observacion.observacionId}
              id={`movimiento-${observacion.observacionId}`}
              className={esResumen ? "px-4 py-2" : "px-5 py-2.5"}
            >
              {/* Texto y datos en una misma línea; si el texto es largo, crece hacia abajo. */}
              <article className="flex min-w-0 flex-col gap-1 sm:flex-row sm:items-start sm:gap-4">
                <p
                  className={`${
                    esResumen ? "line-clamp-3" : ""
                  } min-w-0 flex-1 whitespace-pre-wrap break-words text-sm leading-6`}
                >
                  {observacion.texto}
                </p>

                <div className="shrink-0 text-xs text-muted-foreground sm:pt-1 sm:text-right">
                  <p className="flex flex-wrap items-center gap-x-1.5 sm:justify-end">
                    <Clock3 className="size-3.5 shrink-0" />

                    <span>{esMovimiento ? formatearFechaMovimiento(fechaEfectivaMovimiento(observacion)) : formatearFechaHora(observacion.fechaCreacion)}</span>

                    <span aria-hidden="true">·</span>

                    <span className="max-w-48 truncate">
                      {observacion.usuarioCreacion || "Usuario no informado"}
                    </span>
                  </p>

                  {esMovimiento && mostrarTodos && (
                    <p className="mt-0.5">Cargado el {formatearFechaHora(observacion.fechaCreacion)}</p>
                  )}
                </div>
              </article>
            </li>
          ))}
        </ol>
      )}

      {esResumen && observacionesQuery.isSuccess && (
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t bg-muted/10 px-5 py-4">
          <p className="text-xs text-muted-foreground">
            Mostrando {visibles.length} de {observaciones.length} {plural}.
          </p>

          <Link
            href={`/${entidad}/${propietarioId}/${plural}`}
            className="rounded-md text-sm font-medium text-primary underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Ver historial completo
          </Link>
        </footer>
      )}
    </section>
  );
}
