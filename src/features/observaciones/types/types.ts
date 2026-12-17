import type { AdvertenciaCalculo } from "@/features/agenda/types/diasInhabiles";
import type { CrearRecordatorioAgendaRequest } from "@/features/agenda/types/types";

export type VistaSeguimiento = {
  entradaAgendaId: number | null;
  fechaCalculada: string;
  avisosAutomaticos: number;
  avisoManualCreado: boolean;
  advertencias: AdvertenciaCalculo[];
  advertenciasFechas: string[];
};

export type EntidadObservacion = "clientes" | "casos" | "expedientes";

export type ObservacionResponse = {
  seguimiento?: VistaSeguimiento;
  observacionId: number;
  texto: string;
  fechaMovimiento: string | null;
  fechaCreacion: string;
  usuarioCreacion: string;
};

export type CrearObservacionRequest = {
  seguimiento?: DatosSeguimiento & { claveIdempotencia: string; fechaConfirmada: string };
  texto: string;
  fechaMovimiento?: string | null;
};

export type DatosSeguimiento = {
  tipoEntradaAgendaId: number;
  titulo: string;
  aviso?: CrearRecordatorioAgendaRequest;
} & ({ fechaExacta: string } | { fechaBase: string; diasHabiles: number });
