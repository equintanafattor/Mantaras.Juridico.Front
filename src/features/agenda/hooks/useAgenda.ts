"use client";

import { useQuery, useMutation, skipToken } from "@tanstack/react-query";
import { ApiError } from "@/lib/api/apiClient";
import * as api from "../api/agendaApi";
import type { BuscarAgendaRequest, GuardarEntradaAgendaRequest, CambiarEstadoAgendaRequest, PosponerAgendaRequest } from "../types/types";
import { agendaKeys } from "./agendaKeys";
import { useInvalidarAgenda } from "./useInvalidarAgenda";

export function useAgenda(params: BuscarAgendaRequest = {}, enabled = true) {
  return useQuery({ enabled, queryKey: agendaKeys.listado(params), queryFn: ({ signal }) => api.buscarAgenda(params, signal) });
}
export function useEntradaAgenda(id?: number) {
  return useQuery({ queryKey: agendaKeys.entrada(id), queryFn: id === undefined ? skipToken : ({ signal }) => api.obtenerEntradaAgenda(id, signal) });
}
export function useCrearEntradaAgenda() {
  const onSuccess = useInvalidarAgenda();
  return useMutation({ mutationFn: api.crearEntradaAgenda, onSuccess });
}
export function useCrearVencimientoManual() {
  const onSuccess = useInvalidarAgenda();
  return useMutation({ mutationFn: api.crearVencimientoManual, onSuccess });
}
export function useActualizarEntradaAgenda() {
  const onSuccess = useInvalidarAgenda();
  return useMutation({ mutationFn: ({ id, request }: { id: number; request: GuardarEntradaAgendaRequest }) => api.actualizarEntradaAgenda(id, request), onSuccess });
}
export function useCambiarEstadoAgenda() {
  const invalidar = useInvalidarAgenda();
  return useMutation({
    mutationFn: ({ id, request }: { id: number; request: CambiarEstadoAgendaRequest }) => api.cambiarEstadoAgenda(id, request),
    onSuccess: invalidar,
    onError: error => {
      if (error instanceof ApiError && error.errors.some(({ code }) =>
        code === "Agenda.SeguimientoRetiradoDeCobro" || code === "Agenda.TransicionEstadoInvalida",
      )) {
        return invalidar();
      }
    },
  });
}

// Errores que significan que la entrada cambió en otro lado (retirada de cobro, cerrada): se refresca igual.
const ERRORES_POSPONER_REFRESCAR = ["Agenda.SeguimientoRetiradoDeCobro", "Agenda.PosponerEntradaCerrada", "Agenda.NoEncontrada", "Agenda.PosponerFechaNoPosterior"];
export function usePosponerAgenda() {
  const invalidar = useInvalidarAgenda();
  return useMutation({
    mutationFn: ({ id, request }: { id: number; request: PosponerAgendaRequest }) => api.posponerEntradaAgenda(id, request),
    onSuccess: invalidar,
    onError: error => {
      if (error instanceof ApiError && error.errors.some(({ code }) => ERRORES_POSPONER_REFRESCAR.includes(code))) return invalidar();
    },
  });
}

// Vista previa sin guardar. fecha undefined (inválida localmente): no se pide.
export function useVistaPreviaPosponerAgenda(id: number, fecha: string | undefined) {
  return useQuery({
    queryKey: ["agenda", "posponer-vista-previa", id, fecha],
    queryFn: fecha === undefined ? skipToken : ({ signal }) => api.vistaPreviaPosponerAgenda(id, fecha, signal),
    retry: false, staleTime: 0, gcTime: 0,
  });
}
