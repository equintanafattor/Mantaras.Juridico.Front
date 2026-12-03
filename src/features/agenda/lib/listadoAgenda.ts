import type { BuscarAgendaRequest } from "../types/types";
import type { FiltrosAgenda } from "./filtrosAgenda";

// Vista «Todas»: toda la Agenda, sin el mes del calendario. Sin rango de fechas la API ya
// incluye lo que no tiene fecha y, si no se filtra por estado, también lo completado y cancelado.
// Si el usuario elige fechas, se respeta ese rango y lo que no tiene fecha queda afuera.
// Orden de referencia (vencimiento, fin o inicio; hora; prioridad; id): estable entre páginas,
// el mismo que usa Pendientes; lo que no tiene fecha va al final.
export function rangoListadoTodas(filtros: Pick<FiltrosAgenda, "desde" | "hasta">): Pick<BuscarAgendaRequest, "desde" | "hasta" | "orden"> {
  return {
    ...(filtros.desde ? { desde: filtros.desde } : {}),
    ...(filtros.hasta ? { hasta: filtros.hasta } : {}),
    orden: "Referencia",
  };
}
