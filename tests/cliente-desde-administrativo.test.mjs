import test from 'node:test';
import assert from 'node:assert/strict';
import {
  agregarClienteCreado, crearFormCasoInicial, crearRequestDesdeForm, esCasoFormValido, participacionPendiente, FORM_CASO_INICIAL,
} from '../src/features/casos/lib/casoForm.ts';

const nuevo = { clienteId: 50, nombreCompleto: 'Persona, Nueva', dni: '30111222', cuil: null };
const precargado = { clienteId: 7, nombreCompleto: 'Ficha, Cliente', dni: null, cuil: '20-1-3' };
const resumen = (f) => f.clientes.map((c) => [c.clienteId, c.tipoParticipacion, c.esPrincipal]);
const elegir = (f, clienteId, tipoParticipacion) => ({ ...f, clientes: f.clientes.map((c) => (c.clienteId === clienteId ? { ...c, tipoParticipacion } : c)) });
const marcarPrincipal = (f, clienteId) => ({ ...f, clientes: f.clientes.map((c) => ({ ...c, esPrincipal: c.clienteId === clienteId })) });

test('sin participantes: el nuevo entra como principal y Titular; el form queda válido', () => {
  const f = agregarClienteCreado({ ...FORM_CASO_INICIAL, titulo: 'Reajuste' }, nuevo);
  assert.deepEqual(f.clientes, [{ ...nuevo, tipoParticipacion: 'Titular', esPrincipal: true }]);
  assert.equal(esCasoFormValido(f), true);
});

test('participantes sin principal: el nuevo entra como principal y Titular, sin tocar a los demás', () => {
  const base = { ...FORM_CASO_INICIAL, titulo: 'X', clientes: [{ ...precargado, tipoParticipacion: 'Heredero', esPrincipal: false }] };
  const f = agregarClienteCreado(base, nuevo);
  assert.deepEqual(resumen(f), [[7, 'Heredero', false], [50, 'Titular', true]]);
  assert.equal(esCasoFormValido(f), true);
});

test('con principal: lo conserva y agrega al nuevo sin participación; exige elegirla', () => {
  const base = { ...FORM_CASO_INICIAL, titulo: 'X', clientes: [{ ...precargado, tipoParticipacion: 'Titular', esPrincipal: true }] };
  const f = agregarClienteCreado(base, nuevo);
  assert.deepEqual(resumen(f), [[7, 'Titular', true], [50, '', false]]);
  assert.equal(participacionPendiente(f.clientes[1]), true);
  assert.equal(esCasoFormValido(f), false, 'sin participación elegida no se puede guardar');
  // No asigna «Otro» por haber un Titular: cualquier elección explícita vale, incluso otro Titular.
  for (const tipo of ['Titular', 'Conyuge', 'Otro']) assert.equal(esCasoFormValido(elegir(f, 50, tipo)), true, tipo);
  assert.deepEqual(crearRequestDesdeForm(elegir(f, 50, 'Conyuge')).clientes, [
    { clienteId: 7, tipoParticipacion: 'Titular', esPrincipal: true },
    { clienteId: 50, tipoParticipacion: 'Conyuge', esPrincipal: false },
  ]);
});

test('desde la ficha: el precargado mantiene su condición de principal y el resto de los datos', () => {
  const base = { ...crearFormCasoInicial(precargado), titulo: 'Pensión', numeroBeneficio: '00-12' };
  const f = agregarClienteCreado(base, nuevo);
  assert.equal(f.titulo, 'Pensión');
  assert.equal(f.numeroBeneficio, '00-12');
  assert.deepEqual(resumen(f), [[7, 'Titular', true], [50, '', false]]);
});

test('cambio explícito del principal al nuevo: queda exactamente un principal y se conservan los roles', () => {
  const base = { ...crearFormCasoInicial(precargado), titulo: 'X' };
  const f = marcarPrincipal(elegir(agregarClienteCreado(base, nuevo), 50, 'Heredero'), 50);
  assert.deepEqual(resumen(f), [[7, 'Titular', false], [50, 'Heredero', true]]);
  assert.equal(esCasoFormValido(f), true);
  assert.equal(esCasoFormValido({ ...f, clientes: f.clientes.map((c) => ({ ...c, esPrincipal: true })) }), false, 'dos principales');
  assert.equal(esCasoFormValido({ ...f, clientes: f.clientes.map((c) => ({ ...c, esPrincipal: false })) }), false, 'ningún principal');
});

test('no duplica participantes ni muta el form original', () => {
  const base = { ...FORM_CASO_INICIAL, titulo: 'X', clientes: [
    { ...precargado, tipoParticipacion: 'Conyuge', esPrincipal: true },
    { ...nuevo, tipoParticipacion: 'Heredero', esPrincipal: false },
  ] };
  const copia = structuredClone(base);
  const f = agregarClienteCreado(base, nuevo);
  assert.deepEqual(base, copia);
  assert.deepEqual(resumen(f), [[7, 'Conyuge', true], [50, 'Heredero', false]]);
  assert.equal(esCasoFormValido({ ...base, clientes: [...base.clientes, { ...base.clientes[1] }] }), false, 'un mismo cliente dos veces no es válido');
});
