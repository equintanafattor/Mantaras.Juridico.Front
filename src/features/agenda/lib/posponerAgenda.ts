import type { ClaseEntradaAgenda, EntradaAgendaResponse, VistaPreviaPosponerAgendaResponse } from "../types/types";
import { diasEntre, fechaDiaMes, sumarDias } from "./situacionAgenda";

type EntradaPosponer = Pick<EntradaAgendaResponse, "fechaInicio" | "fechaFin" | "fechaVencimiento" | "estado"> & { clase?: ClaseEntradaAgenda | null; puedePosponer?: boolean };

// Qué fecha mueve POST /posponer (mismo criterio que backend):
// - Con fecha límite real y clase Vencimiento (o sin clase): la fecha límite; inicio y fin se corren los mismos días.
// - Si no: la fecha de la entrada; el fin se corre los mismos días y la fecha límite (si hay) no se toca.
// - Sin fecha: se le asigna esta.
// Una fecha de respaldo nunca se convierte en vencimiento. Seguimientos de cobro y entradas de reglas no se posponen
// (puedePosponer=false y la API lo rechaza).
export type CampoPosponer = "vencimiento" | "inicio" | "sin-fecha";
export function campoPosponer(entrada: EntradaPosponer): CampoPosponer {
  if (entrada.fechaVencimiento && (entrada.clase === "Vencimiento" || entrada.clase == null)) return "vencimiento";
  return entrada.fechaInicio ? "inicio" : "sin-fecha";
}

// Sólo si la API lo informa. Una API anterior no manda el flag: no se ofrece.
// requiereVencimiento (seguimiento de cobro): nunca, aunque una API anterior lo informe.
export function puedePosponerAgenda(entrada: Pick<EntradaPosponer, "puedePosponer">, requiereVencimiento = false) {
  return entrada.puedePosponer === true && !requiereVencimiento;
}

export function fechaActualPosponer(entrada: EntradaPosponer) {
  const campo = campoPosponer(entrada);
  return campo === "vencimiento" ? entrada.fechaVencimiento : campo === "inicio" ? entrada.fechaInicio : null;
}

// Nombre de la fecha que se cambia, para el diálogo.
export function nombreFechaPosponer(entrada: EntradaPosponer) {
  return campoPosponer(entrada) === "vencimiento" ? "Fecha límite" : "Fecha";
}

// Primera fecha válida: posterior a la actual y no anterior a hoy (Argentina).
export function fechaMinimaPosponer(entrada: EntradaPosponer, hoy: string) {
  const actual = fechaActualPosponer(entrada);
  const siguiente = actual ? sumarDias(actual, 1) : hoy;
  return siguiente > hoy ? siguiente : hoy;
}

function fechaValida(valor: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(valor) || valor.slice(0, 4) === "0000") return false;
  const fecha = new Date(`${valor}T00:00:00Z`);
  return !Number.isNaN(fecha.getTime()) && fecha.toISOString().slice(0, 10) === valor;
}

// Validación previa (el backend valida igual).
export function validarPosponer(entrada: EntradaPosponer, fecha: string, hoy: string): string | null {
  if (!fecha) return "Elegí la nueva fecha.";
  if (!fechaValida(fecha)) return "Ingresá una fecha válida.";
  const actual = fechaActualPosponer(entrada);
  if (actual && fecha <= actual) return `La nueva fecha tiene que ser posterior a la actual (${fechaDiaMes(actual, hoy)}).`;
  if (fecha < hoy) return "La nueva fecha no puede ser anterior a hoy.";
  if (campoPosponer(entrada) === "inicio" && entrada.fechaVencimiento && fecha > entrada.fechaVencimiento) {
    return "La nueva fecha queda después de la fecha límite. Para cambiar las dos, usá Editar.";
  }
  return null;
}

// Avisos: la vista previa la calcula el servidor (GET /posponer/vista-previa), con el mismo criterio que el guardado:
// se mueven los activos no vistos la misma cantidad de días (misma hora y origen); los vistos no cambian;
// si la entrada no tenía fecha, se crean los predeterminados.
export function textoAvisosPosponer(vista: VistaPreviaPosponerAgendaResponse, fechaActual: string | null): string[] {
  const lineas: string[] = [];
  const dias = fechaActual ? diasEntre(fechaActual, vista.fecha) : null;
  const enDias = dias === null ? "" : ` ${dias === 1 ? "1 día" : `${dias} días`}`;
  if (vista.avisosAMover > 0) lineas.push(`${vista.avisosAMover === 1 ? "Se mueve 1 aviso sin ver" : `Se mueven ${vista.avisosAMover} avisos sin ver`}${enDias}, a la misma hora.`);
  if (vista.avisosACrear > 0) lineas.push(vista.avisosACrear === 1 ? "Se agrega 1 aviso predeterminado de su categoría." : `Se agregan ${vista.avisosACrear} avisos predeterminados de su categoría.`);
  if (vista.avisosAMover === 0 && vista.avisosACrear === 0) lineas.push("No hay avisos sin ver para mover.");
  if (vista.avisosVistosSinCambios > 0) lineas.push(vista.avisosVistosSinCambios === 1 ? "El aviso ya visto no cambia." : `Los ${vista.avisosVistosSinCambios} avisos ya vistos no cambian.`);
  return lineas;
}

// No bloquea: el guardado acepta avisos que quedan en el pasado.
export function advertenciaAvisosPosponer(vista: VistaPreviaPosponerAgendaResponse | undefined): string | null {
  if (!vista || vista.avisosEnElPasado === 0) return null;
  return vista.avisosEnElPasado === 1
    ? "1 aviso queda con fecha pasada: se va a mostrar enseguida como pendiente de ver."
    : `${vista.avisosEnElPasado} avisos quedan con fecha pasada: se van a mostrar enseguida como pendientes de ver.`;
}

// Qué más cambia, en lenguaje simple (los avisos van aparte: textoAvisosPosponer).
export function detallePosponer(entrada: EntradaPosponer, hoy: string): string[] {
  const campo = campoPosponer(entrada);
  const lineas: string[] = [];
  if (campo === "vencimiento" && entrada.fechaInicio && entrada.fechaInicio !== entrada.fechaVencimiento) lineas.push("La fecha de inicio se corre los mismos días.");
  if (campo === "inicio" && entrada.fechaFin && entrada.fechaFin !== entrada.fechaInicio) lineas.push("La fecha de fin se corre los mismos días, así conserva su duración.");
  if (campo === "inicio" && entrada.fechaVencimiento) lineas.push(`La fecha límite (${fechaDiaMes(entrada.fechaVencimiento, hoy)}) no cambia.`);
  lineas.push("Las horas no cambian.");
  return lineas;
}

const MENSAJES_ERROR: Record<string, string> = {
  "Agenda.SeguimientoRetiradoDeCobro": "No se puede posponer: el envío de cobro fue retirado o anulado.",
  "Agenda.PosponerEntradaCerrada": "No se puede posponer: la entrada ya está completada o cancelada.",
  "Agenda.PosponerPosteriorAlVencimiento": "La nueva fecha queda después de la fecha límite. Para cambiar las dos, usá Editar.",
  "Agenda.PosponerFechaFueraDeRango": "Con esa fecha, alguna de las fechas de la entrada queda fuera de rango. Elegí otra.",
  "Agenda.PosponerFechaNoPosterior": "La nueva fecha tiene que ser posterior a la actual.",
  "Agenda.PosponerFechaPasada": "La nueva fecha no puede ser anterior a hoy.",
  "Agenda.PosponerSeguimientoCobro": "Los seguimientos de cobro no se posponen. Para cambiar su fecha, usá Editar.",
  "Agenda.RecordatorioDuplicado": "Con esa fecha, un aviso quedaría a la misma hora que otro ya visto. Elegí otra fecha.",
  "Agenda.PosponerGeneradaPorRegla": "Las entradas generadas por una regla no se posponen. Para cambiar su fecha, usá Editar.",
  "Agenda.NoEncontrada": "La entrada ya no existe.",
};

export function mensajeErrorPosponer(errores: readonly { code: string; message?: string }[] | undefined, mensaje?: string) {
  const conocido = errores?.map(({ code }) => MENSAJES_ERROR[code]).find(Boolean);
  return conocido ?? `No pudimos posponer. ${mensaje || "Probá de nuevo."}`;
}
