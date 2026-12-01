import type { DiaInhabilResponse, GuardarDiaInhabilRequest, GuardarPeriodoInhabilRequest, ResultadoPeriodoInhabil } from "../types/diasInhabiles";
export type DiaInhabilForm = { fecha: string; descripcion: string };
export function diaInhabilInicial(dia?: DiaInhabilResponse): DiaInhabilForm {
  return { fecha: dia?.fecha ?? "", descripcion: dia?.descripcion ?? "" };
}
function fechaValida(fecha: string) {
  const parsed = new Date(`${fecha}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(fecha) && fecha > "0001-01-01" && Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === fecha;
}
function descripcionValida(valor: string) {
  const descripcion = valor.trim();
  if (!descripcion || descripcion.length > 300) throw new Error("Ingresá una descripción de hasta 300 caracteres.");
  return descripcion;
}
export function requestDiaInhabil(form: DiaInhabilForm): GuardarDiaInhabilRequest {
  const fecha = form.fecha.trim();
  if (!fechaValida(fecha)) throw new Error("Ingresá una fecha válida posterior al 01/01/0001.");
  return { fecha, descripcion: descripcionValida(form.descripcion) };
}

// Mismo máximo que valida el backend, contando las dos puntas.
export const MAX_DIAS_PERIODO = 366;
export type PeriodoInhabilForm = { desde: string; hasta: string; descripcion: string };
// Días corridos con las dos puntas incluidas, calculados en UTC para que el cambio de hora no influya.
// undefined mientras falte una fecha, para no mostrar un error antes de terminar de cargarlas.
export function diasDelPeriodo(desde: string, hasta: string): { dias: number } | { error: string } | undefined {
  if (!desde || !hasta) return undefined;
  if (!fechaValida(desde) || !fechaValida(hasta)) return { error: "Ingresá fechas válidas posteriores al 01/01/0001." };
  if (hasta < desde) return { error: "La fecha Hasta no puede ser anterior a Desde." };
  const dias = (Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86_400_000 + 1;
  if (dias > MAX_DIAS_PERIODO) return { error: `El período tiene ${dias} días y el máximo es ${MAX_DIAS_PERIODO}. Cargalo en partes.` };
  return { dias };
}
export function requestPeriodoInhabil(form: PeriodoInhabilForm): GuardarPeriodoInhabilRequest {
  const fechaDesde = form.desde.trim(), fechaHasta = form.hasta.trim();
  const periodo = diasDelPeriodo(fechaDesde, fechaHasta);
  if (!periodo) throw new Error("Ingresá las fechas Desde y Hasta.");
  if ("error" in periodo) throw new Error(periodo.error);
  return { fechaDesde, fechaHasta, descripcion: descripcionValida(form.descripcion) };
}
export function plural(cantidad: number, singular: string, varios: string) {
  return `${cantidad} ${cantidad === 1 ? singular : varios}`;
}
export function textoPeriodo(desde: string, hasta: string) {
  return desde === hasta ? fechaDiaInhabil(desde) : `${fechaDiaInhabil(desde)} al ${fechaDiaInhabil(hasta)}`;
}
// Sin respuesta, o con un error del servidor, no se sabe si se guardó. Reintentar no duplica:
// lo que ya está cargado se omite.
export function errorPeriodoInhabil(err: unknown): string {
  const reintento = "Podés volver a guardarlo: las fechas que ya estén cargadas no se duplican. Si este intento llegó a guardarse, sus días van a figurar como omitidos.";
  const status = typeof err === "object" && err !== null ? (err as { status?: unknown }).status : undefined;
  if (typeof status !== "number") return `No pudimos confirmar si el período se guardó. ${reintento}`;
  const mensaje = err instanceof Error && err.message ? err.message : "No pudimos guardar el período.";
  return status >= 500 || status === 408 ? `${mensaje} ${reintento}` : mensaje;
}
// Resumen para el panel. Avisa si el filtro de año deja afuera días del período.
export function mensajePeriodoInhabil(r: ResultadoPeriodoInhabil, filtroAnio?: number): string {
  const inactivos = r.omitidosInactivos > 0 ? ` (${plural(r.omitidosInactivos, "inactivo que no se reactivó", "inactivos que no se reactivaron")})` : "";
  const resumen = `${textoPeriodo(r.fechaDesde, r.fechaHasta)}: ${plural(r.agregados, "día agregado", "días agregados")} y ${plural(r.omitidosActivos + r.omitidosInactivos, "omitido", "omitidos")}${inactivos}.`;
  const fuera = filtroAnio !== undefined && [r.fechaDesde, r.fechaHasta].some(fecha => Number(fecha.slice(0, 4)) !== filtroAnio);
  return fuera ? `${resumen} El listado muestra sólo ${filtroAnio}: cambiá el año para ver el resto.` : resumen;
}
export function anioDiasInhabiles(valor: string): number | undefined {
  const texto = valor.trim();
  if (!texto) return undefined;
  if (!/^\d{1,4}$/.test(texto) || Number(texto) < 1 || Number(texto) > 9999) throw new Error("Ingresá un año entre 1 y 9999, o dejalo vacío para consultar todos.");
  return Number(texto);
}
export function fechaDiaInhabil(fecha: string) {
  const [anio, mes, dia] = fecha.split("-");
  return `${dia}/${mes}/${anio}`;
}
