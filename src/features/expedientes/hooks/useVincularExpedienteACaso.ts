"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";

import { vincularExpedienteACaso } from "../api/expedientesApi";

type Variables = { casoId: number; expedienteId: number };

// Refresca las dos fichas y los listados que muestran la relación.
export function useVincularExpedienteACaso() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ casoId, expedienteId }: Variables) =>
      vincularExpedienteACaso(casoId, expedienteId),

    onSuccess: async (_, { casoId, expedienteId }) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["casos", "detalle", casoId] }),
        queryClient.invalidateQueries({ queryKey: ["expedientes", "detalle", expedienteId] }),
        queryClient.invalidateQueries({ queryKey: ["casos"] }),
        queryClient.invalidateQueries({ queryKey: ["expedientes"] }),
        queryClient.invalidateQueries({ queryKey: ["clientes"] }),
        queryClient.invalidateQueries({ queryKey: ["cliente"] }),
      ]);
    },
  });
}
