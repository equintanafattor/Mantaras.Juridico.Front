import type { QueryClient, QueryKey } from "@tanstack/react-query";

/**
 * Invalida las claves después de guardar, sin aceptar respuestas pedidas antes del guardado.
 *
 * invalidateQueries sólo reemplaza una consulta en curso si ya tiene datos. Si es la primera carga
 * (también una búsqueda nueva, aunque placeholderData muestre la lista anterior), reutiliza ese pedido:
 * puede haberse leído antes de guardar, y su respuesta quedaría como actualizada. Por eso se cancela antes.
 *
 * Cancelar e invalidar van en el mismo paso, sin await: entre ambos la consulta queda inactiva y sin datos,
 * y una pantalla que depende de isLoading se vería vacía. Las pausadas sin conexión no se tocan:
 * al volver hacen un pedido nuevo.
 */
export async function invalidarConsultas(queryClient: QueryClient, claves: readonly QueryKey[]): Promise<void> {
  for (const queryKey of claves) {
    void queryClient.cancelQueries({ queryKey, fetchStatus: "fetching", predicate: (query) => query.state.data === undefined });
  }
  await Promise.all(claves.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
}
