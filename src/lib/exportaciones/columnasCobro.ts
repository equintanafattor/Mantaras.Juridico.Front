// Configuración de exportación de Cobro (por administrativo).
// Contrato: Mantaras.Juridico.Back/docs/brief-front-cobro-por-administrativo-v2.md.
// Una fila por envío, y una fila con las columnas del envío vacías por cada administrativo sin
// envíos visibles. Admite selección de columnas como los demás listados: el catálogo (claves,
// encabezados, orden y predeterminadas) lo entrega GET /api/cobro/exportar/columnas.

import type { ConfiguracionExportacion } from "./columnas";

export const EXPORTACION_COBRO: ConfiguracionExportacion = {
  titulo: "Expedientes de cobro",
  seleccionEnServidor: true,
  // El listado agrupa por administrativo; el archivo no.
  nota:
    "El archivo tiene una fila por envío. Un administrativo sin envíos visibles sale en una fila con las columnas del envío vacías.",
};
