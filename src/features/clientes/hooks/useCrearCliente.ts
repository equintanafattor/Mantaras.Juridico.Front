"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";

import { crearCliente } from "../api/clientesApi";
import type { CrearClienteRequest } from "../types/types";

export function useCrearCliente() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (request: CrearClienteRequest) => crearCliente(request),
    onSuccess: () => {
      // Sin await: el cliente creado se entrega apenas responde el POST, aunque
      // el refresco de búsquedas tarde (si no, bloquearía el administrativo).
      // El panel muestra la cantidad de clientes activos.
      void queryClient.invalidateQueries({ queryKey: ["clientes"] });
      void queryClient.invalidateQueries({ queryKey: ["panel"] });
    },
  });
}
