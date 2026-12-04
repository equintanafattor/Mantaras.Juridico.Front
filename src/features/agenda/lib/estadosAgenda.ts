import type { EstadoEntradaAgenda, RelacionAgendaResponse } from "../types/types";

// Nombre fiel de cada estado de la API. Sólo para auditoría o historial: muestra el estado tal como se guardó.
export const NOMBRES_ESTADO_AGENDA: Record<EstadoEntradaAgenda, string> = {
  Pendiente: "Pendiente", EnCurso: "En curso", Pospuesta: "Pospuesta", Completada: "Completada", Cancelada: "Cancelada",
};

// Lo que ve la persona: una entrada está pendiente, completada o cancelada.
// EnCurso y Pospuesta (datos anteriores o históricos) se presentan como Pendiente.
export type EstadoVisibleAgenda = "Pendiente" | "Completada" | "Cancelada";
export function estadoVisibleAgenda(estado: EstadoEntradaAgenda): EstadoVisibleAgenda {
  return estado === "Completada" || estado === "Cancelada" ? estado : "Pendiente";
}
export function nombreEstadoAgenda(estado: EstadoEntradaAgenda) {
  return estadoVisibleAgenda(estado);
}

export type AccionEstadoAgenda = { estado: EstadoEntradaAgenda; label: string };

// Acciones de estado que se ofrecen, siempre dentro de transicionesPermitidas (API).
// - Abierta: Completar (principal) y Cancelar. No se ofrece Iniciar, En curso ni Pospuesta como estado de trabajo:
//   posponer es mover la fecha (operación propia, ver posponerAgenda).
// - Cerrada: Reabrir, sólo si la API lo permite (un seguimiento retirado de cobro no lo permite).
export function accionesEstadoAgenda(actual: EstadoEntradaAgenda, permitidas: readonly EstadoEntradaAgenda[]): { principal?: AccionEstadoAgenda; cancelar?: AccionEstadoAgenda } {
  const puede = (estado: EstadoEntradaAgenda) => estado !== actual && permitidas.includes(estado);
  if (estadoVisibleAgenda(actual) === "Pendiente") {
    return {
      principal: puede("Completada") ? { estado: "Completada", label: "Completar" } : undefined,
      cancelar: puede("Cancelada") ? { estado: "Cancelada", label: "Cancelar (ya no corresponde)" } : undefined,
    };
  }
  return { principal: puede("Pendiente") ? { estado: "Pendiente", label: "Reabrir" } : undefined };
}

// "Deshacer" después de completar: sólo si la API permite volver a abrirla.
export function puedeReabrirAgenda(permitidas: readonly EstadoEntradaAgenda[] | undefined) {
  return permitidas?.includes("Pendiente") ?? false;
}

export function relacionesDetalleAgenda(ids: number[], conocidas: RelacionAgendaResponse[]): RelacionAgendaResponse[] {
  const porId = new Map(conocidas.map(item => [item.id, item]));
  return ids.map(id => porId.get(id) ?? { id, nombre: `ID ${id}`, referencia: null });
}
export function mostrarFechaAuditoriaAgenda(fecha: string) {
  const valor = new Date(fecha);
  if (Number.isNaN(valor.getTime())) return "Fecha no disponible";
  return new Intl.DateTimeFormat("es-AR", { timeZone: "America/Argentina/Buenos_Aires", dateStyle: "short", timeStyle: "short", hourCycle: "h23" }).format(valor);
}
