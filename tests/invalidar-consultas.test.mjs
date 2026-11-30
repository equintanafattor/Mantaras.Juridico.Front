import test from 'node:test';
import assert from 'node:assert/strict';
import { notifyManager, onlineManager, QueryClient, QueryObserver } from '@tanstack/react-query';
import { invalidarConsultas } from '../src/features/agenda/lib/invalidarConsultas.ts';

const CLAVES = [['agenda'], ['panel'], ['expedientes']];
const pausa = (ms = 20) => new Promise((resolver) => setTimeout(resolver, ms));

/** Consulta observada cuyos pedidos se responden a mano, en el orden que haga falta. */
function preparar(t, queryKey, opciones = {}) {
  const cliente = opciones.cliente ?? new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000 } } });
  const pedidos = [];
  const queryFn = ({ signal }) => new Promise((responder, fallar) => {
    const pedido = { responder, fallar, cancelado: false };
    signal.addEventListener('abort', () => { pedido.cancelado = true; });
    pedidos.push(pedido);
  });
  const observador = new QueryObserver(cliente, { queryKey, queryFn, ...opciones.consulta });
  const vistos = [];
  // Igual que useQuery: el aviso llega agrupado y React lee el estado actual, no cada cambio intermedio.
  const anotar = () => { const r = observador.getCurrentResult(); vistos.push({ status: r.status, isLoading: r.isLoading, data: r.data }); };
  const dejar = observador.subscribe(notifyManager.batchCalls(anotar));
  t.after(() => { dejar(); cliente.clear(); });
  return { cliente, pedidos, observador, queryFn, vistos, actual: () => observador.getCurrentResult() };
}

for (const queryKey of [['agenda', 'tipos-entrada', 'listado', {}], ['agenda', 'pendientes'], ['panel', 'resumen'], ['expedientes', 'cobro', 1]]) {
  test(`${queryKey.join('/')}: la respuesta pedida antes de guardar no pisa la nueva`, async (t) => {
    const c = preparar(t, queryKey);
    const listo = invalidarConsultas(c.cliente, CLAVES);
    assert.equal(c.pedidos.length, 2);
    assert.equal(c.pedidos[0].cancelado, true);
    c.pedidos[1].responder('nuevo'); await listo;
    c.pedidos[0].responder('viejo'); await pausa();
    assert.equal(c.actual().data, 'nuevo');
    assert.equal(c.cliente.getQueryState(queryKey).isInvalidated, false);
  });
}

test('tampoco si la respuesta vieja llega primero', async (t) => {
  const c = preparar(t, ['panel', 'resumen']);
  const listo = invalidarConsultas(c.cliente, CLAVES);
  c.pedidos[0].responder('viejo'); await pausa();
  assert.equal(c.actual().data, undefined);
  c.pedidos[1].responder('nuevo'); await listo;
  assert.equal(c.actual().data, 'nuevo');
});

test('al reemplazarla sigue cargando: nunca queda vacía ni muestra un error falso', async (t) => {
  const c = preparar(t, ['panel', 'resumen']);
  await pausa();
  const listo = invalidarConsultas(c.cliente, CLAVES);
  assert.equal(c.actual().isLoading, true, 'sin un instante inactivo');
  await pausa();
  c.pedidos[1].responder('nuevo'); await listo; await pausa();
  assert.ok(c.vistos.length >= 2);
  assert.ok(c.vistos.every((r) => r.isLoading || r.data === 'nuevo'), JSON.stringify(c.vistos));
  assert.ok(c.vistos.every((r) => r.status !== 'error'));
});

test('búsqueda nueva con la lista anterior a la vista (placeholderData)', async (t) => {
  const c = preparar(t, ['expedientes', 'cobro', ''], { consulta: { placeholderData: (previo) => previo } });
  c.pedidos[0].responder('lista anterior'); await pausa();
  c.observador.setOptions({ queryKey: ['expedientes', 'cobro', 'Ana'], queryFn: c.queryFn, placeholderData: (previo) => previo });
  assert.equal(c.actual().data, 'lista anterior');
  assert.equal(c.actual().isPlaceholderData, true);
  const listo = invalidarConsultas(c.cliente, CLAVES);
  assert.equal(c.pedidos[1].cancelado, true);
  assert.equal(c.actual().data, 'lista anterior', 'la lista anterior no desaparece');
  c.pedidos[2].responder('nuevo'); await listo;
  c.pedidos[1].responder('viejo'); await pausa();
  assert.equal(c.actual().data, 'nuevo');
  assert.equal(c.actual().isPlaceholderData, false);
});

test('con datos ya cargados los mantiene a la vista mientras actualiza', async (t) => {
  const c = preparar(t, ['agenda', 'listado']);
  c.pedidos[0].responder('anterior'); await pausa();
  const listo = invalidarConsultas(c.cliente, CLAVES);
  assert.deepEqual([c.actual().data, c.actual().isLoading, c.pedidos.length], ['anterior', false, 2]);
  c.pedidos[1].responder('nuevo'); await listo;
  assert.equal(c.actual().data, 'nuevo');
});

test('no toca consultas de otras claves, como la vista previa de feriados', async (t) => {
  for (const queryKey of [['importacion-feriados', 'vista-previa', 2027], ['clientes']]) {
    const c = preparar(t, queryKey);
    await invalidarConsultas(c.cliente, CLAVES);
    assert.deepEqual([c.pedidos.length, c.pedidos[0].cancelado], [1, false]);
    c.pedidos[0].responder('ok'); await pausa();
    assert.equal(c.actual().data, 'ok');
  }
});

test('dos guardados seguidos: sólo vale el último pedido', async (t) => {
  const c = preparar(t, ['agenda', 'pendientes']);
  const listos = [invalidarConsultas(c.cliente, CLAVES), invalidarConsultas(c.cliente, CLAVES)];
  assert.deepEqual(c.pedidos.map((p) => p.cancelado), [true, true, false]);
  c.pedidos[2].responder('último'); await Promise.all(listos);
  c.pedidos[1].responder('intermedio'); c.pedidos[0].responder('viejo'); await pausa();
  assert.equal(c.actual().data, 'último');
});

test('registrar un envío de cobro invalida expedientes antes de usar el hook: no queda trabado', async (t) => {
  const c = preparar(t, ['expedientes', 'cobro', 1]);
  const listo = Promise.all([c.cliente.invalidateQueries({ queryKey: ['expedientes'] }), invalidarConsultas(c.cliente, CLAVES)]);
  c.pedidos.at(-1).responder('nuevo'); await listo;
  c.pedidos[0].responder('viejo'); await pausa();
  assert.equal(c.actual().data, 'nuevo');
});

test('si falla la consulta nueva, muestra el error real y se puede reintentar', async (t) => {
  const c = preparar(t, ['agenda', 'pendientes']);
  const listo = invalidarConsultas(c.cliente, CLAVES);
  c.pedidos[1].fallar(new Error('sin servicio')); await listo;
  c.pedidos[0].responder('viejo'); await pausa();
  assert.deepEqual([c.actual().status, c.actual().error.message], ['error', 'sin servicio']);
  const reintento = c.observador.refetch();
  c.pedidos[2].responder('nuevo'); await reintento;
  assert.equal(c.actual().data, 'nuevo');
});

test('una consulta que se deshabilitó mientras cargaba no guarda lo viejo y vuelve a pedirlo al habilitarse', async (t) => {
  const queryKey = ['agenda', 'relaciones', 'cliente'];
  const c = preparar(t, queryKey);
  c.observador.setOptions({ queryKey, queryFn: c.queryFn, enabled: false });
  await invalidarConsultas(c.cliente, CLAVES);
  c.pedidos[0].responder('viejo'); await pausa();
  assert.deepEqual([c.actual().data, c.actual().fetchStatus, c.pedidos.length], [undefined, 'idle', 1]);
  c.observador.setOptions({ queryKey, queryFn: c.queryFn, enabled: true });
  assert.equal(c.pedidos.length, 2);
  c.pedidos[1].responder('nuevo'); await pausa();
  assert.equal(c.actual().data, 'nuevo');
});

test('sin conexión no bloquea y, al volver, carga normalmente', async (t) => {
  t.after(() => onlineManager.setOnline(true));
  onlineManager.setOnline(false);
  const c = preparar(t, ['agenda', 'pendientes']);
  // Igual que QueryClientProvider: reanuda las consultas pausadas cuando vuelve la conexión.
  c.cliente.mount(); t.after(() => c.cliente.unmount());
  assert.equal(c.actual().fetchStatus, 'paused');
  await invalidarConsultas(c.cliente, CLAVES);
  assert.deepEqual([c.actual().fetchStatus, c.pedidos.length], ['paused', 0]);
  onlineManager.setOnline(true); await pausa();
  assert.equal(c.pedidos.length, 1);
  c.pedidos[0].responder('nuevo'); await pausa();
  assert.equal(c.actual().data, 'nuevo');
});
