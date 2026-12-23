import type { DatosAdministrativos } from "@/features/catalogos/types/types";

export type FaseCaso = string;

export type TipoParticipacionCliente =
  | "Titular"
  | "Conyuge"
  | "Continuador"
  | "Heredero"
  | "Otro";

export type TipoExpediente =
  | "Principal"
  | "Incidente"
  | "Apelacion"
  | "Ejecucion";

export type CasoClienteResponse = {
  clienteId: number;
  nombre: string;
  apellido: string;
  nombreCompleto: string;
  dni: string | null;
  cuil: string | null;
  tipoParticipacion: TipoParticipacionCliente;
  esPrincipal: boolean;
};

export type ExpedienteCasoDetalleResponse = {
  expedienteId: number;
  tipoExpediente: TipoExpediente;
  expedientePadreId: number | null;
  numeroExpediente: string | null;
  caratula: string;
  juzgadoId: number | null;
  juzgadoNombre: string | null;
  juzgadoActivo: boolean | null;
  fechaInicio: string | null;
  estadoLegal: string | null;
  activo: boolean;
};

export type CasoResponse = DatosAdministrativos & {
  casoId: number;
  titulo: string;
  faseInterna: FaseCaso;
  tipoTramite: string | null;
  clientes: CasoClienteResponse[];
  // Administrativo de cobro (tipo SENTENCIA JUDICIAL, por código). Opcional: un backend
  // que no lo informa no permite registrar envíos desde la ficha.
  esSentenciaJudicial?: boolean;
  fechaCreacion: string;
  fechaModificacion: string | null;
  activo: boolean;
};

export type CasoDetalleResponse = CasoResponse & {
  expedientes: ExpedienteCasoDetalleResponse[];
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

export type BuscarCasosParams = {
  page: number;
  pageSize: number;
  busqueda?: string;
  faseInterna?: FaseCaso;
  soloActivos: boolean;
};

export type CasoClienteRequest = {
  clienteId: number;
  tipoParticipacion: TipoParticipacionCliente;
  esPrincipal: boolean;
};

export type CrearCasoRequest = {
  numeroExpedienteAnses: string | null;
  numeroBeneficio: string | null;
  tipoBeneficioId: number | null;
  tipoExpedienteAdministrativoId: number | null;
  titulo: string;
  faseInterna: FaseCaso;
  tipoTramite: string | null;
  clientes: CasoClienteRequest[];
};

export type ActualizarCasoRequest = CrearCasoRequest;


