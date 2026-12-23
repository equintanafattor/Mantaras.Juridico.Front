"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useInvalidarAgenda } from "@/features/agenda/hooks/useInvalidarAgenda";
import { invalidarConsultas } from "@/features/agenda/lib/invalidarConsultas";
import type { CrearCasoRequest } from "@/features/casos/types/types";

import {
  anularEnvioCobro,
  buscarCobro,
  crearAdministrativoCobro,
  obtenerBorradorAdministrativoCobro,
  obtenerEnviosCobroCaso,
  registrarEnvioCobro,
} from "../api/cobroApi";
import type {
  AnularEnvioCobroRequest,
  BuscarCobroParams,
  RegistrarEnvioCobroRequest,
} from "../types/types";

export const cobroKeys = {
  all: ["cobro"] as const,
  listado: (params: BuscarCobroParams) =>
    [
      "cobro",
      "listado",
      params.page,
      params.pageSize,
      params.busqueda,
      params.soloActivos,
      params.seguimientoVencido,
      params.incluirHistoricos,
    ] as const,
  // Bajo "casos" para que se refresque al guardar o dar de baja el administrativo.
  enviosCaso: (casoId: number) => ["casos", "envios-cobro", casoId] as const,
  borrador: (expedienteId: number) => ["expedientes", "administrativo-cobro-borrador", expedienteId] as const,
};

export function useCobro(params: BuscarCobroParams) {
  return useQuery({
    queryKey: cobroKeys.listado(params),
    queryFn: ({ signal }) => buscarCobro(params, signal),
    placeholderData: (previousData) => previousData,
  });
}

export function useEnviosCobroCaso(casoId: number, enabled = true) {
  return useQuery({
    queryKey: cobroKeys.enviosCaso(casoId),
    queryFn: ({ signal }) => obtenerEnviosCobroCaso(casoId, signal),
    enabled,
  });
}

export function useBorradorAdministrativoCobro(expedienteId: number) {
  return useQuery({
    queryKey: cobroKeys.borrador(expedienteId),
    queryFn: ({ signal }) => obtenerBorradorAdministrativoCobro(expedienteId, signal),
    // Siempre fresco: refleja los clientes y administrativos actuales del judicial.
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
}

/** Refresca todo lo que muestra cobro: listado, judiciales, administrativos, Agenda, avisos y panel. */
function useInvalidarCobro() {
  const queryClient = useQueryClient();
  const invalidarAgenda = useInvalidarAgenda();

  return () =>
    Promise.all([
      invalidarAgenda(),
      invalidarConsultas(queryClient, [["cobro"], ["expedientes"], ["casos"], ["clientes"]]),
    ]);
}

export function useCrearAdministrativoCobro(expedienteId: number) {
  const invalidar = useInvalidarCobro();

  return useMutation({
    mutationFn: (request: CrearCasoRequest) => crearAdministrativoCobro(expedienteId, request),
    retry: false,
    onSettled: invalidar,
  });
}

export function useRegistrarEnvioCobro() {
  const invalidar = useInvalidarCobro();

  return useMutation({
    mutationFn: ({ casoId, request }: { casoId: number; request: RegistrarEnvioCobroRequest }) =>
      registrarEnvioCobro(casoId, request),
    retry: false,
    onSettled: invalidar,
  });
}

export function useAnularEnvioCobro() {
  const invalidar = useInvalidarCobro();

  return useMutation({
    mutationFn: ({ envioCobroExpedienteId, request }: {
      envioCobroExpedienteId: number;
      request: AnularEnvioCobroRequest;
    }) => anularEnvioCobro(envioCobroExpedienteId, request),
    retry: false,
    onSettled: invalidar,
  });
}
