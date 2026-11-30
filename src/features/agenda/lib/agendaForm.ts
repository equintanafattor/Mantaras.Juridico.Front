import type { ClaseEntradaAgenda, OpcionTipoEntradaAgendaResponse, ResumenEntradaAgenda, EntradaAgendaResponse, GuardarEntradaAgendaRequest, PrioridadAgenda } from "../types/types";
import type { ContextoAgenda } from "./agendaContexto";
import type { SeleccionAgenda } from "./filtrosAgenda";

// Vencimiento se crea con el endpoint de vencimientos.
export type ClaseAgenda = "evento" | "tarea" | "vencimiento";
export const CLASE_API: Record<ClaseAgenda, ClaseEntradaAgenda> = { tarea: "Tarea", evento: "Cita", vencimiento: "Vencimiento" };
const CLASE_DESDE_API: Record<ClaseEntradaAgenda, ClaseAgenda> = { Tarea: "tarea", Cita: "evento", Vencimiento: "vencimiento" };
export type AgendaForm = {
  clase: ClaseAgenda;
  // Edición: tipo con el que se abrió sin que la API lo informara así. Mientras no se cambie, no se envía.
  claseDeducida: ClaseAgenda | null;
  // Se eligió «Sin fecha». Un campo de fecha vacío no equivale a esto: es un dato que falta. Sólo vale en una tarea.
  sinFecha: boolean;
  // La fecha principal la eligió la persona o vino del calendario: se lleva al cambiar de tipo.
  fechaElegida: boolean;
  // Vencimiento nuevo: nadie tocó el inicio, así que vale el predeterminado (hoy, o el vencimiento si es anterior).
  inicioAutomatico: boolean;
  recurrenciaFrecuencia: "" | "Diaria" | "Semanal" | "Mensual" | "Anual"; recurrenciaIntervalo: number; recurrenciaCantidad: number;
  tipoEntradaAgendaId: number | null; titulo: string; descripcion: string; prioridad: PrioridadAgenda;
  fechaInicio: string; horaInicio: string; fechaFin: string; horaFin: string; fechaVencimiento: string; horaVencimiento: string;
  clientes: SeleccionAgenda[]; casos: SeleccionAgenda[]; expedientes: SeleccionAgenda[]; responsableIds: number[];
};
export type RelacionesAgenda = Pick<AgendaForm, "clientes" | "casos" | "expedientes">;

export function fechaHoyAgenda(fecha = new Date()) {
  const partes = new Intl.DateTimeFormat("en", { timeZone: "America/Argentina/Buenos_Aires", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(fecha);
  return `${partes.find(p => p.type === "year")!.value}-${partes.find(p => p.type === "month")!.value}-${partes.find(p => p.type === "day")!.value}`;
}
export function agendaFormInicial(contexto?: ContextoAgenda, fecha?: string, relaciones?: RelacionesAgenda): AgendaForm {
  const combinar = (tipo: ContextoAgenda["tipo"], items: SeleccionAgenda[] = []) =>
    contexto?.tipo === tipo && !items.some(item => item.id === contexto.id) ? [{ id: contexto.id, nombre: contexto.nombre }, ...items] : items;
  return {
    clase: "tarea", claseDeducida: null, sinFecha: false, fechaElegida: fecha !== undefined, inicioAutomatico: false,
    tipoEntradaAgendaId: null, titulo: "", descripcion: "", prioridad: "Normal",
    fechaInicio: fecha ?? fechaHoyAgenda(), horaInicio: "", fechaFin: "", horaFin: "", fechaVencimiento: "", horaVencimiento: "",
    recurrenciaFrecuencia: "", recurrenciaIntervalo: 1, recurrenciaCantidad: 2,
    clientes: combinar("cliente", relaciones?.clientes), casos: combinar("caso", relaciones?.casos), expedientes: combinar("expediente", relaciones?.expedientes), responsableIds: [],
  };
}

const CATEGORIA_DE_CLASE: Record<ClaseAgenda, RegExp> = { tarea: /tarea/i, evento: /audiencia|reuni|turno|llamad/i, vencimiento: /venc|plazo/i };

type CategoriaAgenda = Pick<OpcionTipoEntradaAgendaResponse, "nombre" | "clasePredeterminada">;
/** Manda la clase predeterminada de la categoría; si no tiene, se reconoce por el nombre. */
export function categoriaCorresponde(clase: ClaseAgenda, categoria: CategoriaAgenda) {
  return categoria.clasePredeterminada ? categoria.clasePredeterminada === CLASE_API[clase] : CATEGORIA_DE_CLASE[clase].test(categoria.nombre);
}
export function categoriaSugerida(clase: ClaseAgenda, tipos: OpcionTipoEntradaAgendaResponse[] | undefined): OpcionTipoEntradaAgendaResponse | null {
  const candidatas = tipos?.filter(item => item.activo && categoriaCorresponde(clase, item)) ?? [];
  return candidatas.find(item => item.clasePredeterminada) ?? candidatas[0] ?? null;
}
type EntradaConClase = Pick<EntradaAgendaResponse, "clase" | "tipoEntradaNombre" | "fechaInicio" | "fechaVencimiento" | "fechaFin" | "horaFin">;
/**
 * Tipo con el que se abre una entrada: el guardado o, si no tiene, el que se deduce de su categoría y sus fechas.
 * La hora de inicio sola nunca lo cambia. Sin la fecha que ese tipo exige se abre como tarea: de lo contrario,
 * habría que agregarle una fecha para poder guardar cualquier otro cambio.
 */
export function claseDesdeEntrada(entrada: EntradaConClase, clasePredeterminada?: ClaseEntradaAgenda | null): ClaseAgenda {
  const categoria: CategoriaAgenda = { nombre: entrada.tipoEntradaNombre, clasePredeterminada };
  const clase = entrada.clase ? CLASE_DESDE_API[entrada.clase]
    : categoriaCorresponde("tarea", categoria) ? "tarea"
      : categoriaCorresponde("evento", categoria) ? "evento"
        : entrada.fechaVencimiento ? "vencimiento"
          : entrada.fechaFin || entrada.horaFin ? "evento" : "tarea";
  return !entrada.fechaInicio || clase === "vencimiento" && !entrada.fechaVencimiento ? "tarea" : clase;
}

const menor = (a: string, b: string) => (a < b ? a : b);

/** «Sin fecha» sólo se aplica a una tarea; con otro tipo la elección queda en espera por si se vuelve. */
export function estaSinFecha(form: Pick<AgendaForm, "clase" | "sinFecha">) {
  return form.clase === "tarea" && form.sinFecha;
}
/** No borra horas, otras fechas ni repetición: si hay, la validación pide resolverlo. */
export function elegirSinFecha(form: AgendaForm): AgendaForm {
  return { ...form, sinFecha: true, fechaElegida: false, fechaInicio: "" };
}

/**
 * Cambia el tipo sin borrar nada. En un alta, la fecha y la hora principales pasan a ser las del vencimiento
 * y vuelven si se vuelve atrás. Si ya hay fin o fecha límite, o al editar, cada dato queda donde estaba.
 */
export function cambiarClaseAgenda(form: AgendaForm, clase: ClaseAgenda, esAlta: boolean, hoy = fechaHoyAgenda()): AgendaForm {
  if (clase === form.clase) return form;
  const next = { ...form, clase };
  // Al editar no se mueve nada, salvo que la entrada no tenga fecha: no hay ninguna guardada que preservar.
  if (!esAlta && !form.sinFecha && !form.inicioAutomatico) return next;
  if (clase === "vencimiento" && !form.fechaVencimiento && !form.horaVencimiento && !form.fechaFin && !form.horaFin) {
    next.inicioAutomatico = true;
    if (form.sinFecha) next.fechaInicio = hoy;
    else if (form.fechaElegida && form.fechaInicio) {
      next.fechaVencimiento = form.fechaInicio;
      next.horaVencimiento = form.horaInicio;
      next.horaInicio = "";
      next.fechaInicio = menor(hoy, form.fechaInicio);
    }
  } else if (form.clase === "vencimiento" && form.inicioAutomatico) {
    next.inicioAutomatico = false;
    if (form.fechaVencimiento) {
      next.fechaInicio = form.fechaVencimiento;
      next.horaInicio = form.horaVencimiento;
      next.fechaVencimiento = "";
      next.horaVencimiento = "";
    } else if (form.sinFecha) next.fechaInicio = "";
  }
  return next;
}

export function cambiarFechaAgenda(form: AgendaForm, campo: "fechaInicio" | "fechaFin" | "fechaVencimiento", valor: string, hoy = fechaHoyAgenda()): AgendaForm {
  const next = { ...form, [campo]: valor };
  if (campo === (form.clase === "vencimiento" ? "fechaVencimiento" : "fechaInicio")) {
    next.fechaElegida = true;
    next.sinFecha = false;
  }
  if (campo === "fechaInicio") {
    next.inicioAutomatico = false;
    next.sinFecha = false;
    // Si termina el mismo día, el fin acompaña al inicio.
    if (valor && form.fechaFin && form.fechaFin === form.fechaInicio) next.fechaFin = valor;
  }
  if (campo === "fechaVencimiento" && form.inicioAutomatico) next.fechaInicio = menor(hoy, valor || hoy);
  return next;
}

export function cambiarHoraAgenda(form: AgendaForm, campo: "horaInicio" | "horaFin" | "horaVencimiento", valor: string): AgendaForm {
  const next = { ...form, [campo]: valor };
  if (campo === "horaInicio") {
    if (form.clase === "vencimiento") {
      next.inicioAutomatico = false;
      next.sinFecha = false;
    } else if (valor && !form.sinFecha) next.fechaElegida = true;
  }
  return next;
}

/** Sólo los datos cargados, sin el tipo: sirve para saber si hay cambios sin guardar. */
export function huellaAgendaForm(form: AgendaForm): string {
  return JSON.stringify({ ...form, clase: null, claseDeducida: null, fechaElegida: null, inicioAutomatico: null, sinFecha: estaSinFecha(form) });
}

export function agendaFormDesdeEntrada(entrada: EntradaAgendaResponse, listado: ResumenEntradaAgenda, clasePredeterminada?: ClaseEntradaAgenda | null): AgendaForm {
  const clase = claseDesdeEntrada(entrada, clasePredeterminada);
  function relaciones(ids: number[], items: SeleccionAgenda[]) { return ids.map(id => ({ id, nombre: items.find(item => item.id === id)?.nombre ?? `ID ${id}` })); }
  return { clase, claseDeducida: entrada.clase === CLASE_API[clase] ? null : clase, sinFecha: !entrada.fechaInicio, fechaElegida: !!entrada.fechaInicio, inicioAutomatico: false, tipoEntradaAgendaId: entrada.tipoEntradaAgendaId, titulo: entrada.titulo, descripcion: entrada.descripcion ?? "", prioridad: entrada.prioridad, recurrenciaFrecuencia: "", recurrenciaIntervalo: 1, recurrenciaCantidad: 2,
    fechaInicio: entrada.fechaInicio ?? "", horaInicio: entrada.horaInicio ?? "", fechaFin: entrada.fechaFin ?? "", horaFin: entrada.horaFin ?? "", fechaVencimiento: entrada.fechaVencimiento ?? "", horaVencimiento: entrada.horaVencimiento ?? "",
    clientes: relaciones(entrada.clienteIds, entrada.clientes ?? listado.clientes), casos: relaciones(entrada.casoIds, entrada.casos ?? listado.casos), expedientes: relaciones(entrada.expedienteIds, entrada.expedientes ?? listado.expedientes), responsableIds: [...entrada.responsableIds] };
}

function fechaValida(valor: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(valor) || valor.startsWith("0000")) return false;
  const fecha = new Date(`${valor}T00:00:00Z`);
  return !Number.isNaN(fecha.getTime()) && fecha.toISOString().slice(0, 10) === valor;
}
function normalizarHora(valor: string): string | null { return valor ? (valor.length === 5 ? `${valor}:00` : valor) : null; }

export type CampoAgenda = "titulo" | "tipoEntradaAgendaId" | "descripcion" | "prioridad"
  | "fechaInicio" | "horaInicio" | "fechaFin" | "horaFin" | "fechaVencimiento" | "horaVencimiento"
  | "recurrencia" | "clientes" | "casos" | "expedientes" | "responsableIds" | "avisos" | "confirmacionAvisos";
export type ErroresAgenda = Partial<Record<CampoAgenda, string>>;

/**
 * Mismas reglas que GuardarEntradaAgendaRequestValidator (backend), con cada mensaje en su campo.
 * `permiteSinFecha` es el que informa GET /api/agenda/opciones.
 */
export function validarAgendaForm(form: AgendaForm, permiteSinFecha = false): ErroresAgenda {
  const errores: ErroresAgenda = {};
  const sinFecha = estaSinFecha(form);
  const esVencimiento = form.clase === "vencimiento";
  if (!form.titulo.trim()) errores.titulo = "Escribí qué tenés que hacer.";
  else if (form.titulo.trim().length > 300) errores.titulo = "El título admite hasta 300 caracteres.";

  const inicioValido = fechaValida(form.fechaInicio) && form.fechaInicio !== "0001-01-01";
  if (sinFecha && !permiteSinFecha) errores.fechaInicio = "Para guardar hay que elegir una fecha.";
  else if (!sinFecha && !inicioValido) errores.fechaInicio = form.fechaInicio ? "Indicá una fecha válida." : esVencimiento ? "Indicá la fecha de inicio." : "Elegí para cuándo es.";
  if (esVencimiento && !form.fechaVencimiento) errores.fechaVencimiento = "Elegí cuándo vence.";
  else if (form.fechaVencimiento && !fechaValida(form.fechaVencimiento)) errores.fechaVencimiento = "Indicá una fecha válida.";
  else if (form.fechaVencimiento && inicioValido && form.fechaVencimiento < form.fechaInicio) errores.fechaVencimiento = `La fecha límite no puede ser anterior a la de inicio (${form.fechaInicio.split("-").reverse().join("/")}).`;
  if (form.fechaFin && !fechaValida(form.fechaFin)) errores.fechaFin = "Indicá una fecha válida.";
  else if (form.fechaFin && inicioValido && form.fechaFin < form.fechaInicio) errores.fechaFin = "La fecha en que termina no puede ser anterior a la de inicio.";

  for (const campo of ["horaInicio", "horaFin", "horaVencimiento"] as const) {
    if (form[campo] && !/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(form[campo])) errores[campo] = "Ingresá una hora válida.";
  }
  if (sinFecha && permiteSinFecha) {
    // No se descarta en silencio lo que una entrada sin fecha no puede tener.
    for (const campo of ["horaInicio", "fechaFin", "horaFin", "fechaVencimiento", "horaVencimiento"] as const) {
      if (form[campo]) errores[campo] = "Sin fecha no puede quedar este dato: borralo o elegí una fecha.";
    }
    if (form.recurrenciaFrecuencia) errores.recurrencia = "Sin fecha no se puede repetir: quitá la repetición o elegí una fecha.";
  }
  if (form.horaVencimiento && !form.fechaVencimiento) errores.horaVencimiento ??= "Para indicar una hora límite, elegí también la fecha límite.";
  const fechaFin = form.fechaFin || (form.horaFin ? form.fechaInicio : "");
  if (fechaFin === form.fechaInicio && form.horaInicio && form.horaFin && normalizarHora(form.horaFin)! < normalizarHora(form.horaInicio)!) errores.horaFin ??= "La hora en que termina no puede ser anterior a la de inicio.";

  if (!form.tipoEntradaAgendaId || !Number.isSafeInteger(form.tipoEntradaAgendaId) || form.tipoEntradaAgendaId < 1) errores.tipoEntradaAgendaId = "Elegí la categoría.";
  if (form.descripcion.trim().length > 4000) errores.descripcion = "Las notas admiten hasta 4000 caracteres.";
  if (!["Baja", "Normal", "Alta", "Urgente"].includes(form.prioridad)) errores.prioridad = "Elegí una prioridad válida.";
  if (form.recurrenciaFrecuencia && (!Number.isInteger(form.recurrenciaIntervalo) || form.recurrenciaIntervalo < 1 || form.recurrenciaIntervalo > 365 || !Number.isInteger(form.recurrenciaCantidad) || form.recurrenciaCantidad < 2 || form.recurrenciaCantidad > 100)) errores.recurrencia ??= "La repetición admite intervalos de 1 a 365 y entre 2 y 100 veces.";

  const grupos = { clientes: form.clientes.map(x => x.id), casos: form.casos.map(x => x.id), expedientes: form.expedientes.map(x => x.id), responsableIds: form.responsableIds };
  for (const campo of ["clientes", "casos", "expedientes", "responsableIds"] as const) {
    const ids = grupos[campo];
    if (ids.length > 100 || ids.some(id => !Number.isSafeInteger(id) || id < 1) || new Set(ids).size !== ids.length) errores[campo] = "Se admiten hasta 100, sin repetir.";
  }
  return errores;
}

const CAMPO_POR_CODIGO: Record<string, CampoAgenda> = {
  titulo: "titulo", tipoentradaagendaid: "tipoEntradaAgendaId", descripcion: "descripcion", prioridad: "prioridad",
  fechainicio: "fechaInicio", horainicio: "horaInicio", fechafin: "fechaFin", horafin: "horaFin",
  fechavencimiento: "fechaVencimiento", horavencimiento: "horaVencimiento", recurrencia: "recurrencia",
  clienteids: "clientes", casoids: "casos", expedienteids: "expedientes", responsableids: "responsableIds",
  "agenda.tiponoencontradooinactivo": "tipoEntradaAgendaId",
  "agenda.clientenoencontradooinactivo": "clientes",
  "agenda.casonoencontradooinactivo": "casos",
  "agenda.expedientenoencontradooinactivo": "expedientes",
  "agenda.responsablenoencontradooinactivo": "responsableIds",
  "agenda.fechavencimientoobligatoria": "fechaVencimiento",
  "agenda.sinfechanopermitida": "fechaInicio",
};

/** Lleva cada error de la API a su campo; lo que no es de un campo queda en `generales`. */
export function erroresDesdeApi(items: { code: string; message: string }[]): { campos: ErroresAgenda; generales: string[] } {
  const campos: ErroresAgenda = {}, generales: string[] = [];
  for (const { code, message } of items) {
    const clave = code.toLowerCase().replace(/^\$\./, "");
    const campo = CAMPO_POR_CODIGO[clave] ?? (clave.startsWith("recurrencia.") ? "recurrencia" : undefined);
    if (campo) campos[campo] ??= message;
    else generales.push(message);
  }
  return { campos, generales };
}

export function requestDesdeAgendaForm(form: AgendaForm, permiteSinFecha = false): GuardarEntradaAgendaRequest {
  const error = Object.values(validarAgendaForm(form, permiteSinFecha))[0];
  if (error) throw new Error(error);
  // La hora de fin sin otra fecha se toma en el mismo día del inicio.
  const fechaFin = form.fechaFin || (form.horaFin ? form.fechaInicio : "");
  return { clase: form.clase === form.claseDeducida ? null : CLASE_API[form.clase], tipoEntradaAgendaId: form.tipoEntradaAgendaId!, titulo: form.titulo.trim(), descripcion: form.descripcion.trim() || null, prioridad: form.prioridad,
    recurrencia: form.recurrenciaFrecuencia ? { frecuencia: form.recurrenciaFrecuencia, intervalo: form.recurrenciaIntervalo, cantidadOcurrencias: form.recurrenciaCantidad } : null,
    fechaInicio: estaSinFecha(form) ? null : form.fechaInicio, horaInicio: normalizarHora(form.horaInicio), fechaFin: fechaFin || null, horaFin: normalizarHora(form.horaFin), fechaVencimiento: form.fechaVencimiento || null, horaVencimiento: normalizarHora(form.horaVencimiento),
    clienteIds: form.clientes.map(x => x.id), casoIds: form.casos.map(x => x.id), expedienteIds: form.expedientes.map(x => x.id), responsableIds: form.responsableIds };
}
