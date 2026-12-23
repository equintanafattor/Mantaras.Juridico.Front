import type { DatosAdministrativos } from "@/features/catalogos/types/types";

import type {
  CasoResponse,
  CrearCasoRequest,
  TipoParticipacionCliente,
} from "@/features/casos/types/types";
import type { EstadoEntradaAgenda } from "@/features/agenda/types/types";
import type { AdvertenciaCalculo } from "@/features/agenda/types/diasInhabiles";
import type {
  EstadoEnvioCobro,
  TipoDiasPlazo,
} from "../lib/plazoCobro";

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
  // Opcionales: un backend anterior a cobro por administrativo no los informa.
  tipoExpedienteAdministrativoId?: number | null;
  tipoExpedienteAdministrativoNombre?: string | null;
  esSentenciaJudicial?: boolean;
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
  // Tiene algún envío de cobro vigente.
  enCobro?: boolean;
  // Compatibilidad: el envío vigente más reciente o, si no hay, el más reciente. Usar enviosCobro.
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
  // Todos los envíos de cobro del judicial, de todos sus administrativos y en todos los estados.
  enviosCobro?: EnvioCobroResponse[];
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
  // Los envíos se registran desde el administrativo de cobro (POST /api/casos/{id}/envios-cobro).
  // El back conserva por un tiempo el registro por PUT solo para el front publicado; acá nunca se manda.
  envioCobro?: null;
};

// Cobro por administrativo (v2).
// Contrato: Mantaras.Juridico.Back/docs/brief-front-cobro-por-administrativo-v2.md.
export type TipoDocumentoCobro = "Cedula" | "Oficio";

export type PlazoEnvioCobroResponse = {
  cantidad: number;
  tipoDias: TipoDiasPlazo;
  descripcion: string;
};

export type EnvioCobroResponse = {
  envioCobroExpedienteId: number;
  casoId: number;
  expedienteId: number;
  tipoDocumento: TipoDocumentoCobro;
  fechaEnvio: string;
  // null: envío anterior a la migración, «Plazo no registrado».
  plazo: PlazoEnvioCobroResponse | null;
  estado: EstadoEnvioCobro;
  agendaGeneracionReglaId: number;
  reglaVencimientoId: number;
  entradaAgendaId: number;
  // Vencimiento guardado en la entrada. null: falta, y el estudio tiene que definirlo.
  fechaVencimiento: string | null;
  // Si fechaVencimiento es null, es una fecha de respaldo de Agenda, sin validar como vencimiento.
  fechaSeguimiento: string;
  estadoSeguimiento: EstadoEntradaAgenda;
  diasParaSeguimiento: number;
  seguimientoVencido: boolean;
  // Se calcula una vez al registrar y no se recalcula si después se importa el año.
  advertencias: AdvertenciaCalculo[];
  fechaRegistro: string;
  usuarioRegistro: string | null;
  retirado: boolean;
  fechaRetiro: string | null;
  usuarioRetiro: string | null;
  anulado: boolean;
  fechaAnulacion: string | null;
  usuarioAnulacion: string | null;
  motivoAnulacion: string | null;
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
  tipoParticipacion?: TipoParticipacionCliente;
};

export type CasoRelacionadoCobroResponse = {
  casoId: number;
  titulo: string;
  tipoExpedienteAdministrativoNombre: string | null;
  esSentenciaJudicial: boolean;
  activo: boolean;
};

export type JudicialCobroResponse = {
  expedienteId: number;
  tipoExpediente: TipoExpediente;
  numeroExpediente: string | null;
  caratula: string;
  juzgadoId: number | null;
  juzgadoNombre: string | null;
  estadoLegal: string | null;
  activo: boolean;
  // false: ya no está vinculado al administrativo, pero tiene envíos suyos.
  vinculado: boolean;
  otrosCasos: CasoRelacionadoCobroResponse[];
  // Solo los de este administrativo; sin incluirHistoricos, solo los vigentes.
  envios: EnvioCobroResponse[];
};

// Una fila del listado de cobro.
export type AdministrativoCobroResponse = {
  casoId: number;
  titulo: string;
  numeroExpedienteAnses: string | null;
  numeroBeneficio: string | null;
  tipoExpedienteAdministrativoId: number | null;
  tipoExpedienteAdministrativoNombre: string | null;
  // false: administrativo de otro tipo, visible solo por sus envíos históricos.
  esSentenciaJudicial: boolean;
  activo: boolean;
  clientes: ClienteExpedienteCobroResponse[];
  // Lo resuelve backend; null si no hay cliente o si hay varios sin un principal inequívoco.
  clientePrincipalId: number | null;
  judiciales: JudicialCobroResponse[];
  proximoVencimiento: string | null;
  tieneVencidos: boolean;
  cantidadEnviosVigentes: number;
};

export type BuscarCobroParams = {
  page: number;
  pageSize: number;
  busqueda?: string;
  soloActivos: boolean;
  seguimientoVencido?: boolean;
  incluirHistoricos: boolean;
};

export type RegistrarEnvioCobroRequest = {
  expedienteId: number;
  tipoDocumento: TipoDocumentoCobro;
  fechaEnvio: string;
  plazoCantidad: number;
  tipoDias: TipoDiasPlazo;
  claveSolicitud: string;
};

export type AnularEnvioCobroRequest = {
  motivo: string | null;
};

export type BorradorClienteCobroResponse = {
  clienteId: number;
  nombreCompleto: string;
  dni: string | null;
  cuil: string | null;
  tipoParticipacion: TipoParticipacionCliente;
  esPrincipal: boolean;
};

export type BorradorAdministrativoCobroResponse = {
  expedienteId: number;
  // Si ya existe, el alta da 409: conviene abrir ese administrativo.
  administrativoCobroExistenteId: number | null;
  tipoExpedienteAdministrativoId: number;
  tipoExpedienteAdministrativoNombre: string;
  titulo: string;
  faseInterna: string;
  numeroExpedienteAnses: string | null;
  numeroBeneficio: string | null;
  tipoBeneficioId: number | null;
  clientes: BorradorClienteCobroResponse[];
};

export type AdministrativoCobroCreadoResponse = {
  casoId: number;
  caso: CasoResponse;
  expediente: ExpedienteDetalleResponse;
};
