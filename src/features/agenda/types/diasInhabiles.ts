export type OrigenDiaInhabil = "Manual" | "FeriadoNacional";
export type DiaInhabilResponse = {
  diaInhabilId: number;
  fecha: string;
  descripcion: string;
  activo: boolean;
  fechaCreacion: string;
  fechaModificacion: string | null;
  // Opcionales: un backend sin la importación de feriados no los envía.
  origen?: OrigenDiaInhabil;
  // Código de la fuente con la que se importó (p. ej. "argentina.gob.ar" o
  // "argentinadatos.com"). Se conserva aunque hoy se use otro proveedor.
  fuente?: string | null;
  // Nombre (y enlace, si el backend lo informa) de esa misma fuente.
  fuenteNombre?: string | null;
  fuenteUrl?: string | null;
  fechaFuente?: string | null;
  fechaSincronizacion?: string | null;
  modificadoManualmente?: boolean;
};
export type GuardarDiaInhabilRequest = { fecha: string; descripcion: string };

// Carga por período: una fila por día, con las dos puntas incluidas. El backend decide qué
// agrega y qué omite; lo que ya existía no cambia, aunque esté inactivo.
export type GuardarPeriodoInhabilRequest = { fechaDesde: string; fechaHasta: string; descripcion: string };
export type DiaInhabilOmitido = { diaInhabilId: number; fecha: string; descripcion: string; activo: boolean; origen: OrigenDiaInhabil; motivo: "YaExiste" | "Inactivo" };
export type ResultadoPeriodoInhabil = {
  fechaDesde: string;
  fechaHasta: string;
  totalDias: number;
  agregados: number;
  omitidosActivos: number;
  omitidosInactivos: number;
  omitidos: DiaInhabilOmitido[];
};
export type BuscarDiasInhabilesRequest = { anio?: number; soloActivos?: boolean; page?: number; pageSize?: number };

// Importación de feriados nacionales. El backend consulta el proveedor configurado
// (ArgentinaDatos; antes, argentina.gob.ar) y decide cobertura, duplicados y conflictos.
// El navegador nunca consulta al proveedor: sólo muestra y confirma.
export type FuenteFeriados = { codigo: string; nombre: string; url: string };
export type EstadoItemImportacion = "Nuevo" | "Existente" | "Actualizable" | "Conflicto";
export type CategoriaItemImportacion = "FeriadoNacional" | "RequiereRevision";
export type ItemImportacionFeriados = {
  fecha: string;
  descripcion: string;
  categoria: CategoriaItemImportacion;
  estado: EstadoItemImportacion;
  registrosFuente: { nombre: string; tipo: string }[];
  diaInhabilIdExistente: number | null;
  fechaExistente: string | null;
  origenExistente: OrigenDiaInhabil | null;
  descripcionExistente: string | null;
  activoExistente: boolean | null;
  modificadoManualmenteExistente: boolean | null;
  motivo: string | null;
};
export type VistaPreviaImportacionFeriados = {
  anio: number;
  fuente: FuenteFeriados;
  // null si el proveedor no informa fecha de publicación (ArgentinaDatos no la informa).
  fechaPublicacionFuente: string | null;
  consultadoEn: string;
  huella: string;
  calendarioCargado: boolean;
  ultimaSincronizacion: string | null;
  // Fuente de la última importación guardada del año; puede ser el proveedor anterior.
  fuenteUltimaSincronizacion?: FuenteFeriados | null;
  resumen: { nuevos: number; existentes: number; actualizables: number; conflictos: number; requierenRevision: number; omitidos: number; ausentesEnFuente: number };
  items: ItemImportacionFeriados[];
  requierenRevision: ItemImportacionFeriados[];
  omitidos: { fecha: string; descripcion: string; tipo: string; motivo: string }[];
  ausentesEnFuente: DiaInhabilResponse[];
};
export type ConfirmarImportacionFeriadosRequest = { huella: string; fechasRevisionIncluidas: string[] };
export type ResultadoImportacionFeriados = {
  anio: number;
  fuente: FuenteFeriados;
  creados: number;
  actualizados: number;
  existentes: number;
  conflictos: number;
  revisionIncluidos: number;
  sincronizadoEn: string;
  yaAplicada: boolean;
};
export type EstadoImportacionFeriados = {
  anio: number;
  calendarioCargado: boolean;
  fuente: FuenteFeriados | null;
  fechaPublicacionFuente: string | null;
  primeraSincronizacion: string | null;
  ultimaSincronizacion: string | null;
  usuarioSincronizacion: string | null;
  diasInhabilesActivos: number;
  feriadosImportadosActivos: number;
  diasManualesActivos: number;
  // Todas las importaciones confirmadas, de la más reciente a la más antigua, con su fuente original.
  sincronizaciones?: SincronizacionFeriados[];
};
export type SincronizacionFeriados = {
  fuente: FuenteFeriados;
  fechaPublicacionFuente: string | null;
  fechaSincronizacion: string;
  usuarioSincronizacion: string | null;
  creados: number;
  actualizados: number;
  existentes: number;
  conflictos: number;
  revisionIncluidos: number;
};

// Se devuelve al calcular por días hábiles (aplicar regla, envío de cobro).
export type AdvertenciaCalculo = { codigo: string; mensaje: string; anio: number | null };
