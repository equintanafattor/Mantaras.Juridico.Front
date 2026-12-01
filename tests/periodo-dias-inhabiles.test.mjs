import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_DIAS_PERIODO, diasDelPeriodo, errorPeriodoInhabil, mensajePeriodoInhabil, requestDiaInhabil, requestPeriodoInhabil, textoPeriodo } from '../src/features/agenda/lib/diasInhabilesAgenda.ts';

const resultado = (extra) => ({ fechaDesde: '2027-01-01', fechaHasta: '2027-01-31', totalDias: 31, agregados: 31, omitidosActivos: 0, omitidosInactivos: 0, omitidos: [], ...extra });

test('la cantidad incluye las dos puntas', () => {
  assert.deepEqual(diasDelPeriodo('2027-01-01', '2027-01-31'), { dias: 31 });
  assert.deepEqual(diasDelPeriodo('2027-01-01', '2027-01-01'), { dias: 1 });
  assert.deepEqual(diasDelPeriodo('2026-12-28', '2027-01-03'), { dias: 7 });
  assert.deepEqual(diasDelPeriodo('2027-02-01', '2027-03-01'), { dias: 29 });
  assert.deepEqual(diasDelPeriodo('2028-02-01', '2028-03-01'), { dias: 30 });
});

test('no hay cantidad ni error mientras falte una fecha', () => {
  assert.equal(diasDelPeriodo('', '2027-01-31'), undefined);
  assert.equal(diasDelPeriodo('2027-01-01', ''), undefined);
});

test('rechaza fechas invertidas, inexistentes y períodos más largos que el máximo del backend', () => {
  assert.match(diasDelPeriodo('2027-01-02', '2027-01-01').error, /anterior/);
  assert.match(diasDelPeriodo('2027-02-30', '2027-03-01').error, /válidas/);
  assert.deepEqual(diasDelPeriodo('2028-01-01', '2028-12-31'), { dias: MAX_DIAS_PERIODO });
  assert.match(diasDelPeriodo('2027-01-01', '2028-01-02').error, /367 días.*366/);
});

test('el request del período usa los nombres del contrato y recorta la descripción', () => {
  assert.deepEqual(requestPeriodoInhabil({ desde: '2027-01-01', hasta: '2027-01-31', descripcion: '  Feria  ' }), { fechaDesde: '2027-01-01', fechaHasta: '2027-01-31', descripcion: 'Feria' });
  assert.throws(() => requestPeriodoInhabil({ desde: '2027-01-01', hasta: '', descripcion: 'Feria' }), /Desde y Hasta/);
  assert.throws(() => requestPeriodoInhabil({ desde: '2027-01-02', hasta: '2027-01-01', descripcion: 'Feria' }), /anterior/);
  assert.throws(() => requestPeriodoInhabil({ desde: '2027-01-01', hasta: '2027-01-31', descripcion: '   ' }), /descripción/);
});

test('la carga de un solo día valida como antes', () => {
  assert.deepEqual(requestDiaInhabil({ fecha: ' 2027-01-01 ', descripcion: ' Asueto ' }), { fecha: '2027-01-01', descripcion: 'Asueto' });
  assert.throws(() => requestDiaInhabil({ fecha: '0001-01-01', descripcion: 'x' }), /fecha válida/);
  assert.throws(() => requestDiaInhabil({ fecha: '2027-01-01', descripcion: 'x'.repeat(301) }), /300/);
});

test('el resumen usa las cantidades del backend y distingue los inactivos', () => {
  assert.equal(mensajePeriodoInhabil(resultado({ agregados: 28, omitidosActivos: 2, omitidosInactivos: 1 }), 2027), '01/01/2027 al 31/01/2027: 28 días agregados y 3 omitidos (1 inactivo que no se reactivó).');
  assert.equal(mensajePeriodoInhabil(resultado({ agregados: 1, omitidosActivos: 1 })), '01/01/2027 al 31/01/2027: 1 día agregado y 1 omitido.');
  assert.equal(textoPeriodo('2027-01-01', '2027-01-01'), '01/01/2027');
});

test('el resumen avisa si el filtro de año deja días afuera', () => {
  assert.match(mensajePeriodoInhabil(resultado(), 2026), /sólo 2026/);
  assert.match(mensajePeriodoInhabil(resultado({ fechaDesde: '2026-12-28' }), 2027), /sólo 2027/);
  assert.doesNotMatch(mensajePeriodoInhabil(resultado(), 2027), /cambiá el año/);
  assert.doesNotMatch(mensajePeriodoInhabil(resultado({ fechaDesde: '2026-12-28' }), undefined), /cambiá el año/);
});

test('si no se sabe si se guardó, aclara que reintentar no duplica', () => {
  const api = (status) => Object.assign(new Error('Mensaje de la API.'), { status });
  assert.match(errorPeriodoInhabil(new TypeError('Failed to fetch')), /No pudimos confirmar.*no se duplican/);
  assert.match(errorPeriodoInhabil(api(500)), /^Mensaje de la API\. .*no se duplican/);
  assert.equal(errorPeriodoInhabil(api(400)), 'Mensaje de la API.');
});
