import test from 'node:test';
import assert from 'node:assert/strict';
import { describirAdministrativos, describirClientes, estaVinculado } from '../src/features/expedientes/lib/vincularJudicial.ts';
import { destinoClienteCobro } from '../src/features/expedientes/lib/clienteCobro.ts';

const exp = extra => ({ expedienteId: 7, casos: [{ casoId: 1, titulo: 'Pérez - Reajuste' }], caratula: 'Pérez c/ ANSES', numeroExpediente: '123/2024', ...extra });
const cli = (id, nombreCompleto, extra) => ({ clienteId: id, nombre: '', apellido: '', nombreCompleto, dni: null, cuil: null, activo: true, esPrincipal: false, ...extra });
const linea = (clientes, clientePrincipalId = null) => describirClientes(destinoClienteCobro({ clientes, clientePrincipalId }));

test('identifica los judiciales ya vinculados al administrativo', () => {
  assert.equal(estaVinculado(exp(), 1, []), true);
  assert.equal(estaVinculado(exp(), 2, []), false);
  assert.equal(estaVinculado(exp(), 2, [7]), true);
});

test('con principal inequívoco muestra ese cliente y menciona los demás', () => {
  assert.deepEqual(linea([cli(1, 'Pérez, Juan', { dni: '20111222' })], 1), { etiqueta: 'Cliente', valor: 'Pérez, Juan (DNI 20111222)' });
  assert.deepEqual(linea([cli(2, 'Gómez, Ana'), cli(1, 'Pérez, Juan')], 1), { etiqueta: 'Cliente', valor: 'Pérez, Juan · también Gómez, Ana' });
  assert.equal(linea([cli(1, 'A'), cli(2, 'B'), cli(3, 'C'), cli(4, 'D')], 1).valor, 'A · y 3 clientes más');
});

test('un único cliente sin principal informado es inequívoco', () => {
  assert.deepEqual(linea([cli(5, 'Ruiz, Eva', { cuil: '27-1-3', activo: false })]), { etiqueta: 'Cliente', valor: 'Ruiz, Eva (CUIL 27-1-3) · inactivo' });
});

test('sin principal inequívoco lista los vinculados sin elegir uno', () => {
  assert.deepEqual(linea([cli(1, 'Pérez, Juan'), cli(2, 'Gómez, Ana')]), { etiqueta: '2 clientes, sin principal único', valor: 'Pérez, Juan · Gómez, Ana' });
});

test('sin clientes o con una API que no los informa', () => {
  assert.deepEqual(linea([]), { etiqueta: 'Cliente', valor: 'Sin cliente asociado' });
  assert.equal(describirClientes(null), null);
});

test('los administrativos siguen distinguiendo carátulas iguales', () => {
  assert.deepEqual(describirAdministrativos(exp()), { etiqueta: 'Administrativo', valor: 'Pérez - Reajuste' });
  assert.deepEqual(describirAdministrativos(exp({ casos: [] })), { etiqueta: 'Administrativo', valor: 'Sin administrativo vinculado' });
});
