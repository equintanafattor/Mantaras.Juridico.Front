// Cobro por administrativo (v2): reglas de presentación que no dependen de React.
// Contrato: Mantaras.Juridico.Back/docs/brief-front-cobro-por-administrativo-v2.md.

import type { CasoFormState } from "../../casos/lib/casoForm";

import type {
  AdministrativoCobroResponse,
  BorradorAdministrativoCobroResponse,
  CasoExpedienteResponse,
} from "../types/types";

export const CODIGO_ADMINISTRATIVO_COBRO_EXISTENTE = "Cobro.AdministrativoCobroExistente";

/** casoId del 409 «ya existe un administrativo de cobro»; null para cualquier otro error. */
export function casoIdExistente(error: unknown): number | null {
  if (!error || typeof error !== "object") return null;
  const { status, cuerpo } = error as { status?: unknown; cuerpo?: unknown };
  if (status !== 409 || !cuerpo || typeof cuerpo !== "object") return null;
  const casoId = (cuerpo as { casoId?: unknown }).casoId;
  return typeof casoId === "number" && Number.isSafeInteger(casoId) && casoId > 0 ? casoId : null;
}

/**
 * Formulario editable a partir del borrador del backend.
 * El tipo queda fijo en SENTENCIA JUDICIAL (el backend rechaza otro). La fase llega vacía:
 * la elige el usuario. Si no hay principal inequívoco, ninguno viene marcado y el
 * formulario no es válido hasta que el usuario elija uno.
 */
export function formDesdeBorrador(borrador: BorradorAdministrativoCobroResponse): CasoFormState {
  const tipo = {
    id: borrador.tipoExpedienteAdministrativoId,
    nombre: borrador.tipoExpedienteAdministrativoNombre,
    activo: true,
  };
  // El borrador solo trae el id del beneficio; el selector resuelve el nombre del catálogo.
  const beneficio = borrador.tipoBeneficioId == null
    ? null
    : { id: borrador.tipoBeneficioId, nombre: `Beneficio #${borrador.tipoBeneficioId}`, activo: true };

  return {
    titulo: borrador.titulo ?? "",
    faseInterna: borrador.faseInterna ?? "",
    tipoTramite: "",
    numeroExpedienteAnses: borrador.numeroExpedienteAnses ?? "",
    numeroBeneficio: borrador.numeroBeneficio ?? "",
    tipoBeneficio: beneficio,
    tipoBeneficioOriginal: null,
    tipoAdministrativo: tipo,
    tipoAdministrativoOriginal: tipo,
    clientes: borrador.clientes.map((cliente) => ({
      clienteId: cliente.clienteId,
      nombreCompleto: cliente.nombreCompleto,
      dni: cliente.dni,
      cuil: cliente.cuil,
      tipoParticipacion: cliente.tipoParticipacion,
      esPrincipal: cliente.esPrincipal,
    })),
  };
}

/** Los administrativos SENTENCIA JUDICIAL vinculados al judicial: los únicos que admiten envíos nuevos. */
export function administrativosDeCobro(casos: readonly CasoExpedienteResponse[]) {
  return casos.filter((caso) => caso.esSentenciaJudicial === true);
}

/** Para registrar un envío: SENTENCIA JUDICIAL y activo. */
export function administrativosParaEnvio(casos: readonly CasoExpedienteResponse[]) {
  return administrativosDeCobro(casos).filter((caso) => caso.activo);
}

/** Se ofrece crear el administrativo de cobro si el judicial no tiene ninguno activo. */
export function puedeCrearAdministrativoCobro(expediente: {
  activo: boolean;
  casos: readonly CasoExpedienteResponse[];
}) {
  return expediente.activo && !administrativosDeCobro(expediente.casos).some((caso) => caso.activo);
}

/** Resumen corto de la fila: «Sin judicial», «Sin envíos», «2 envíos vigentes», «Solo historial». */
export function resumenFilaCobro(
  fila: Pick<AdministrativoCobroResponse, "judiciales" | "cantidadEnviosVigentes">,
) {
  if (fila.judiciales.length === 0) return "Sin judicial vinculado";
  const vigentes = fila.cantidadEnviosVigentes;
  if (vigentes === 1) return "1 envío vigente";
  if (vigentes > 1) return `${vigentes} envíos vigentes`;
  const hayEnvios = fila.judiciales.some((judicial) => judicial.envios.length > 0);
  return hayEnvios ? "Sin envíos vigentes (solo historial)" : "Sin envíos registrados";
}
