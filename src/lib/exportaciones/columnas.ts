// Selección de columnas de la exportación Excel.
// Contrato: Mantaras.Juridico.Back/docs/brief-front-excel-columnas.md.
// El catálogo (claves, encabezados, orden) lo entrega el servidor en GET .../exportar/columnas;
// el frontend no lo duplica. Cobro tiene su configuración aparte (columnasCobro.ts), con el mismo mecanismo.

export type ColumnaCatalogo = {
  clave: string;
  encabezado: string;
  predeterminada: boolean;
};

export type ConfiguracionExportacion = {
  titulo: string;
  // true solo si el servidor admite `columnas` y responde X-Exportacion-Columnas.
  seleccionEnServidor: boolean;
  // Aclaración opcional sobre qué representa cada fila del archivo.
  nota?: string;
};

export const ENCABEZADO_COLUMNAS = "X-Exportacion-Columnas";

export const EXPORTACION_CLIENTES: ConfiguracionExportacion = {
  titulo: "Clientes",
  seleccionEnServidor: true,
};

export const EXPORTACION_ADMINISTRATIVOS: ConfiguracionExportacion = {
  titulo: "Expedientes administrativos",
  seleccionEnServidor: true,
};

export const EXPORTACION_JUDICIALES: ConfiguracionExportacion = {
  titulo: "Expedientes judiciales",
  seleccionEnServidor: true,
};

export function seleccionInicial(catalogo: readonly ColumnaCatalogo[]): string[] {
  return catalogo.map((columna) => columna.clave);
}

// Devuelve la selección en el orden del catálogo, que es el orden del archivo.
export function alternarColumna(
  catalogo: readonly ColumnaCatalogo[],
  seleccion: readonly string[],
  clave: string,
  marcada: boolean,
): string[] {
  const elegidas = new Set(seleccion);
  if (marcada) elegidas.add(clave);
  else elegidas.delete(clave);
  return catalogo.map((c) => c.clave).filter((c) => elegidas.has(c));
}

export function errorSeleccion(seleccion: readonly string[]): string | undefined {
  return seleccion.length === 0 ? "Elegí al menos una columna para descargar." : undefined;
}

// Agrega la selección (clave repetida) a los filtros vigentes sin modificarlos.
export function consultaExportacion(
  filtros: URLSearchParams,
  seleccion: readonly string[],
): URLSearchParams {
  const consulta = new URLSearchParams(filtros);
  consulta.delete("columnas");
  for (const clave of seleccion) consulta.append("columnas", clave);
  return consulta;
}

// Compara el encabezado de confirmación con lo pedido. Sin encabezado, el servidor no aplicó
// la selección (versión anterior): el archivo no se entrega como si la hubiera respetado.
export function errorColumnasAplicadas(
  encabezado: string | null,
  seleccion: readonly string[],
): string | undefined {
  if (encabezado === null) {
    return "El servidor no confirmó las columnas elegidas. No se descargó el archivo.";
  }
  const aplicadas = encabezado.split(",").map((clave) => clave.trim()).filter(Boolean);
  if (aplicadas.length !== seleccion.length || aplicadas.some((clave, i) => clave !== seleccion[i])) {
    return "El archivo no trae exactamente las columnas elegidas. No se descargó.";
  }
  return undefined;
}

export function esCatalogoValido(valor: unknown): valor is ColumnaCatalogo[] {
  return Array.isArray(valor) && valor.length > 0 && valor.every((c) =>
    typeof c === "object" && c !== null &&
    typeof (c as ColumnaCatalogo).clave === "string" && (c as ColumnaCatalogo).clave !== "" &&
    typeof (c as ColumnaCatalogo).encabezado === "string" &&
    typeof (c as ColumnaCatalogo).predeterminada === "boolean");
}
