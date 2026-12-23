import test from 'node:test';
import assert from 'node:assert/strict';
import {
  describirPlazo, leerCantidadPlazo, ordenarEnvios, nuevaClaveSolicitud, envioVigente, PLAZO_NO_REGISTRADO,
} from '../src/features/expedientes/lib/plazoCobro.ts';

test('describe el plazo con cantidad y tipo de días', () => {
  assert.equal(describirPlazo({ cantidad: 120, tipoDias: 'Judiciales' }), '120 días judiciales');
  assert.equal(describirPlazo({ cantidad: 30, tipoDias: 'Corridos' }), '30 días corridos');
  assert.equal(describirPlazo({ cantidad: 1, tipoDias: 'Corridos' }), '1 día corrido');
  assert.equal(describirPlazo({ cantidad: 1, tipoDias: 'Judiciales' }), '1 día judicial');
});

test('los envíos históricos sin plazo dicen «Plazo no registrado», no inventan 120', () => {
  assert.equal(PLAZO_NO_REGISTRADO, 'Plazo no registrado');
  assert.equal(describirPlazo(null), 'Plazo no registrado');
  assert.equal(describirPlazo(undefined), 'Plazo no registrado');
});

test('la cantidad acepta enteros entre 1 y 3650', () => {
  assert.deepEqual(leerCantidadPlazo('30'), { cantidad: 30 });
  assert.deepEqual(leerCantidadPlazo(' 120 '), { cantidad: 120 });
  assert.deepEqual(leerCantidadPlazo('1'), { cantidad: 1 });
  assert.deepEqual(leerCantidadPlazo('3650'), { cantidad: 3650 });
  for (const malo of ['', '  ', '0', '3651', '-5', '1.5', '1e2', 'abc', '12a']) {
    assert.ok(leerCantidadPlazo(malo).error, `debería rechazar «${malo}»`);
  }
});

test('ordena vigentes por vencimiento y después el historial por envío más reciente', () => {
  const e = (envioCobroExpedienteId, estado, fechaEnvio, fechaSeguimiento) => ({ envioCobroExpedienteId, estado, fechaEnvio, fechaSeguimiento });
  const envios = [
    e(1, 'Retirado', '2026-11-24', '2027-05-13'),
    e(2, 'Vigente', '2026-12-01', '2027-06-01'),
    e(3, 'Anulado', '2026-12-10', '2027-01-09'),
    e(4, 'Vigente', '2026-12-20', '2027-01-19'),
  ];
  assert.deepEqual(ordenarEnvios(envios).map((x) => x.envioCobroExpedienteId), [4, 2, 3, 1]);
  // No muta el original.
  assert.deepEqual(envios.map((x) => x.envioCobroExpedienteId), [1, 2, 3, 4]);
});

test('solo el envío vigente tiene plazo en curso', () => {
  assert.equal(envioVigente({ estado: 'Vigente' }), true);
  assert.equal(envioVigente({ estado: 'Anulado' }), false);
  assert.equal(envioVigente({ estado: 'Retirado' }), false);
});

test('la clave de solicitud es única y entra en 100 caracteres', () => {
  const a = nuevaClaveSolicitud();
  const b = nuevaClaveSolicitud();
  assert.notEqual(a, b);
  assert.ok(a.length <= 100);
});
