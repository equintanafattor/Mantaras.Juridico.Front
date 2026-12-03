import type { DatosAdministrativos } from "@/features/catalogos/types/types";

import type { CrearCasoRequest } from "@/features/casos/types/types";
import type { EstadoEntradaAgenda } from "@/features/agenda/types/types";
import type { AdvertenciaCalculo } from "@/features/agenda/types/diasInhabiles";

export type TipoExpediente =
  | "Principal"
  | "Incidente"
  | "Apelacion"
  | "Ejecucion";

export type ExpedienteRelacionadoResponse = {
  expedienteId: number;
  tipoExpediente: TipoExpediente;
  numeroExpediente: string | null;
  caratula: string;
  activo: boolean;
};

export type CasoExpedienteResponse = {
  casoId: number;
  titulo: string;
  numeroExpedienteAnses: string | null;
  numeroBeneficio: string | null;
  tipoBeneficioId: number | null;
  tipoBeneficioNombre: string | null;
  tipoBeneficioActivo: boolean | null;
  activo: boolean;
};

export type ExpedienteResponse = {
  expedienteId: number;
  casos: CasoExpedienteResponse[];
  // Clientes de todos sus administrativos, sin repetir, y el principal con el mismo
  // criterio que el listado de cobro (null si no hay uno inequívoco). Opcionales:
  // un backend anterior no los informa.
  clientes?: ClienteExpedienteCobroResponse[];
  clientePrincipalId?: number | null;
  expedientePadreId: number | null;
  tipoExpediente: TipoExpediente;
  numeroExpediente: string | null;
  caratula: string;
  juzgadoId: number | null;
  juzgadoNombre: string | null;
  juzgadoActivo: boolean | null;
  fechaInicio: string | null;
  estadoLegal: string | null;
  tipoTramite: string | null;
  // Opcional: un backend sin seguimiento de cobro no informa el campo.
  envioCobro?: EnvioCobroResponse | null;
  fechaCreacion: string;
  fechaModificacion: string | null;
  activo: boolean;
};

// POST /api/casos/{casoId}/expedientes/{expedienteId}: 201 si creó el vínculo,
// 200 si ya existía. Conserva los demás vínculos del judicial.
export type VincularExpedienteCasoResponse = {
  casoId: number;
  expedienteId: number;
  creado: boolean;
  expediente: ExpedienteResponse;
};

export type ExpedienteDetalleResponse = ExpedienteResponse & {
  expedientePadre: ExpedienteRelacionadoResponse | null;
  expedientesDerivados: ExpedienteRelacionadoResponse[];
};

export type PagedResponse<T> = {
  items: T[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  hasPreviousPage: boolean;
  hasNextPage: boolean;
};

export type BuscarExpedientesParams = {
  page: number;
  pageSize: number;
  casoId?: number;
  juzgadoId?: number;
  busqueda?: string;
  soloActivos: boolean;
};

export type CrearExpedienteRequest = {
  casoIds: number[];
  expedientePadreId: number | null;
  tipoExpediente: TipoExpediente;
  numeroExpediente: string | null;
  caratula: string;
  juzgadoId: number | null;
  fechaInicio: string | null;
  estadoLegal: string | null;
  tipoTramite: string | null;
};

export type CrearExpedientePrincipalRequest = Omit<
  CrearExpedienteRequest,
  "casoIds" | "expedientePadreId" | "tipoExpediente"
>;

export type CrearCasoConExpedientePrincipalRequest = {
  caso: CrearCasoRequest;
  expediente: CrearExpedientePrincipalRequest;
};

export type CrearCasoConExpedientePrincipalResponse = DatosAdministrativos & {
  casoId: number;
  expedienteId: number;
  tituloCaso: string;
  numeroExpediente: string | null;
  caratula: string;
  fechaCreacion: string;
};

export type ActualizarExpedienteRequest = CrearExpedienteRequest & {
  // null u omitido no modifica el envío registrado.
  envioCobro?: RegistrarEnvioCobroRequest | null;
};

// Seguimiento de cobro. Contratos propuestos por backend en
// feat/agenda-entregable-2 (docs/brief-seguimiento-cobro-judicial.md),
// pendientes de confirmación.
export type TipoDocumentoCobro = "Cedula" | "Oficio";

export type RegistrarEnvioCobroRequest = {
  tipoDocumento: TipoDocumentoCobro;
  fechaEnvio: string;
};

export type EnvioCobroResponse = {
  envioCobroExpedienteId: number;
  tipoDocumento: TipoDocumentoCobro;
  fechaEnvio: string;
  agendaGeneracionReglaId: number;
  reglaVencimientoId: number;
  entradaAgendaId: number;
  // Vencimiento guardado en la entrada. null: falta, y el estudio tiene que definirlo.
  // Ausente sólo en una API anterior, que nunca devuelve una fecha de respaldo.
  fechaVencimiento?: string | null;
  // Si fechaVencimiento es null, es una fecha de respaldo de Agenda, sin validar como vencimiento.
  // diasParaSeguimiento, seguimientoVencido, el orden y los filtros también la usan.
  fechaSeguimiento: string;
  estadoSeguimiento: EstadoEntradaAgenda;
  diasParaSeguimiento: number;
  seguimientoVencido: boolean;
  fechaRegistro: string;
  usuarioRegistro: string | null;
  retirado?: boolean;
  fechaRetiro?: string | null;
  usuarioRetiro?: string | null;
  // Se calcula una vez al registrar y no se recalcula si después se importa el año.
  advertencias?: AdvertenciaCalculo[];
};

export type ClienteExpedienteCobroResponse = {
  clienteId: number;
  nombre: string;
  apellido: string;
  nombreCompleto: string;
  dni: string | null;
  cuil: string | null;
  activo: boolean;
  esPrincipal: boolean;
};

export type ExpedienteCobroResponse = {
  expedienteId: number;
  clientes: ClienteExpedienteCobroResponse[];
  // Lo resuelve backend; null si no hay cliente o si hay varios sin un principal inequívoco.
  clientePrincipalId: number | null;
  casos: CasoExpedienteResponse[];
  tipoExpediente: TipoExpediente;
  numeroExpediente: string | null;
  caratula: string;
  juzgadoId: number | null;
  juzgadoNombre: string | null;
  juzgadoActivo: boolean | null;
  estadoLegal: string | null;
  activo: boolean;
  envioCobro: EnvioCobroResponse;
};

export type BuscarExpedientesCobroParams = {
  page: number;
  pageSize: number;
  busqueda?: string;
  soloActivos: boolean;
  seguimientoVencido?: boolean;
  incluirRetirados: boolean;
};
