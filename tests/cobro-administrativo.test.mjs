import test from 'node:test';
import assert from 'node:assert/strict';
import {
  casoIdExistente, formDesdeBorrador, administrativosDeCobro, administrativosParaEnvio,
  puedeCrearAdministrativoCobro, resumenFilaCobro,
} from '../src/features/expedientes/lib/cobroAdministrativo.ts';
import { esCasoFormValido, crearRequestDesdeForm } from '../src/features/casos/lib/casoForm.ts';

const borrador = (extra = {}) => ({
  expedienteId: 10, administrativoCobroExistenteId: null,
  tipoExpedienteAdministrativoId: 10, tipoExpedienteAdministrativoNombre: 'SENTENCIA JUDICIAL',
  titulo: 'Pérez c/ ANSES', faseInterna: '', numeroExpedienteAnses: null, numeroBeneficio: null, tipoBeneficioId: null,
  clientes: [{ clienteId: 1, nombreCompleto: 'Pérez, Ana', dni: '1', cuil: null, tipoParticipacion: 'Titular', esPrincipal: true }],
  ...extra,
});

test('el 409 del alta devuelve el administrativo existente; otros errores no', () => {
  assert.equal(casoIdExistente({ status: 409, cuerpo: { errors: [], casoId: 30 } }), 30);
  assert.equal(casoIdExistente({ status: 400, cuerpo: { casoId: 30 } }), null);
  assert.equal(casoIdExistente({ status: 409, cuerpo: { errors: [] } }), null);
  assert.equal(casoIdExistente({ status: 409, cuerpo: { casoId: '30' } }), null);
  assert.equal(casoIdExistente(new Error('x')), null);
  assert.equal(casoIdExistente(null), null);
});

test('el borrador precarga cliente, carátula y tipo SENTENCIA JUDICIAL, y exige elegir la fase', () => {
  const form = formDesdeBorrador(borrador());
  assert.equal(form.titulo, 'Pérez c/ ANSES');
  assert.equal(form.tipoAdministrativo.id, 10);
  assert.equal(form.clientes[0].tipoParticipacion, 'Titular');
  assert.equal(esCasoFormValido(form), false, 'sin fase no es válido');
  const conFase = { ...form, faseInterna: 'Judicial' };
  assert.equal(esCasoFormValido(conFase), true);
  const request = crearRequestDesdeForm(conFase);
  assert.equal(request.tipoExpedienteAdministrativoId, 10);
  assert.deepEqual(request.clientes, [{ clienteId: 1, tipoParticipacion: 'Titular', esPrincipal: true }]);
});

test('sin principal inequívoco o sin clientes, el formulario no se puede guardar hasta completarlo', () => {
  const ambiguo = formDesdeBorrador(borrador({ clientes: [
    { clienteId: 1, nombreCompleto: 'A', dni: null, cuil: null, tipoParticipacion: 'Titular', esPrincipal: false },
    { clienteId: 2, nombreCompleto: 'B', dni: null, cuil: null, tipoParticipacion: 'Heredero', esPrincipal: false },
  ] }));
  assert.equal(esCasoFormValido({ ...ambiguo, faseInterna: 'Judicial' }), false);
  const vacio = formDesdeBorrador(borrador({ clientes: [] }));
  assert.deepEqual(vacio.clientes, []);
  assert.equal(esCasoFormValido({ ...vacio, faseInterna: 'Judicial' }), false);
});

test('solo los SENTENCIA JUDICIAL activos admiten envíos; el judicial 10 compartido no se duplica', () => {
  const casos = [
    { casoId: 10, titulo: 'Original', esSentenciaJudicial: false, activo: true },
    { casoId: 30, titulo: 'Cobro', esSentenciaJudicial: true, activo: true },
  ];
  assert.deepEqual(administrativosDeCobro(casos).map((c) => c.casoId), [30]);
  assert.deepEqual(administrativosParaEnvio(casos).map((c) => c.casoId), [30]);
  assert.equal(puedeCrearAdministrativoCobro({ activo: true, casos }), false);
  // Backend anterior sin el campo: no se toma ninguno como de cobro.
  assert.deepEqual(administrativosDeCobro([{ casoId: 1, titulo: 'x', activo: true }]), []);
});

test('se ofrece crear el administrativo de cobro solo en un judicial activo sin uno activo', () => {
  const original = { casoId: 10, titulo: 'Original', esSentenciaJudicial: false, activo: true };
  assert.equal(puedeCrearAdministrativoCobro({ activo: true, casos: [original] }), true);
  assert.equal(puedeCrearAdministrativoCobro({ activo: false, casos: [original] }), false);
  const cobroInactivo = { casoId: 30, titulo: 'Cobro', esSentenciaJudicial: true, activo: false };
  assert.equal(puedeCrearAdministrativoCobro({ activo: true, casos: [original, cobroInactivo] }), true);
  assert.deepEqual(administrativosParaEnvio([cobroInactivo]), []);
});

test('el resumen de la fila distingue sin judicial, sin envíos, vigentes y solo historial', () => {
  assert.equal(resumenFilaCobro({ judiciales: [], cantidadEnviosVigentes: 0 }), 'Sin judicial vinculado');
  assert.equal(resumenFilaCobro({ judiciales: [{ envios: [] }], cantidadEnviosVigentes: 0 }), 'Sin envíos registrados');
  assert.equal(resumenFilaCobro({ judiciales: [{ envios: [{}] }], cantidadEnviosVigentes: 1 }), '1 envío vigente');
  assert.equal(resumenFilaCobro({ judiciales: [{ envios: [{}, {}] }], cantidadEnviosVigentes: 2 }), '2 envíos vigentes');
  assert.equal(resumenFilaCobro({ judiciales: [{ envios: [{ estado: 'Retirado' }] }], cantidadEnviosVigentes: 0 }), 'Sin envíos vigentes (solo historial)');
});
