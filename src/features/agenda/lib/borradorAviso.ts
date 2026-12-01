import { estaSinFecha, type AgendaForm } from "./agendaForm";
import { anticipacionesEquivalentes, calcularFechaAviso, MINUTOS_MISMO_DIA, MINUTOS_UN_DIA, type FechasEntrada } from "./avisosAgenda";
import { FACTORES_ANTICIPACION, requestDesdeRecordatorioForm, type UnidadAnticipacionAgenda } from "./recordatorioForm";
import type { BaseCalculoRecordatorioAgenda, CrearRecordatorioAgendaRequest } from "../types/types";

export type OpcionAviso = "mismoDia" | "unDia" | "otra";
// base null: vale la referencia predeterminada de la entrada, aunque cambie de tipo.
export type BorradorAviso = { opcion: OpcionAviso | null; base: BaseCalculoRecordatorioAgenda | null; cantidad: string; unidad: UnidadAnticipacionAgenda };
export const BORRADOR_AVISO: BorradorAviso = { opcion: null, base: null, cantidad: "30", unidad: "Minutos" };

export function borradorModificado(borrador: BorradorAviso, inicial = BORRADOR_AVISO) {
  return (Object.keys(inicial) as (keyof BorradorAviso)[]).some(campo => borrador[campo] !== inicial[campo]);
}

/** La API no recibe una hora: las opciones rápidas son 0 minutos y un día antes de la referencia. */
export function requestDesdeBorrador(borrador: BorradorAviso, basePredeterminada: BaseCalculoRecordatorioAgenda, tieneVencimiento: boolean): CrearRecordatorioAgendaRequest {
  const base = borrador.base ?? basePredeterminada;
  if (borrador.opcion === null) throw new Error("Elegí cuándo avisar.");
  if (borrador.opcion === "otra") return requestDesdeRecordatorioForm(base, borrador.cantidad, borrador.unidad, tieneVencimiento);
  return requestDesdeRecordatorioForm(base, String(borrador.opcion === "unDia" ? MINUTOS_UN_DIA : MINUTOS_MISMO_DIA), "Minutos", tieneVencimiento);
}

/** Fecha en que aparecería; null si falta elegir algo, el valor no es válido o la entrada no tiene esa fecha. */
export function fechaDesdeBorrador(borrador: BorradorAviso, basePredeterminada: BaseCalculoRecordatorioAgenda, fechas: FechasEntrada): Date | null {
  try { return calcularFechaAviso(fechas, requestDesdeBorrador(borrador, basePredeterminada, !!fechas.fechaVencimiento)); }
  catch { return null; }
}

/**
 * La API informa la fecha del aviso, no la anticipación con la que se creó. Se muestra la que da exactamente
 * esa fecha con los datos actuales de la entrada. Si ninguna la da, no se elige nada por la persona.
 */
export function borradorDesdeAviso(fechaProgramadaUtc: string, fechas: FechasEntrada, basePredeterminada: BaseCalculoRecordatorioAgenda): BorradorAviso {
  const equivalentes = anticipacionesEquivalentes(fechas, fechaProgramadaUtc);
  const esRapida = (minutos: number) => minutos === MINUTOS_MISMO_DIA || minutos === MINUTOS_UN_DIA;
  const aviso = equivalentes.find(item => item.baseCalculo === basePredeterminada && esRapida(item.minutosAnticipacion))
    ?? equivalentes.find(item => esRapida(item.minutosAnticipacion))
    ?? equivalentes.find(item => item.baseCalculo === basePredeterminada)
    ?? equivalentes[0];
  if (!aviso) return BORRADOR_AVISO;
  const { baseCalculo: base, minutosAnticipacion: minutos } = aviso;
  if (esRapida(minutos)) return { ...BORRADOR_AVISO, base, opcion: minutos === MINUTOS_UN_DIA ? "unDia" : "mismoDia" };
  const unidad: UnidadAnticipacionAgenda = minutos % FACTORES_ANTICIPACION.Dias === 0 ? "Dias" : minutos % FACTORES_ANTICIPACION.Horas === 0 ? "Horas" : "Minutos";
  return { opcion: "otra", base, cantidad: String(minutos / FACTORES_ANTICIPACION[unidad]), unidad };
}

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
/** Fechas del formulario de la entrada con las que se calculan los avisos. */
export function fechasAvisoDesdeForm(form: AgendaForm): { fechas: FechasEntrada; fechaPendiente: boolean } {
  const tieneLimite = FECHA.test(form.fechaVencimiento);
  // Sin la fecha principal no se calcula ninguna: el inicio automático depende de ella.
  const fechaPendiente = form.clase === "vencimiento" ? !tieneLimite : !FECHA.test(form.fechaInicio);
  return {
    fechaPendiente,
    fechas: {
      fechaInicio: estaSinFecha(form) || !FECHA.test(form.fechaInicio) || fechaPendiente && form.inicioAutomatico ? "" : form.fechaInicio,
      horaInicio: form.horaInicio || null,
      fechaVencimiento: tieneLimite ? form.fechaVencimiento : null,
      horaVencimiento: tieneLimite ? form.horaVencimiento || null : null,
    },
  };
}
