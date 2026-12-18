// Configuración de exportación de Cobro, separada a propósito.
// Cobro se está rediseñando en otra rama que todavía no está disponible: cuando se integre,
// adaptar solo este archivo. Hasta entonces el servidor no admite selección en Cobro
// (responde 400 Exportacion.SeleccionNoDisponible si se envía `columnas`), así que se
// descarga directo con su archivo fijo de 13 columnas, listadas aquí como referencia.

import type { ConfiguracionExportacion } from "./columnas";

export const EXPORTACION_COBRO: ConfiguracionExportacion = {
  titulo: "Expedientes de cobro",
  seleccionEnServidor: false,
};

export const COLUMNAS_COBRO_ACTUALES = [
  "Clientes",
  "Cliente principal",
  "Carátula",
  "N.º expediente",
  "Documento",
  "Fecha de envío",
  "Vencimiento",
  "Fecha en Agenda (referencia)",
  "Estado del seguimiento",
  "Estado del judicial",
  "Retirado de cobro",
  "Fecha de retiro",
  "Retirado por",
] as const;
