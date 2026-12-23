import { apiRequest } from "@/lib/api/apiClient";
import type { CrearCasoRequest } from "@/features/casos/types/types";

import type {
  AdministrativoCobroCreadoResponse,
  AdministrativoCobroResponse,
  AnularEnvioCobroRequest,
  BorradorAdministrativoCobroResponse,
  BuscarCobroParams,
  EnvioCobroResponse,
  PagedResponse,
  RegistrarEnvioCobroRequest,
} from "../types/types";

// Cobro por administrativo (v2).
// Contrato: Mantaras.Juridico.Back/docs/brief-front-cobro-por-administrativo-v2.md.

// Filtros compartidos por el listado y su exportación (sin paginación).
export function filtrosCobro(params: BuscarCobroParams) {
  const query = new URLSearchParams({
    soloActivos: params.soloActivos.toString(),
  });

  if (params.seguimientoVencido !== undefined) {
    query.set("seguimientoVencido", params.seguimientoVencido.toString());
  }

  if (params.incluirHistoricos) {
    query.set("incluirHistoricos", "true");
  }

  const busqueda = params.busqueda?.trim();

  if (busqueda) {
    query.set("busqueda", busqueda);
  }

  return query;
}

export function buscarCobro(
  params: BuscarCobroParams,
  signal?: AbortSignal,
): Promise<PagedResponse<AdministrativoCobroResponse>> {
  const query = filtrosCobro(params);
  query.set("page", String(params.page));
  query.set("pageSize", String(params.pageSize));

  return apiRequest<PagedResponse<AdministrativoCobroResponse>>(`/api/cobro?${query}`, {
    method: "GET",
    signal,
  });
}

export function obtenerBorradorAdministrativoCobro(
  expedienteId: number,
  signal?: AbortSignal,
): Promise<BorradorAdministrativoCobroResponse> {
  return apiRequest<BorradorAdministrativoCobroResponse>(
    `/api/expedientes/${expedienteId}/administrativo-cobro/borrador`,
    { method: "GET", signal },
  );
}

// 409 Cobro.AdministrativoCobroExistente trae el casoId existente (ver casoIdExistente).
export function crearAdministrativoCobro(
  expedienteId: number,
  request: CrearCasoRequest,
): Promise<AdministrativoCobroCreadoResponse> {
  return apiRequest<AdministrativoCobroCreadoResponse>(
    `/api/expedientes/${expedienteId}/administrativo-cobro`,
    { method: "POST", body: request },
  );
}

// Del más reciente al más antiguo, en todos los estados.
export function obtenerEnviosCobroCaso(
  casoId: number,
  signal?: AbortSignal,
): Promise<EnvioCobroResponse[]> {
  return apiRequest<EnvioCobroResponse[]>(`/api/casos/${casoId}/envios-cobro`, {
    method: "GET",
    signal,
  });
}

// 201 si se creó; 200 si es un reintento con la misma claveSolicitud y los mismos datos.
export function registrarEnvioCobro(
  casoId: number,
  request: RegistrarEnvioCobroRequest,
): Promise<EnvioCobroResponse> {
  return apiRequest<EnvioCobroResponse>(`/api/casos/${casoId}/envios-cobro`, {
    method: "POST",
    body: request,
  });
}

// Idempotente: si ya estaba anulado, devuelve la anulación original.
export function anularEnvioCobro(
  envioCobroExpedienteId: number,
  request: AnularEnvioCobroRequest,
): Promise<EnvioCobroResponse> {
  return apiRequest<EnvioCobroResponse>(`/api/envios-cobro/${envioCobroExpedienteId}/anular`, {
    method: "POST",
    body: request,
  });
}
