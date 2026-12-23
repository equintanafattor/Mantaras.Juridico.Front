import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// Los módulos de src importan sin extensión (como en Next): se resuelve ".ts" para poder probarlos acá.
registerHooks({
  resolve(specifier, context, next) {
    try { return next(specifier, context); } catch (error) {
      if (specifier.startsWith('.') && !specifier.endsWith('.ts')) return next(`${specifier}.ts`, context);
      throw error;
    }
  },
});

const { estadoVisibleAgenda, accionesEstadoAgenda, puedeReabrirAgenda, NOMBRES_ESTADO_AGENDA } = await import('../src/features/agenda/lib/estadosAgenda.ts');
const { situacionAgenda, agruparPendientes, textoVencio, cuandoAgenda } = await import('../src/features/agenda/lib/situacionAgenda.ts');
const { campoPosponer, puedePosponerAgenda, validarPosponer, detallePosponer, mensajeErrorPosponer, nombreFechaPosponer, fechaActualPosponer, fechaMinimaPosponer, textoAvisosPosponer, advertenciaAvisosPosponer } = await import('../src/features/agenda/lib/posponerAgenda.ts');
const { parametrosFiltrosAgenda } = await import('../src/features/agenda/lib/filtrosAgenda.ts');

const HOY = '2026-12-04';
const entrada = (extra = {}) => ({
  entradaAgendaId: 1, titulo: 'X', estado: 'Pendiente', activo: true, clase: 'Tarea',
  fechaInicio: '2026-12-10', horaInicio: null, fechaFin: null, horaFin: null,
  fechaVencimiento: null, horaVencimiento: null, diasParaVencimiento: null,
  estaVencida: false, estaAtrasada: false, proximaAVencer: false, transicionesPermitidas: [], ...extra,
});
const ABIERTA = ['EnCurso', 'Pospuesta', 'Completada', 'Cancelada'];

test('EnCurso y Pospuesta se presentan como Pendiente; los nombres fieles se conservan para auditoría', () => {
  assert.equal(estadoVisibleAgenda('Pendiente'), 'Pendiente');
  assert.equal(estadoVisibleAgenda('EnCurso'), 'Pendiente');
  assert.equal(estadoVisibleAgenda('Pospuesta'), 'Pendiente');
  assert.equal(estadoVisibleAgenda('Completada'), 'Completada');
  assert.equal(estadoVisibleAgenda('Cancelada'), 'Cancelada');
  assert.equal(NOMBRES_ESTADO_AGENDA.EnCurso, 'En curso');
  assert.equal(NOMBRES_ESTADO_AGENDA.Pospuesta, 'Pospuesta');
});

test('una entrada abierta ofrece Completar y Cancelar, nunca Iniciar ni Pospuesta como estado', () => {
  for (const actual of ['Pendiente', 'EnCurso', 'Pospuesta']) {
    const permitidas = [...ABIERTA, 'Pendiente'].filter(estado => estado !== actual);
    const acciones = accionesEstadoAgenda(actual, permitidas);
    assert.deepEqual(acciones.principal, { estado: 'Completada', label: 'Completar' });
    assert.equal(acciones.cancelar?.estado, 'Cancelada');
    assert.ok(!JSON.stringify(acciones).includes('EnCurso'));
    assert.ok(!JSON.stringify(acciones).includes('Pospuesta'));
  }
});

test('las acciones respetan transicionesPermitidas', () => {
  assert.deepEqual(accionesEstadoAgenda('Pendiente', []), { principal: undefined, cancelar: undefined });
  assert.deepEqual(accionesEstadoAgenda('Pendiente', ['Cancelada']).principal, undefined);
});

test('reabrir sólo si la API lo permite (un seguimiento retirado de cobro no lo permite)', () => {
  assert.deepEqual(accionesEstadoAgenda('Completada', ['Pendiente', 'Cancelada']).principal, { estado: 'Pendiente', label: 'Reabrir' });
  assert.equal(accionesEstadoAgenda('Completada', ['Cancelada']).principal, undefined);
  assert.equal(accionesEstadoAgenda('Cancelada', []).principal, undefined);
  assert.equal(puedeReabrirAgenda(['Pendiente', 'Cancelada']), true);
  assert.equal(puedeReabrirAgenda(['Cancelada']), false);
  assert.equal(puedeReabrirAgenda(undefined), false);
});

test('fecha límite real pasada y abierta: una sola advertencia «Venció el DD/MM»', () => {
  const vencida = entrada({ clase: 'Vencimiento', fechaInicio: '2026-11-20', fechaVencimiento: '2026-11-20', diasParaVencimiento: -14, estaVencida: true, estado: 'EnCurso' });
  assert.deepEqual(situacionAgenda(vencida, HOY), { condicion: 'vencida', texto: 'Venció el 20/11', dias: -14 });
  assert.equal(textoVencio('2025-03-15', HOY), 'Venció el 15/03/2025');
  assert.ok(cuandoAgenda(vencida, HOY).startsWith('Fecha límite:'), 'la línea de fecha no dice «Vence» para algo ya vencido');
  assert.ok(cuandoAgenda({ ...vencida, estaVencida: false, estado: 'Pendiente', fechaVencimiento: '2026-12-10' }, HOY).startsWith('Vence '));
});

test('evento o tarea con fecha pasada sin fecha límite: se muestra la fecha, sin advertencia', () => {
  const pasada = entrada({ fechaInicio: '2026-11-30', estaAtrasada: true });
  const situacion = situacionAgenda(pasada, HOY);
  assert.equal(situacion.condicion, 'pasada');
  assert.ok(!/atrasad|venc/i.test(situacion.texto));
});

test('completadas y canceladas no llevan advertencias de plazo', () => {
  for (const estado of ['Completada', 'Cancelada']) {
    const conLimite = entrada({ estado, clase: 'Vencimiento', fechaInicio: '2026-11-20', fechaVencimiento: '2026-11-20', diasParaVencimiento: -14 });
    assert.equal(situacionAgenda(conLimite, HOY).condicion, null);
    assert.equal(situacionAgenda(entrada({ estado, fechaInicio: '2026-11-20' }), HOY).condicion, null);
  }
});

test('Próximas conserva su alcance: vencidas, con fecha pasada, futuras y sin fecha, de cualquier estado abierto', () => {
  const lista = [
    entrada({ entradaAgendaId: 1, clase: 'Vencimiento', fechaInicio: '2026-11-20', fechaVencimiento: '2026-11-20', diasParaVencimiento: -14, estaVencida: true }),
    entrada({ entradaAgendaId: 2, fechaInicio: '2026-11-30', estaAtrasada: true, estado: 'Pospuesta' }),
    entrada({ entradaAgendaId: 3, fechaInicio: HOY, estado: 'EnCurso' }),
    entrada({ entradaAgendaId: 4, fechaInicio: '2026-12-06' }),
    entrada({ entradaAgendaId: 5, fechaInicio: '2027-01-20' }),
    entrada({ entradaAgendaId: 6, fechaInicio: null }),
    entrada({ entradaAgendaId: 7, estado: 'Completada' }),
  ];
  const grupos = agruparPendientes(lista, HOY);
  assert.deepEqual(grupos.map(grupo => [grupo.id, grupo.entradas.map(item => item.entradaAgendaId)]), [
    ['pasadas', [1, 2]], ['hoy', [3]], ['proximos', [4]], ['despues', [5]], ['sin-fecha', [6]],
  ]);
  assert.ok(!grupos.some(grupo => /atrasad/i.test(grupo.titulo)));
});

test('posponer mueve la fecha límite real; si no hay, la fecha de la entrada', () => {
  const vencimiento = entrada({ clase: 'Vencimiento', fechaInicio: '2026-12-01', fechaVencimiento: '2026-12-10' });
  assert.equal(campoPosponer(vencimiento), 'vencimiento');
  assert.equal(fechaActualPosponer(vencimiento), '2026-12-10');
  assert.equal(nombreFechaPosponer(vencimiento), 'Fecha límite');
  assert.equal(campoPosponer({ ...vencimiento, clase: null }), 'vencimiento');
  assert.equal(campoPosponer({ ...vencimiento, clase: 'Tarea' }), 'inicio');
  assert.equal(campoPosponer(entrada()), 'inicio');
  assert.equal(campoPosponer(entrada({ fechaInicio: null })), 'sin-fecha');
});

test('una fecha de respaldo nunca se presenta como vencimiento y los seguimientos de cobro no se posponen', () => {
  const respaldo = entrada({ clase: 'Vencimiento', fechaInicio: '2026-12-01', fechaVencimiento: null });
  assert.equal(campoPosponer(respaldo), 'inicio');
  assert.equal(nombreFechaPosponer(respaldo), 'Fecha');
  assert.ok(!detallePosponer(respaldo, HOY).some(linea => /límite/.test(linea)));
  assert.equal(puedePosponerAgenda({ puedePosponer: true }, true), false);
});

test('la nueva fecha es posterior a la actual y no anterior a hoy (Argentina)', () => {
  const tarea = entrada({ fechaInicio: '2026-12-05', fechaVencimiento: '2026-12-20' });
  assert.equal(validarPosponer(tarea, '', HOY), 'Elegí la nueva fecha.');
  assert.equal(validarPosponer(tarea, '2026-02-30', HOY), 'Ingresá una fecha válida.');
  assert.match(validarPosponer(tarea, '2026-12-05', HOY), /posterior a la actual \(05\/12\)/);
  assert.match(validarPosponer(tarea, '2026-12-04', HOY), /posterior a la actual/);
  assert.match(validarPosponer(tarea, '2026-12-21', HOY), /Editar/);
  assert.equal(validarPosponer(tarea, '2026-12-06', HOY), null);
  assert.equal(fechaMinimaPosponer(tarea, HOY), '2026-12-06');
  const pasada = entrada({ fechaInicio: '2026-11-20' });
  assert.match(validarPosponer(pasada, '2026-12-03', HOY), /anterior a hoy/);
  assert.equal(validarPosponer(pasada, HOY, HOY), null);
  assert.equal(fechaMinimaPosponer(pasada, HOY), HOY);
  assert.equal(validarPosponer(entrada({ fechaInicio: null }), HOY, HOY), null);
  assert.match(validarPosponer(entrada({ fechaInicio: null }), '2026-12-01', HOY), /anterior a hoy/);
  assert.ok(detallePosponer(tarea, HOY).some(linea => linea.includes('20/12') && linea.includes('no cambia')));
});

test('vista previa de avisos (servidor): cuántos se mueven, se crean, quedan en el pasado y vistos sin cambios', () => {
  const vista = (extra = {}) => ({ fecha: '2026-12-15', campo: 'FechaInicio', fechaInicio: '2026-12-15', fechaFin: null, fechaVencimiento: null, avisosAMover: 2, avisosACrear: 0, avisosEnElPasado: 0, avisosVistosSinCambios: 1, ...extra });
  assert.deepEqual(textoAvisosPosponer(vista(), '2026-12-05'), ['Se mueven 2 avisos sin ver 10 días, a la misma hora.', 'El aviso ya visto no cambia.']);
  assert.deepEqual(textoAvisosPosponer(vista({ avisosAMover: 1, avisosVistosSinCambios: 3 }), '2026-12-14'), ['Se mueve 1 aviso sin ver 1 día, a la misma hora.', 'Los 3 avisos ya vistos no cambian.']);
  assert.deepEqual(textoAvisosPosponer(vista({ avisosAMover: 0, avisosACrear: 2, avisosVistosSinCambios: 0, campo: 'SinFecha' }), null), ['Se agregan 2 avisos predeterminados de su categoría.']);
  assert.deepEqual(textoAvisosPosponer(vista({ avisosAMover: 0, avisosVistosSinCambios: 0 }), '2026-12-05'), ['No hay avisos sin ver para mover.']);
  assert.equal(advertenciaAvisosPosponer(vista()), null);
  assert.equal(advertenciaAvisosPosponer(undefined), null);
  assert.match(advertenciaAvisosPosponer(vista({ avisosEnElPasado: 1 })), /^1 aviso queda con fecha pasada/);
  assert.match(advertenciaAvisosPosponer(vista({ avisosEnElPasado: 3 })), /^3 avisos quedan con fecha pasada/);
});

test('el filtro «Pendiente» trae todas las abiertas (soloAbiertas) y los cerrados se piden por estado', () => {
  const base = { busqueda: '', estado: '', tipoEntradaAgendaId: null, responsableId: null, cliente: null, caso: null, expediente: null, desde: '', hasta: '' };
  const pendiente = parametrosFiltrosAgenda({ ...base, estado: 'Pendiente' });
  assert.equal(pendiente.soloAbiertas, true); assert.equal(pendiente.estado, undefined);
  for (const anterior of ['EnCurso', 'Pospuesta']) assert.equal(parametrosFiltrosAgenda({ ...base, estado: anterior }).soloAbiertas, true);
  const completada = parametrosFiltrosAgenda({ ...base, estado: 'Completada' });
  assert.equal(completada.estado, 'Completada'); assert.equal(completada.soloAbiertas, undefined);
  assert.equal(parametrosFiltrosAgenda(base).soloAbiertas, undefined);
  assert.equal(parametrosFiltrosAgenda(base).estado, undefined);
});

test('posponer sólo se ofrece si la API lo informa', () => {
  assert.equal(puedePosponerAgenda({ puedePosponer: true }), true);
  assert.equal(puedePosponerAgenda({ puedePosponer: false }), false);
  assert.equal(puedePosponerAgenda({}), false);
});

test('errores de posponer en lenguaje claro', () => {
  assert.match(mensajeErrorPosponer([{ code: 'Agenda.SeguimientoRetiradoDeCobro', message: '' }]), /retirado o anulado/);
  assert.match(mensajeErrorPosponer([{ code: 'Agenda.PosponerEntradaCerrada', message: '' }]), /completada o cancelada/);
  assert.match(mensajeErrorPosponer([{ code: 'Agenda.PosponerPosteriorAlVencimiento', message: '' }]), /fecha límite/);
  assert.match(mensajeErrorPosponer([{ code: 'Agenda.PosponerSeguimientoCobro', message: '' }]), /cobro no se posponen/);
  assert.match(mensajeErrorPosponer([{ code: 'Agenda.PosponerGeneradaPorRegla', message: '' }]), /regla no se posponen/);
  assert.match(mensajeErrorPosponer([{ code: 'Agenda.PosponerFechaPasada', message: '' }]), /anterior a hoy/);
  assert.match(mensajeErrorPosponer([{ code: 'Agenda.PosponerFechaNoPosterior', message: '' }]), /posterior a la actual/);
  assert.match(mensajeErrorPosponer([{ code: 'Agenda.RecordatorioDuplicado', message: '' }]), /ya visto/);
  assert.match(mensajeErrorPosponer([{ code: 'Otro', message: '' }], 'Falló la red.'), /Falló la red/);
});
