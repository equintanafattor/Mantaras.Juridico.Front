import type { DestinoClienteCobro } from "./clienteCobro";
import type { ClienteExpedienteCobroResponse, ExpedienteResponse } from "../types/types";

export type LineaSelector = { etiqueta: string; valor: string };

function nombre(cliente: ClienteExpedienteCobroResponse, conDocumento = false) {
  const documento = conDocumento ? cliente.dni ? `DNI ${cliente.dni}` : cliente.cuil ? `CUIL ${cliente.cuil}` : null : null;
  return `${cliente.nombreCompleto}${documento ? ` (${documento})` : ""}${cliente.activo ? "" : " · inactivo"}`;
}

// Cliente del judicial como dato secundario del selector. El principal lo decide
// backend (destinoClienteCobro): si no hay uno inequívoco se listan todos sin
// elegir ninguno. null: la API no informó clientes y no se muestra la línea.
export function describirClientes(destino: DestinoClienteCobro | null): LineaSelector | null {
  if (!destino) return null;
  if (destino.tipo === "sin-cliente") return { etiqueta: "Cliente", valor: "Sin cliente asociado" };
  if (destino.tipo === "varios") return { etiqueta: `${destino.clientes.length} clientes, sin principal único`, valor: destino.clientes.map(c => nombre(c)).join(" · ") };
  const { cliente, otros } = destino;
  const resto = otros.length === 0 ? "" : otros.length <= 2 ? ` · también ${otros.map(c => nombre(c)).join(" y ")}` : ` · y ${otros.length} clientes más`;
  return { etiqueta: "Cliente", valor: `${nombre(cliente, true)}${resto}` };
}

export function describirAdministrativos(expediente: Pick<ExpedienteResponse, "casos">): LineaSelector {
  if (expediente.casos.length === 0) return { etiqueta: "Administrativo", valor: "Sin administrativo vinculado" };
  return { etiqueta: expediente.casos.length === 1 ? "Administrativo" : "Administrativos", valor: expediente.casos.map(c => c.titulo).join(" · ") };
}

export function estaVinculado(expediente: ExpedienteResponse, casoId: number, vinculadosIds: readonly number[]) {
  return vinculadosIds.includes(expediente.expedienteId) || expediente.casos.some(c => c.casoId === casoId);
}
