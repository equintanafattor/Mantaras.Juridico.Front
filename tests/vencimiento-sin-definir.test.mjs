import test from 'node:test';
import assert from 'node:assert/strict';
import { describirPlazoSeguimiento, faltaVencimientoSeguimiento, seguimientoVencidoConfirmado } from '../src/features/expedientes/lib/cobro.ts';

const envio = (extra = {}) => ({
  estado: 'Vigente', fechaSeguimiento: '2026-11-20', fechaVencimiento: '2026-11-20', estadoSeguimiento: 'Pendiente',
  diasParaSeguimiento: -10, seguimientoVencido: true, ...extra,
});

test('sin vencimiento, la fecha de respaldo nunca se presenta como plazo', () => {
  for (const [dias, vencido] of [[-10, true], [-1, true], [0, false], [1, false], [30, false]]) {
    const caso = envio({ fechaVencimiento: null, diasParaSeguimiento: dias, seguimientoVencido: vencido });
    assert.equal(faltaVencimientoSeguimiento(caso), true);
    assert.equal(seguimientoVencidoConfirmado(caso), false);
    assert.equal(describirPlazoSeguimiento(caso), null);
  }
});

test('con vencimiento cargado se muestra como siempre', () => {
  assert.equal(seguimientoVencidoConfirmado(envio()), true);
  assert.equal(describirPlazoSeguimiento(envio()), 'Venció hace 10 días');
  assert.equal(describirPlazoSeguimiento(envio({ diasParaSeguimiento: 0, seguimientoVencido: false })), 'Vence hoy');
  assert.equal(describirPlazoSeguimiento(envio({ diasParaSeguimiento: 3, seguimientoVencido: false })), 'Faltan 3 días');
});

test('una API anterior no envía el campo y su fecha siempre es real', () => {
  const anterior = envio();
  delete anterior.fechaVencimiento;
  assert.equal(faltaVencimientoSeguimiento(anterior), false);
  assert.equal(seguimientoVencidoConfirmado(anterior), true);
  assert.equal(describirPlazoSeguimiento(anterior), 'Venció hace 10 días');
});

test('un seguimiento cerrado no muestra plazo, tenga o no vencimiento', () => {
  for (const fechaVencimiento of ['2026-11-20', null]) {
    const cerrado = envio({ fechaVencimiento, estadoSeguimiento: 'Completada', seguimientoVencido: false });
    assert.equal(describirPlazoSeguimiento(cerrado), null);
    assert.equal(seguimientoVencidoConfirmado(cerrado), false);
  }
});

test('un envío anulado o retirado es historial y no muestra plazo en curso', () => {
  for (const estado of ['Anulado', 'Retirado']) {
    assert.equal(describirPlazoSeguimiento(envio({ estado, diasParaSeguimiento: 5, seguimientoVencido: false })), null);
  }
});
