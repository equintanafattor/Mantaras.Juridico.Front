"use client";

import { useState, type ReactNode } from "react";
import { BellRing } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useRecordatoriosAgenda, useRecordatoriosPredeterminados } from "../hooks/useRecordatoriosAgenda";
import { describirAnticipacion, describirOrigenAviso, ESTADO_AVISO, fechaHoraAviso, resumenAvisosFormulario } from "../lib/avisosAgenda";
import { estaSinFecha, type AgendaForm } from "../lib/agendaForm";
import type { CrearRecordatorioAgendaRequest, ReglaVencimientoResponse } from "../types/types";

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const SOLO_EN_SISTEMA = "Aparecen dentro del sistema (Agenda › Pendientes y panel de inicio), no por correo ni WhatsApp. Horarios de Argentina.";

function Recuadro({ children, accion, titulo = "Cuándo aparecerán los avisos" }: { children: ReactNode; accion?: ReactNode; titulo?: string }) {
  return <section aria-labelledby="agenda-form-resumen-avisos" className="space-y-2 rounded-md border bg-muted/30 p-3 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 id="agenda-form-resumen-avisos" className="flex items-center gap-2 font-medium"><BellRing className="size-4" aria-hidden="true" />{titulo}</h3>
      {accion}
    </div>
    {children}
  </section>;
}

/** Alta, o edición que asigna la primera fecha: qué avisos se crearán al guardar y cuándo aparecerán. */
export default function ResumenAvisosFormulario({ form, adicionales, categoria, onCambiar }: {
  form: AgendaForm; adicionales: CrearRecordatorioAgendaRequest[]; categoria?: string; onCambiar?: () => void;
}) {
  const [abiertoEn] = useState(() => Date.now());
  const predeterminados = useRecordatoriosPredeterminados("tipos-entrada", form.tipoEntradaAgendaId ?? undefined);
  const tieneLimite = FECHA.test(form.fechaVencimiento);
  // Sin la fecha principal no se calcula ninguna: el inicio automático depende de ella.
  const fechaPendiente = form.clase === "vencimiento" ? !tieneLimite : !FECHA.test(form.fechaInicio);
  const fechas = {
    fechaInicio: !FECHA.test(form.fechaInicio) || fechaPendiente && form.inicioAutomatico ? "" : form.fechaInicio,
    horaInicio: form.horaInicio || null,
    fechaVencimiento: tieneLimite ? form.fechaVencimiento : null,
    horaVencimiento: tieneLimite ? form.horaVencimiento || null : null,
  };
  const items = resumenAvisosFormulario(fechas, predeterminados.data ?? [], adicionales, fechaPendiente);
  const sinHora = items.some(item => item.fecha) && (!fechas.horaInicio || (fechas.fechaVencimiento && !fechas.horaVencimiento));
  const nombre = categoria ? `la categoría «${categoria}»` : "la categoría";

  if (estaSinFecha(form)) return <Recuadro accion={adicionales.length > 0 && onCambiar ? <Button type="button" variant="outline" size="sm" onClick={onCambiar}>Cambiar avisos</Button> : undefined}>
    <p className="text-muted-foreground">Mientras no tenga fecha, no hay avisos. Cuando le pongas una, se crean los automáticos que tenga {nombre}.</p>
    {adicionales.length > 0 ? <p>Los avisos que agregaste necesitan una fecha: elegí una o quitalos.</p> : null}
    <p className="text-xs text-muted-foreground">{SOLO_EN_SISTEMA}</p>
  </Recuadro>;

  const estado = !form.tipoEntradaAgendaId ? "Cuando haya una categoría elegida vas a ver acá sus avisos automáticos."
    : predeterminados.isPending ? "Buscando los avisos automáticos de la categoría…"
      : predeterminados.isError ? `No pudimos consultar los avisos automáticos. Si ${nombre} los tiene, se crean igual al guardar y los vas a ver en el detalle.`
        : items.length === 0 ? `Sin aviso: ${nombre} no tiene avisos automáticos.${onCambiar ? " Podés agregar uno." : " Después de guardar podés agregar uno desde el detalle."}` : undefined;

  return <Recuadro accion={onCambiar ? <Button type="button" variant="outline" size="sm" onClick={onCambiar}>{items.length ? "Cambiar avisos" : "Agregar aviso"}</Button> : undefined}>
    {estado ? <p className="text-muted-foreground">{estado}</p> : null}
    {items.length > 0 ? <ul className="space-y-1">{items.map(item => <li key={item.clave} className="flex flex-wrap items-baseline gap-x-2">
      {item.fecha ? <span className="font-medium">{fechaHoraAviso(item.fecha)}</span> : null}
      <span className={item.fecha ? "text-muted-foreground" : "font-medium"}>{item.descripcion} · {item.automatico ? "automático" : "agregado por vos"}</span>
      {item.fecha && item.fecha.getTime() <= abiertoEn ? <span className="text-xs text-muted-foreground">Ese horario ya pasó: aparece apenas guardes.</span> : null}
      {item.motivoSinFecha ? <span className="text-xs text-muted-foreground">{item.motivoSinFecha}</span> : null}
    </li>)}</ul> : null}
    <p className="text-xs text-muted-foreground">{SOLO_EN_SISTEMA}{sinHora ? " Cuando no hay hora, se calculan desde las 9:00." : ""}{form.recurrenciaFrecuencia ? " Las fechas son las de la primera repetición: los automáticos se crean en cada repetición y los agregados por vos sólo en la primera." : ""}</p>
  </Recuadro>;
}

/** Edición: los avisos que ya existen, con la fecha real que informa la API. `seQuitan`: se está quitando la fecha de la entrada. */
export function AvisosExistentesFormulario({ entradaAgendaId, seQuitan = false }: { entradaAgendaId: number; seQuitan?: boolean }) {
  const consulta = useRecordatoriosAgenda({ entradaAgendaId, page: 1, pageSize: 50 });
  const avisos = consulta.data?.items.filter(item => item.activo && !item.atendido);
  return <Recuadro titulo={seQuitan ? "Avisos que se van a quitar" : undefined}>
    {consulta.isPending ? <p className="text-muted-foreground">Buscando los avisos…</p>
      : consulta.isError ? <p className="text-muted-foreground">{seQuitan ? "No pudimos consultar los avisos. Los que no se vieron se quitan al guardar." : "No pudimos consultar los avisos. Guardar no los modifica."}</p>
        : avisos!.length === 0 ? <p className="text-muted-foreground">No tiene avisos por ver.</p>
          : <ul className="space-y-1">{avisos!.map(item => <li key={item.recordatorioAgendaId} className="flex flex-wrap items-baseline gap-x-2">
            <span className="font-medium">{fechaHoraAviso(item.fechaProgramadaUtc)}</span>
            <span className="text-muted-foreground">{ESTADO_AVISO[item.estado]} · {describirOrigenAviso(item)}</span>
          </li>)}</ul>}
    {consulta.data && consulta.data.totalItems > consulta.data.items.length ? <p className="text-xs text-muted-foreground">Hay más avisos: están todos en el detalle.</p> : null}
    {seQuitan ? null : <p className="text-xs text-muted-foreground">Para agregar, reprogramar o quitar avisos, usá el detalle de la entrada. {SOLO_EN_SISTEMA}</p>}
  </Recuadro>;
}

/** Cálculo de plazo: qué avisos se crearán. La fecha exacta la define backend al calcular el vencimiento. */
export function AvisosReglaFormulario({ regla }: { regla: ReglaVencimientoResponse }) {
  const categoria = useRecordatoriosPredeterminados("tipos-entrada", regla.tipoEntradaAgendaId);
  const propios = useRecordatoriosPredeterminados("reglas-vencimiento", regla.reglaVencimientoId);
  // La regla usa la misma fecha como inicio y vencimiento: dos avisos con igual anticipación son uno solo.
  const anticipaciones = [...new Set([...(categoria.data ?? []), ...(propios.data ?? [])].filter(item => item.activo).map(item => item.minutosAnticipacion))].sort((a, b) => b - a);
  return <Recuadro>
    {categoria.isPending || propios.isPending ? <p className="text-muted-foreground">Buscando los avisos automáticos…</p>
      : categoria.isError || propios.isError ? <p className="text-muted-foreground">No pudimos consultar todos los avisos automáticos. Los que tengan la regla y su categoría se crean igual.</p>
        : anticipaciones.length === 0 ? <p className="text-muted-foreground">Sin aviso: ni la regla ni su categoría tienen avisos automáticos. Podés agregar uno después, desde el detalle.</p> : null}
    {anticipaciones.length > 0 ? <>
      <ul className="list-inside list-disc">{anticipaciones.map(minutos => <li key={minutos}>{describirAnticipacion(minutos, "Vencimiento")}</li>)}</ul>
      <p className="text-muted-foreground">La fecha exacta se conoce cuando el sistema calcula el vencimiento. Después la ves en el detalle.</p>
    </> : null}
    <p className="text-xs text-muted-foreground">{SOLO_EN_SISTEMA}</p>
  </Recuadro>;
}
