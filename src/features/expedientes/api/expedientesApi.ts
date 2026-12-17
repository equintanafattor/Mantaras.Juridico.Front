import { apiRequest } from "@/lib/api/apiClient";

import type {
  ActualizarExpedienteRequest,
  BuscarExpedientesCobroParams,
  BuscarExpedientesParams,
  CrearExpedienteRequest,
  EnvioCobroResponse,
  ExpedienteCobroResponse,
  ExpedienteDetalleResponse,
  ExpedienteResponse,
  PagedResponse,
  CrearCasoConExpedientePrincipalRequest,
  CrearCasoConExpedientePrincipalResponse,
  VincularExpedienteCasoResponse,
} from "../types/types";

export function filtrosExpedientes(params: BuscarExpedientesParams) {
  const query = new URLSearchParams({
    soloActivos: params.soloActivos.toString(),
  });

  if (params.casoId !== undefined) {
    query.set("casoId", params.casoId.toString());
  }

  if (params.juzgadoId !== undefined) {
    query.set("juzgadoId", params.juzgadoId.toString());
  }

  const busqueda = params.busqueda?.trim();

  if (busqueda) {
    query.set("busqueda", busqueda);
  }

  return query;
}

export async function buscarExpedientes(
  params: BuscarExpedientesParams,
  signal?: AbortSignal,
): Promise<PagedResponse<ExpedienteResponse>> {
  const query = filtrosExpedientes(params);
  query.set("page", String(params.page));
  query.set("pageSize", String(params.pageSize));

  return apiRequest<PagedResponse<ExpedienteResponse>>(
    `/api/expedientes?${query.toString()}`,
    {
      method: "GET",
      signal,
    },
  );
}

export function filtrosExpedientesCobro(params: BuscarExpedientesCobroParams) {
  const query = new URLSearchParams({
    soloActivos: params.soloActivos.toString(),
  });

  if (params.seguimientoVencido !== undefined) {
    query.set("seguimientoVencido", params.seguimientoVencido.toString());
  }

  if (params.incluirRetirados) {
    query.set("incluirRetirados", "true");
  }

  const busqueda = params.busqueda?.trim();

  if (busqueda) {
    query.set("busqueda", busqueda);
  }

  return query;
}

export async function buscarExpedientesCobro(
  params: BuscarExpedientesCobroParams,
  signal?: AbortSignal,
): Promise<PagedResponse<ExpedienteCobroResponse>> {
  const query = filtrosExpedientesCobro(params);
  query.set("page", String(params.page));
  query.set("pageSize", String(params.pageSize));

  return apiRequest<PagedResponse<ExpedienteCobroResponse>>(
    `/api/expedientes/cobro?${query.toString()}`,
    {
      method: "GET",
      signal,
    },
  );
}

export async function obtenerExpedientePorId(
  expedienteId: number,
  signal?: AbortSignal,
): Promise<ExpedienteDetalleResponse> {
  return apiRequest<ExpedienteDetalleResponse>(
    `/api/expedientes/${expedienteId}`,
    {
      method: "GET",
      signal,
    },
  );
}

export function quitarDeCobro(expedienteId: number): Promise<EnvioCobroResponse> {
  return apiRequest<EnvioCobroResponse>(`/api/expedientes/${expedienteId}/quitar-de-cobro`, {
    method: "PATCH",
  });
}

export async function crearExpediente(
  request: CrearExpedienteRequest,
): Promise<ExpedienteResponse> {
  return apiRequest<ExpedienteResponse>("/api/expedientes", {
    method: "POST",
    body: request,
  });
}

export async function actualizarExpediente(
  expedienteId: number,
  request: ActualizarExpedienteRequest,
): Promise<ExpedienteResponse> {
  return apiRequest<ExpedienteResponse>(`/api/expedientes/${expedienteId}`, {
    method: "PUT",
    body: request,
  });
}

export async function darDeBajaExpediente(expedienteId: number): Promise<void> {
  await apiRequest<void>(`/api/expedientes/${expedienteId}`, {
    method: "DELETE",
  });
}

export async function restaurarExpediente(expedienteId: number): Promise<void> {
  await apiRequest<void>(`/api/expedientes/${expedienteId}/restaurar`, {
    method: "PATCH",
  });
}

export async function crearCasoConExpedientePrincipal(
  request: CrearCasoConExpedientePrincipalRequest,
): Promise<CrearCasoConExpedientePrincipalResponse> {
  return apiRequest<CrearCasoConExpedientePrincipalResponse>(
    "/api/casos/con-expediente-principal",
    {
      method: "POST",
      body: request,
    },
  );
}

// Agrega sólo este vínculo; no envía la lista completa de administrativos para
// no pisar cambios concurrentes del judicial.
export function vincularExpedienteACaso(
  casoId: number,
  expedienteId: number,
): Promise<VincularExpedienteCasoResponse> {
  return apiRequest<VincularExpedienteCasoResponse>(
    `/api/casos/${casoId}/expedientes/${expedienteId}`,
    { method: "POST" },
  );
}
