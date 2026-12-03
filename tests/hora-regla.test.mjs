import test from 'node:test';
import assert from 'node:assert/strict';
import { horaReglaParaCampo, mostrarHoraRegla, normalizarHoraRegla } from '../src/features/agenda/lib/horaRegla.ts';

test('la hora de la regla conserva los minutos', () => {
  for (const [texto, esperado] of [['08:30', '08:30'], ['14:45', '14:45'], ['0830', '08:30'], ['830', '08:30'], ['8:30', '08:30'], ['8.30', '08:30'], ['8h30', '08:30'], ['14:45:00', '14:45'], ['14', '14:00'], ['  09:05 hs', '09:05'], ['', '']]) {
    assert.equal(normalizarHoraRegla(texto), esperado, texto);
  }
});

test('rechaza horas imposibles o ambiguas', () => {
  for (const malo of ['24:00', '12:60', '8:3', 'abc', '12:30:61', '123456']) assert.equal(normalizarHoraRegla(malo), undefined, malo);
});

test('el campo y el listado muestran horas y minutos, sin segundos', () => {
  assert.equal(horaReglaParaCampo('14:45:00'), '14:45');
  assert.equal(horaReglaParaCampo(null), '');
  assert.equal(mostrarHoraRegla('08:30:00'), '08:30');
});
