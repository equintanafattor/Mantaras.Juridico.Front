"use client";

import { useQueryClient } from "@tanstack/react-query";
import { invalidarConsultas } from "../lib/invalidarConsultas";
import { agendaKeys } from "./agendaKeys";

export function useInvalidarAgenda() {
  const queryClient = useQueryClient();
  return () => invalidarConsultas(queryClient, [
    agendaKeys.all,
    ["panel"],
    // El seguimiento de cobro es una entrada de agenda: su estado se ve en el judicial,
    // en el listado de cobro y en los envíos del administrativo.
    ["expedientes"],
    ["cobro"],
    ["casos", "envios-cobro"],
  ]);
}
