import { horaReglaParaCampo, normalizarHoraRegla } from "./horaRegla";
import { requestDesdeRecordatorioForm } from "./recordatorioForm";
export { horaReglaParaCampo, mostrarHoraRegla, normalizarHoraRegla } from "./horaRegla";
import type { CrearRecordatorioAgendaRequest, GuardarReglaVencimientoRequest, ReglaVencimientoResponse } from "../types/types";

export type ReglaAgendaForm = Omit<GuardarReglaVencimientoRequest, "cantidadDias" | "horaSugerida" | "descripcion"> & { cantidadDias: string; horaSugerida: string; descripcion: string };
export function reglaAgendaInicial(regla?: ReglaVencimientoResponse): ReglaAgendaForm {
  return { tipoEntradaAgendaId: regla?.tipoEntradaAgendaId ?? 0, nombre: regla?.nombre ?? "", descripcion: regla?.descripcion ?? "", cantidadDias: String(regla?.cantidadDias ?? 90), tipoComputo: regla?.tipoComputo ?? "DiasHabiles", sentidoCalculo: regla?.sentidoCalculo ?? "Despues", prioridadGenerada: regla?.prioridadGenerada ?? "Normal", horaSugerida: horaReglaParaCampo(regla?.horaSugerida), activo: regla?.activo ?? true };
}
// original: hora guardada. Si no se cambió la hora y minutos, se reenvía tal cual
// (una regla anterior pudo guardarse con segundos y no se reescribe sola).
export function requestDesdeReglaAgenda(form: ReglaAgendaForm, original?: string | null): GuardarReglaVencimientoRequest {
  if (!Number.isSafeInteger(form.tipoEntradaAgendaId) || form.tipoEntradaAgendaId < 1) throw new Error("Seleccioná un tipo de entrada.");
  if (!form.nombre.trim() || form.nombre.trim().length > 200) throw new Error("El nombre es obligatorio y admite hasta 200 caracteres.");
  if (form.descripcion.trim().length > 1000) throw new Error("La descripción admite hasta 1000 caracteres.");
  if (!/^\d+$/.test(form.cantidadDias.trim()) || Number(form.cantidadDias) > 36500) throw new Error("La cantidad de días debe ser un entero entre 0 y 36500.");
  if (!["DiasHabiles", "DiasCorridos"].includes(form.tipoComputo) || !["Antes", "Despues"].includes(form.sentidoCalculo)) throw new Error("Seleccioná un cómputo y sentido válidos.");
  if (!["Baja", "Normal", "Alta", "Urgente"].includes(form.prioridadGenerada)) throw new Error("Seleccioná una prioridad válida.");
  const hora = normalizarHoraRegla(form.horaSugerida);
  if (hora === undefined) throw new Error("Ingresá una hora válida, por ejemplo 08:30 o 14:45.");
  const horaSugerida = !hora ? null : original && original.slice(0, 5) === hora ? original : `${hora}:00`;
  return { ...form, nombre: form.nombre.trim(), descripcion: form.descripcion.trim() || null, cantidadDias: Number(form.cantidadDias), horaSugerida };
}
export function requestPredeterminadosAgenda(items: CrearRecordatorioAgendaRequest[]) {
  if (items.length > 10) throw new Error("Podés configurar hasta diez avisos automáticos.");
  const recordatorios = items.map(item => requestDesdeRecordatorioForm(item.baseCalculo, String(item.minutosAnticipacion), "Minutos", true));
  if (new Set(recordatorios.map(item => `${item.baseCalculo}-${item.minutosAnticipacion}`)).size !== recordatorios.length) throw new Error("Hay avisos repetidos.");
  return { recordatorios };
}
export function firmaPredeterminadosAgenda(items: CrearRecordatorioAgendaRequest[]) {
  return items.map(item => `${item.baseCalculo}-${item.minutosAnticipacion}`).sort().join("|");
}
