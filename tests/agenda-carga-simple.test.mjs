import test from 'node:test';
import assert from 'node:assert/strict';
import {
  agendaFormDesdeEntrada, agendaFormInicial, cambiarClaseAgenda, cambiarFechaAgenda, cambiarHoraAgenda, categoriaCorresponde, categoriaSugerida,
  claseDesdeEntrada, elegirSinFecha, erroresDesdeApi, estaSinFecha, fechaHoyAgenda, huellaAgendaForm, requestDesdeAgendaForm, validarAgendaForm,
} from '../src/features/agenda/lib/agendaForm.ts';
import { resumenAvisosFormulario } from '../src/features/agenda/lib/avisosAgenda.ts';
import { nuevaClaveIdempotencia } from '../src/features/agenda/lib/claveIdempotencia.ts';

const HOY = '2026-12-01';
const inicial = (extra = {}) => ({ ...agendaFormInicial(), fechaInicio: HOY, ...extra });
const listo = (extra = {}) => inicial({ titulo: 'Llamar', tipoEntradaAgendaId: 1, ...extra });

test('el alta abre como tarea, para hoy de Argentina', () => {
  const form = agendaFormInicial();
  assert.equal(form.clase, 'tarea');
  assert.equal(form.fechaInicio, fechaHoyAgenda());
  // 23:30 del 1/12 en Argentina ya es 2/12 en UTC.
  assert.equal(fechaHoyAgenda(new Date('2026-12-02T02:30:00Z')), '2026-12-01');
  assert.equal(fechaHoyAgenda(new Date('2026-12-02T03:00:00Z')), '2026-12-02');
});

test('precarga la ficha, el día y los filtros del calendario sin duplicar', () => {
  const ana = { id: 7, nombre: 'Ana' };
  const form = agendaFormInicial({ tipo: 'cliente', ...ana }, '2027-02-10', { clientes: [ana, { id: 8, nombre: 'Beto' }], casos: [], expedientes: [{ id: 3, nombre: 'Exp' }] });
  assert.equal(form.fechaInicio, '2027-02-10');
  assert.deepEqual(form.clientes.map(x => x.id), [7, 8]);
  assert.deepEqual(form.expedientes.map(x => x.id), [3]);
});

test('la hora no cambia el tipo, ni al cargar ni al volver a abrir', () => {
  assert.equal(cambiarHoraAgenda(inicial(), 'horaInicio', '15:30').clase, 'tarea');
  const entrada = { tipoEntradaNombre: 'Tarea interna', fechaInicio: HOY, fechaVencimiento: null, fechaFin: null, horaFin: null, horaInicio: '15:30:00' };
  assert.equal(claseDesdeEntrada(entrada), 'tarea');
  assert.equal(claseDesdeEntrada({ ...entrada, tipoEntradaNombre: 'Recordatorio general' }), 'tarea');
  assert.equal(claseDesdeEntrada({ ...entrada, tipoEntradaNombre: 'Audiencia o turno' }), 'evento');
  assert.equal(claseDesdeEntrada({ ...entrada, tipoEntradaNombre: 'Seguimiento de cobro', fechaVencimiento: HOY }), 'vencimiento');
  // Sin fecha límite no se abre como vencimiento: obligaría a inventarla para guardar.
  assert.equal(claseDesdeEntrada({ ...entrada, tipoEntradaNombre: 'Vencimiento procesal' }), 'tarea');
});

test('tarea ↔ vencimiento: la fecha y la hora elegidas van y vuelven', () => {
  let form = cambiarHoraAgenda(cambiarFechaAgenda(inicial(), 'fechaInicio', '2026-12-20', HOY), 'horaInicio', '10:00');
  form = cambiarClaseAgenda(form, 'vencimiento', true, HOY);
  assert.deepEqual([form.fechaInicio, form.horaInicio, form.fechaVencimiento, form.horaVencimiento], [HOY, '', '2026-12-20', '10:00']);
  form = cambiarFechaAgenda(form, 'fechaVencimiento', '2026-12-22', HOY);
  form = cambiarClaseAgenda(form, 'evento', true, HOY);
  assert.deepEqual([form.fechaInicio, form.horaInicio, form.fechaVencimiento, form.horaVencimiento], ['2026-12-22', '10:00', '', '']);
});

test('un vencimiento no hereda el «hoy» que nadie eligió: hay que elegir la fecha', () => {
  const form = cambiarClaseAgenda(listo(), 'vencimiento', true, HOY);
  assert.equal(form.fechaVencimiento, '');
  assert.deepEqual(Object.keys(validarAgendaForm(form)), ['fechaVencimiento']);
  assert.equal(huellaAgendaForm(form), huellaAgendaForm(listo()), 'cambiar sólo el tipo no cuenta como cambio');
});

test('el inicio predeterminado acompaña al vencimiento; el elegido a mano no se toca', () => {
  let form = cambiarClaseAgenda(listo(), 'vencimiento', true, HOY);
  form = cambiarFechaAgenda(form, 'fechaVencimiento', '2026-11-20', HOY);
  assert.equal(form.fechaInicio, '2026-11-20');
  form = cambiarFechaAgenda(form, 'fechaVencimiento', '2026-12-20', HOY);
  assert.equal(form.fechaInicio, HOY);
  form = cambiarFechaAgenda(form, 'fechaInicio', '2026-12-10', HOY);
  form = cambiarFechaAgenda(form, 'fechaVencimiento', '2026-12-05', HOY);
  assert.equal(form.fechaInicio, '2026-12-10');
  assert.match(validarAgendaForm(form).fechaVencimiento, /10\/12\/2026/);
  const tarea = cambiarClaseAgenda(form, 'tarea', true, HOY);
  assert.deepEqual([tarea.fechaInicio, tarea.fechaVencimiento], ['2026-12-10', '2026-12-05']);
});

test('con fin o fecha límite cargados, cambiar de tipo no mueve ni borra nada', () => {
  for (const extra of [{ horaInicio: '10:00', horaFin: '11:00' }, { fechaVencimiento: '2026-12-30', horaInicio: '09:00' }, { fechaFin: '2026-12-03' }]) {
    const form = listo({ fechaElegida: true, ...extra });
    for (const clase of ['vencimiento', 'evento']) assert.equal(huellaAgendaForm(cambiarClaseAgenda(form, clase, true, HOY)), huellaAgendaForm(form));
  }
  const conHoraDeInicio = cambiarHoraAgenda(cambiarClaseAgenda(listo({ fechaElegida: true }), 'vencimiento', true, HOY), 'horaInicio', '08:00');
  assert.equal(cambiarClaseAgenda(conHoraDeInicio, 'tarea', true, HOY).horaInicio, '08:00');
});

test('al editar, cambiar de tipo no toca ningún dato', () => {
  const form = listo({ fechaElegida: true, horaInicio: '10:00' });
  assert.equal(huellaAgendaForm(cambiarClaseAgenda(form, 'vencimiento', false, HOY)), huellaAgendaForm(form));
});

test('el fin del mismo día acompaña al inicio; el de otro día, no', () => {
  assert.equal(cambiarFechaAgenda(inicial({ fechaFin: HOY }), 'fechaInicio', '2026-12-09').fechaFin, '2026-12-09');
  assert.equal(cambiarFechaAgenda(inicial({ fechaFin: '2026-12-03' }), 'fechaInicio', '2026-12-02').fechaFin, '2026-12-03');
});

test('editar sin tocar nada envía exactamente lo que había', () => {
  const entrada = {
    tipoEntradaAgendaId: 3, tipoEntradaNombre: 'Audiencia o turno', titulo: 'Audiencia', descripcion: 'Nota', prioridad: 'Alta',
    fechaInicio: '2026-12-10', horaInicio: '10:15:30', fechaFin: '2026-12-11', horaFin: '12:00:00', fechaVencimiento: '2026-12-15', horaVencimiento: '09:30:00',
    clienteIds: [1, 2], casoIds: [3], expedienteIds: [4, 5], responsableIds: [6, 7],
  };
  const { tipoEntradaNombre, ...datos } = entrada;
  const request = requestDesdeAgendaForm(agendaFormDesdeEntrada(entrada, { clientes: [], casos: [], expedientes: [] }));
  assert.ok(tipoEntradaNombre);
  // El tipo se dedujo: no se envía, para que la API no lo guarde como si se hubiera elegido.
  assert.deepEqual(request, { ...datos, clase: null, recurrencia: null });
});

test('nunca se arma un pedido sin fecha: la API la exige', () => {
  assert.throws(() => requestDesdeAgendaForm(listo({ fechaInicio: '' })), /Elegí para cuándo es/);
});

test('cada error queda en su campo', () => {
  const errores = validarAgendaForm(inicial({ fechaFin: '2026-11-01', horaVencimiento: '10:00', recurrenciaFrecuencia: 'Diaria', recurrenciaCantidad: 1 }));
  assert.deepEqual(Object.keys(errores).sort(), ['fechaFin', 'horaVencimiento', 'recurrencia', 'tipoEntradaAgendaId', 'titulo']);
  assert.ok(validarAgendaForm(listo({ horaInicio: '10:00', horaFin: '09:00' })).horaFin);
});

test('los errores de la API van a su campo y el resto queda general', () => {
  const { campos, generales } = erroresDesdeApi([
    { code: 'Titulo', message: 'a' }, { code: '$.fechaInicio', message: 'b' }, { code: 'Recurrencia.Intervalo', message: 'c' },
    { code: 'Agenda.ClienteNoEncontradoOInactivo', message: 'd' }, { code: 'General.ErrorInterno', message: 'e' },
  ]);
  assert.deepEqual(campos, { titulo: 'a', fechaInicio: 'b', recurrencia: 'c', clientes: 'd' });
  assert.deepEqual(generales, ['e']);
});

test('la categoría sugerida es activa y del tipo; si no hay, no se inventa', () => {
  const tipos = [{ id: 1, nombre: 'Tarea vieja', activo: false }, { id: 2, nombre: 'Tarea interna', activo: true }, { id: 3, nombre: 'Audiencia o turno', activo: true }];
  assert.equal(categoriaSugerida('tarea', tipos).id, 2);
  assert.equal(categoriaSugerida('evento', tipos).id, 3);
  assert.equal(categoriaSugerida('vencimiento', tipos), null);
});

test('sin fecha elegida, los avisos se listan pero sin inventarles día', () => {
  const avisos = [{ recordatorioPredeterminadoId: 1, baseCalculo: 'Vencimiento', minutosAnticipacion: 1440, activo: true }];
  const [aviso] = resumenAvisosFormulario({ fechaInicio: '', horaInicio: null, fechaVencimiento: null, horaVencimiento: null }, avisos, [], true);
  assert.equal(aviso.fecha, null);
  assert.match(aviso.motivoSinFecha, /cuando elijas la fecha/);
});

// ---------- Contrato AgendaCargaSimple ----------
const entradaApi = (extra = {}) => ({
  tipoEntradaAgendaId: 1, tipoEntradaNombre: 'Categoría propia', titulo: 'X', descripcion: null, prioridad: 'Normal', clase: null,
  fechaInicio: HOY, horaInicio: null, fechaFin: null, horaFin: null, fechaVencimiento: null, horaVencimiento: null,
  clienteIds: [], casoIds: [], expedienteIds: [], responsableIds: [], ...extra,
});
const vacio = { clientes: [], casos: [], expedientes: [] };

test('«Sin fecha» es explícito: sólo así se envía null, y sólo si la API lo permite', () => {
  const sinFecha = elegirSinFecha(listo());
  assert.equal(requestDesdeAgendaForm(sinFecha, true).fechaInicio, null);
  assert.ok(validarAgendaForm(sinFecha, false).fechaInicio);
  assert.throws(() => requestDesdeAgendaForm(sinFecha));
  // Borrar el campo no es elegir «Sin fecha», aunque la API lo permita.
  for (const form of [listo({ fechaInicio: '' }), cambiarFechaAgenda(listo(), 'fechaInicio', ''), cambiarFechaAgenda(sinFecha, 'fechaInicio', '')]) {
    assert.equal(validarAgendaForm(form, true).fechaInicio, 'Elegí para cuándo es.');
  }
  assert.ok('fechaInicio' in requestDesdeAgendaForm(sinFecha, true), 'siempre se envía el campo');
});

test('«Sin fecha» no descarta en silencio horas, otras fechas ni repetición', () => {
  const cargado = elegirSinFecha(listo({ horaInicio: '10:00', fechaVencimiento: '2026-12-20', recurrenciaFrecuencia: 'Diaria' }));
  assert.deepEqual([cargado.horaInicio, cargado.fechaVencimiento, cargado.recurrenciaFrecuencia], ['10:00', '2026-12-20', 'Diaria']);
  assert.deepEqual(Object.keys(validarAgendaForm(cargado, true)).sort(), ['fechaVencimiento', 'horaInicio', 'recurrencia']);
});

test('«Sin fecha» vale sólo para tareas y vuelve al volver a Tarea', () => {
  for (const esAlta of [true, false]) {
    const sinFecha = elegirSinFecha(listo());
    const cita = cambiarClaseAgenda(sinFecha, 'evento', esAlta, HOY);
    assert.equal(estaSinFecha(cita), false);
    assert.equal(validarAgendaForm(cita, true).fechaInicio, 'Elegí para cuándo es.');
    assert.equal(requestDesdeAgendaForm(cambiarClaseAgenda(cita, 'tarea', esAlta, HOY), true).fechaInicio, null);
    const venc = cambiarClaseAgenda(sinFecha, 'vencimiento', esAlta, HOY);
    assert.deepEqual(Object.keys(validarAgendaForm(venc, true)), ['fechaVencimiento']);
    assert.equal(huellaAgendaForm(cambiarClaseAgenda(venc, 'tarea', esAlta, HOY)), huellaAgendaForm(sinFecha));
    const conFecha = cambiarClaseAgenda(cambiarFechaAgenda(venc, 'fechaVencimiento', '2026-12-20', HOY), 'tarea', esAlta, HOY);
    assert.deepEqual([estaSinFecha(conFecha), conFecha.fechaInicio, conFecha.fechaVencimiento], [false, '2026-12-20', '']);
  }
});

test('el tipo guardado manda; si no hay, la clase de la categoría; si no, su nombre y las fechas', () => {
  assert.equal(claseDesdeEntrada(entradaApi({ clase: 'Tarea', fechaVencimiento: HOY })), 'tarea');
  assert.equal(claseDesdeEntrada(entradaApi({ clase: 'Cita', tipoEntradaNombre: 'Tarea interna' })), 'evento');
  assert.equal(claseDesdeEntrada(entradaApi({ tipoEntradaNombre: 'Tarea interna' }), 'Cita'), 'evento');
  assert.equal(claseDesdeEntrada(entradaApi({ tipoEntradaNombre: 'Audiencia' }), null), 'evento');
});

test('sin la fecha que el tipo exige se abre como tarea y se conserva el tipo guardado', () => {
  for (const extra of [{ clase: 'Vencimiento' }, { clase: 'Cita', fechaInicio: null }]) {
    const form = agendaFormDesdeEntrada(entradaApi(extra), vacio);
    assert.equal(form.clase, 'tarea');
    assert.equal(requestDesdeAgendaForm({ ...form, titulo: 'Otro' }, true).clase, null);
  }
});

test('el tipo se envía en las altas y, al editar, si estaba guardado o se cambió', () => {
  assert.equal(requestDesdeAgendaForm(listo()).clase, 'Tarea');
  assert.equal(requestDesdeAgendaForm(agendaFormDesdeEntrada(entradaApi({ clase: 'Cita' }), vacio)).clase, 'Cita');
  const deducida = agendaFormDesdeEntrada(entradaApi(), vacio);
  assert.equal(requestDesdeAgendaForm(deducida).clase, null);
  assert.equal(requestDesdeAgendaForm(cambiarClaseAgenda(deducida, 'evento', false)).clase, 'Cita');
});

test('editar una entrada sin fecha no le inventa una', () => {
  const form = agendaFormDesdeEntrada(entradaApi({ clase: 'Tarea', fechaInicio: null }), vacio);
  assert.equal(requestDesdeAgendaForm(form, true).fechaInicio, null);
  assert.ok(validarAgendaForm(form, false).fechaInicio, 'con la opción apagada hay que asignarle una');
});

test('la categoría sugerida usa la clase predeterminada antes que el nombre', () => {
  const tipos = [
    { id: 1, nombre: 'Tarea vieja', activo: true, clasePredeterminada: 'Cita' },
    { id: 2, nombre: 'Tareas sin definir', activo: true, clasePredeterminada: null },
    { id: 3, nombre: 'Gestiones', activo: true, clasePredeterminada: 'Tarea' },
  ];
  assert.equal(categoriaSugerida('tarea', tipos).id, 3);
  assert.equal(categoriaSugerida('tarea', tipos.slice(0, 2)).id, 2);
  assert.equal(categoriaSugerida('evento', tipos).id, 1);
  assert.equal(categoriaCorresponde('tarea', tipos[0]), false);
});

test('la serie o la regla que no puede quedar sin fecha lo informa en la fecha', () => {
  assert.deepEqual(erroresDesdeApi([{ code: 'Agenda.SinFechaNoPermitida', message: 'x' }]).campos, { fechaInicio: 'x' });
});

test('la clave es un UUID distinto por alta, también sin crypto.randomUUID (http en red local)', () => {
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  assert.match(nuevaClaveIdempotencia(), UUID);
  const original = crypto.randomUUID;
  Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true, writable: true });
  try {
    const claves = new Set(Array.from({ length: 50 }, nuevaClaveIdempotencia));
    assert.equal(claves.size, 50);
    for (const clave of claves) assert.match(clave, UUID);
  } finally { Object.defineProperty(crypto, 'randomUUID', { value: original, configurable: true, writable: true }); }
});
