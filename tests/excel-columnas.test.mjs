import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EXPORTACION_ADMINISTRATIVOS,
  EXPORTACION_CLIENTES,
  EXPORTACION_JUDICIALES,
  alternarColumna,
  consultaExportacion,
  errorColumnasAplicadas,
  errorSeleccion,
  esCatalogoValido,
  seleccionInicial,
} from '../src/lib/exportaciones/columnas.ts';
import { COLUMNAS_COBRO_ACTUALES, EXPORTACION_COBRO } from '../src/lib/exportaciones/columnasCobro.ts';

const CATALOGO = [
  { clave: 'cliente', encabezado: 'Cliente', predeterminada: true },
  { clave: 'dni', encabezado: 'DNI', predeterminada: true },
  { clave: 'domicilio', encabezado: 'Domicilio', predeterminada: false },
  { clave: 'estado', encabezado: 'Estado', predeterminada: true },
];

test('Clientes, Administrativos y Judiciales tienen la selección activa; Cobro sigue con descarga directa', () => {
  for (const config of [EXPORTACION_CLIENTES, EXPORTACION_ADMINISTRATIVOS, EXPORTACION_JUDICIALES]) {
    assert.equal(config.seleccionEnServidor, true, config.titulo);
  }
  assert.equal(EXPORTACION_COBRO.seleccionEnServidor, false);
});

test('Cobro documenta solo sus 13 columnas actuales', () => {
  assert.deepEqual([...COLUMNAS_COBRO_ACTUALES], [
    'Clientes', 'Cliente principal', 'Carátula', 'N.º expediente', 'Documento', 'Fecha de envío',
    'Vencimiento', 'Fecha en Agenda (referencia)', 'Estado del seguimiento', 'Estado del judicial',
    'Retirado de cobro', 'Fecha de retiro', 'Retirado por']);
});

test('todas las columnas del catálogo arrancan marcadas, incluidas las no predeterminadas', () => {
  assert.deepEqual(seleccionInicial(CATALOGO), ['cliente', 'dni', 'domicilio', 'estado']);
});

test('alternar respeta el orden del catálogo y quitar todas deja la selección inválida', () => {
  let seleccion = alternarColumna(CATALOGO, [], 'estado', true);
  seleccion = alternarColumna(CATALOGO, seleccion, 'cliente', true);
  assert.deepEqual(seleccion, ['cliente', 'estado']);
  assert.deepEqual(alternarColumna(CATALOGO, seleccion, 'cliente', false), ['estado']);
  assert.ok(errorSeleccion([]));
  assert.equal(errorSeleccion(['estado']), undefined);
});

test('la consulta agrega columnas repetidas sin tocar los filtros originales', () => {
  const filtros = new URLSearchParams({ soloActivos: 'false', busqueda: 'Érica' });
  const consulta = consultaExportacion(filtros, ['cliente', 'dni']);
  assert.deepEqual(consulta.getAll('columnas'), ['cliente', 'dni']);
  assert.equal(consulta.get('busqueda'), 'Érica');
  assert.equal(consulta.get('soloActivos'), 'false');
  assert.equal(filtros.has('columnas'), false);
  assert.match(consulta.toString(), /columnas=cliente&columnas=dni/);
});

test('el archivo solo se acepta si X-Exportacion-Columnas coincide exactamente con lo pedido', () => {
  assert.equal(errorColumnasAplicadas('cliente,dni', ['cliente', 'dni']), undefined);
  assert.equal(errorColumnasAplicadas(' cliente , dni ', ['cliente', 'dni']), undefined);
  assert.ok(errorColumnasAplicadas(null, ['cliente']), 'sin encabezado: el servidor no aplicó la selección');
  assert.ok(errorColumnasAplicadas('cliente,dni,cuil', ['cliente', 'dni']), 'columnas de más');
  assert.ok(errorColumnasAplicadas('cliente', ['cliente', 'dni']), 'columnas de menos');
  assert.ok(errorColumnasAplicadas('dni,cliente', ['cliente', 'dni']), 'otro orden');
  assert.ok(errorColumnasAplicadas('', ['cliente']), 'encabezado vacío');
});

test('solo se acepta un catálogo con la forma del contrato', () => {
  assert.equal(esCatalogoValido(CATALOGO), true);
  for (const malo of [[], null, {}, [{ clave: 'x' }], [{ clave: '', encabezado: 'X', predeterminada: true }],
    [{ clave: 'x', encabezado: 'X', predeterminada: 'si' }]]) {
    assert.equal(esCatalogoValido(malo), false, JSON.stringify(malo));
  }
});
