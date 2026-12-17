// Fechas locales: yyyy-MM-dd. Horas locales: HH:mm:ss. Fechas UTC: ISO 8601.
import type { AdvertenciaCalculo } from "./diasInhabiles";

export type EstadoEntradaAgenda = "Pendiente" | "EnCurso" | "Pospuesta" | "Completada" | "Cancelada";

// Tipo de entrada guardado por la API. null = sin informar (entradas anteriores): el front lo deduce.
export type ClaseEntradaAgenda = "Tarea" | "Cita" | "Vencimiento";

export type PrioridadAgenda = "Baja" | "Normal" | "Alta" | "Urgente";

export type OrigenFechaBaseAgenda = "Manual" | "EntradaAgenda" | "ExpedienteAdministrativo" | "ExpedienteJudicial" | "Movimiento";

export type BaseCalculoRecordatorioAgenda = "Inicio" | "Vencimiento";

export type EstadoRecordatorioAgenda = "Pendiente" | "Vencido" | "Atendido";

export type CanalRecordatorioAgenda = "Interno";

// Origen persistido por backend. "Desconocido" = avisos anteriores a que se registrara el origen.
export type OrigenRecordatorioAgenda = "Manual" | "Categoria" | "Regla" | "Desconocido";

export type TipoComputoPlazo = "DiasCorridos" | "DiasHabiles";

export type SentidoCalculoPlazo = "Despues" | "Antes";

export type AplicarReglaVencimientoRequest = {
  fechaBase: string;
  origenFechaBase: OrigenFechaBaseAgenda;
  entradaAgendaOrigenId: number | null;
  casoOrigenId: number | null;
  expedienteOrigenId: number | null;
  observacionOrigenId: number | null;
  claveIdempotencia: string;
  clienteIds: number[];
  casoIds: number[];
  expedienteIds: number[];
  responsableIds: number[];
};

export type BuscarAgendaRequest = {
  page?: number;
  pageSize?: number;
  desde?: string | null;
  hasta?: string | null;
  tipoEntradaAgendaId?: number | null;
  estado?: EstadoEntradaAgenda | null;
  responsableId?: number | null;
  clienteId?: number | null;
  casoId?: number | null;
  expedienteId?: number | null;
  busqueda?: string | null;
  incluirVencimientos?: boolean;
  soloActivos?: boolean;
  // Sólo Pendiente, EnCurso y Pospuesta.
  soloAbiertas?: boolean;
  // Con desde o hasta, suma las entradas sin fecha. Sin filtro de fechas ya vienen incluidas.
  incluirSinFecha?: boolean;
  // Referencia: FechaVencimiento ?? FechaFin ?? FechaInicio, hora y prioridad.
  orden?: OrdenAgenda;
};

export type OrdenAgenda = "Inicio" | "Referencia";

export type BuscarRecordatoriosAgendaRequest = {
  entradaAgendaId?: number | null;
  estado?: EstadoRecordatorioAgenda | null;
  // Excluye avisos de entradas Completada o Cancelada.
  soloEntradasAbiertas?: boolean;
  page?: number;
  pageSize?: number;
};

export type CambiarEstadoAgendaRequest = {
  estado: EstadoEntradaAgenda;
};

// POST /api/agenda/{id}/posponer: mueve la fecha, deja la entrada en Pendiente y corre los avisos no vistos
// los mismos días, en una sola operación. Sin hora: las horas se conservan.
export type PosponerAgendaRequest = {
  fecha: string;
};

// GET /api/agenda/{id}/posponer/vista-previa?fecha=: valida igual que el POST (mismos errores) sin guardar nada.
export type VistaPreviaPosponerAgendaResponse = {
  fecha: string;
  campo: "FechaVencimiento" | "FechaInicio" | "SinFecha";
  // Cómo quedarían.
  fechaInicio: string | null;
  fechaFin: string | null;
  fechaVencimiento: string | null;
  avisosAMover: number;
  avisosACrear: number;
  // De los movidos y creados, cuántos quedan con fecha programada <= ahora. No bloquea.
  avisosEnElPasado: number;
  avisosVistosSinCambios: number;
};

export type CrearRecordatorioAgendaRequest = {
  baseCalculo: BaseCalculoRecordatorioAgenda;
  minutosAnticipacion: number;
};

export type GuardarEntradaAgendaRequest = {
  // Sólo en altas: la misma clave en cada reintento devuelve la entrada ya creada.
  claveIdempotencia?: string;
  // null conserva la guardada al editar.
  clase: ClaseEntradaAgenda | null;
  recurrencia?: { frecuencia: "Diaria" | "Semanal" | "Mensual" | "Anual"; intervalo: number; cantidadOcurrencias: number } | null;
  tipoEntradaAgendaId: number;
  titulo: string;
  descripcion: string | null;
  prioridad: PrioridadAgenda;
  // null = sin fecha. Hay que enviarla siempre: omitirla en una edición le quita la fecha a la entrada.
  fechaInicio: string | null;
  horaInicio: string | null;
  fechaFin: string | null;
  horaFin: string | null;
  fechaVencimiento: string | null;
  horaVencimiento: string | null;
  clienteIds: number[];
  casoIds: number[];
  expedienteIds: number[];
  responsableIds: number[];
};

export type GuardarRecordatoriosPredeterminadosRequest = {
  recordatorios: RecordatorioPredeterminadoRequest[];
};

export type RecordatorioPredeterminadoRequest = {
  baseCalculo: BaseCalculoRecordatorioAgenda;
  minutosAnticipacion: number;
};

export type GuardarReglaVencimientoRequest = {
  tipoEntradaAgendaId: number;
  nombre: string;
  descripcion: string | null;
  cantidadDias: number;
  tipoComputo: TipoComputoPlazo;
  sentidoCalculo: SentidoCalculoPlazo;
  prioridadGenerada: PrioridadAgenda;
  horaSugerida: string | null;
  activo: boolean;
};

export type AplicacionReglaVencimientoResponse = {
  agendaGeneracionReglaId: number;
  reglaVencimientoId: number;
  reglaNombre: string;
  fechaBase: string;
  // Si a la entrada le falta el vencimiento, es una fecha de respaldo: mostrar entrada.fechaVencimiento.
  fechaCalculada: string;
  origenFechaBase: OrigenFechaBaseAgenda;
  entradaAgendaOrigenId: number | null;
  casoOrigenId: number | null;
  expedienteOrigenId: number | null;
  observacionOrigenId: number | null;
  claveIdempotencia: string;
  entrada: EntradaAgendaResponse;
  advertencias?: AdvertenciaCalculo[];
};

export type EntradaAgendaListadoResponse = {
  entradaAgendaId: number;
  recurrenciaAgendaId?: number | null;
  tipoEntradaAgendaId: number;
  tipoEntradaNombre: string;
  tipoEntradaColor: string | null;
  titulo: string;
  descripcion: string | null;
  estado: EstadoEntradaAgenda;
  prioridad: PrioridadAgenda;
  // Opcional para tolerar una API anterior al contrato.
  clase?: ClaseEntradaAgenda | null;
  // null = sin fecha.
  fechaInicio: string | null;
  horaInicio: string | null;
  fechaFin: string | null;
  horaFin: string | null;
  fechaVencimiento: string | null;
  horaVencimiento: string | null;
  diasParaVencimiento: number | null;
  estaVencida: boolean;
  proximaAVencer: boolean;
  // Abierta, sin vencimiento y con (fechaFin ?? fechaInicio) anterior a hoy.
  estaAtrasada: boolean;
  transicionesPermitidas: EstadoEntradaAgenda[];
  // true si está abierta y no es de cobro ni generada por regla (POST /posponer). Ausente en una API anterior: no se ofrece.
  puedePosponer?: boolean;
  clientes: RelacionAgendaResponse[];
  casos: RelacionAgendaResponse[];
  expedientes: RelacionAgendaResponse[];
  responsables: RelacionAgendaResponse[];
  activo: boolean;
};

export type RelacionAgendaResponse = {
  id: number;
  nombre: string;
  referencia: string | null;
};

export type EntradaAgendaResponse = {
  observacionOrigenId?: number | null;
  fechaBaseMovimiento?: string | null;
  diasHabilesMovimiento?: number | null;
  entradaAgendaId: number;
  recurrenciaAgendaId?: number | null;
  tipoEntradaAgendaId: number;
  tipoEntradaNombre: string;
  tipoEntradaColor: string | null;
  titulo: string;
  descripcion: string | null;
  estado: EstadoEntradaAgenda;
  prioridad: PrioridadAgenda;
  // Opcional para tolerar una API anterior al contrato.
  clase?: ClaseEntradaAgenda | null;
  // null = sin fecha.
  fechaInicio: string | null;
  horaInicio: string | null;
  fechaFin: string | null;
  horaFin: string | null;
  fechaVencimiento: string | null;
  horaVencimiento: string | null;
  diasParaVencimiento: number | null;
  estaVencida: boolean;
  proximaAVencer: boolean;
  estaAtrasada: boolean;
  transicionesPermitidas: EstadoEntradaAgenda[];
  // true si está abierta y no es de cobro ni generada por regla (POST /posponer). Ausente en una API anterior: no se ofrece.
  puedePosponer?: boolean;
  zonaHoraria: string;
  clienteIds: number[];
  casoIds: number[];
  expedienteIds: number[];
  responsableIds: number[];
  clientes: RelacionAgendaResponse[];
  casos: RelacionAgendaResponse[];
  expedientes: RelacionAgendaResponse[];
  responsables: RelacionAgendaResponse[];
  fechaCreacion: string;
  fechaModificacion: string | null;
  activo: boolean;
};

export type RecordatorioAgendaResponse = {
  recordatorioAgendaId: number;
  entradaAgendaId: number;
  entradaTitulo: string;
  entradaEstado: EstadoEntradaAgenda;
  tipoEntradaNombre: string;
  tipoEntradaColor: string | null;
  canal: CanalRecordatorioAgenda;
  fechaProgramadaUtc: string;
  estado: EstadoRecordatorioAgenda;
  atendido: boolean;
  fechaAtendidoUtc: string | null;
  usuarioAtendioId: number | null;
  fechaCreacion: string;
  activo: boolean;
  // Siempre vienen en el contrato actual. Opcionales para tolerar una API anterior al contrato.
  origen?: OrigenRecordatorioAgenda | null;
  // Nombre actual de la categoría o regla (refleja renombres y bajas); null con Manual o Desconocido.
  origenNombre?: string | null;
  origenId?: number | null;
};

export type RecordatorioPredeterminadoResponse = {
  recordatorioPredeterminadoId: number;
  baseCalculo: BaseCalculoRecordatorioAgenda;
  minutosAnticipacion: number;
  activo: boolean;
};

export type ReglaVencimientoResponse = {
  reglaVencimientoId: number;
  // Reglas de sistema (ej. SEGUIMIENTO_COBRO_JUDICIAL). null en las cargadas por usuarios.
  codigo?: string | null;
  tipoEntradaAgendaId: number;
  tipoEntradaNombre: string;
  tipoEntradaColor: string | null;
  nombre: string;
  descripcion: string | null;
  cantidadDias: number;
  tipoComputo: TipoComputoPlazo;
  sentidoCalculo: SentidoCalculoPlazo;
  prioridadGenerada: PrioridadAgenda;
  horaSugerida: string | null;
  fechaCreacion: string;
  fechaModificacion: string | null;
  activo: boolean;
};

export type OpcionAgendaResponse = { id: number; nombre: string; activo: boolean };
export type OpcionTipoEntradaAgendaResponse = OpcionAgendaResponse & { clasePredeterminada?: ClaseEntradaAgenda | null };
export type OpcionesAgendaResponse = {
  // Ausente en una API anterior, que tampoco reconoce claveIdempotencia.
  permiteSinFecha?: boolean;
  tiposEntrada: OpcionTipoEntradaAgendaResponse[];
  responsables: OpcionAgendaResponse[];
};

export type ResumenEntradaAgenda = Pick<EntradaAgendaListadoResponse,
  "entradaAgendaId" | "recurrenciaAgendaId" | "titulo" | "tipoEntradaNombre" | "clientes" | "casos" | "expedientes" | "responsables"
>;
