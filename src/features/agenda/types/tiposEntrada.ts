import type { ClaseEntradaAgenda } from "./types";

export type TipoEntradaAgendaResponse = {
  clasePredeterminada?: ClaseEntradaAgenda | null;
  tipoEntradaAgendaId: number;
  nombre: string;
  descripcion: string | null;
  color: string | null;
  activo: boolean;
  fechaCreacion: string;
  fechaModificacion: string | null;
};
export type GuardarTipoEntradaAgendaRequest = {
  // null conserva la guardada al editar.
  clasePredeterminada: ClaseEntradaAgenda | null;
  nombre: string;
  descripcion: string | null;
  color: string | null;
};
export type BuscarTiposEntradaAgendaRequest = {
  busqueda?: string;
  soloActivos?: boolean;
  page?: number;
  pageSize?: number;
};
