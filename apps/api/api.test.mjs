import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { once } from 'node:events';
import { createApi } from './server.mjs';

const adminKey = 'admin-fixture-01';
const operatorKey = 'operator-fixture-01';
const data = {
  sku: 'PRD-0001', nombre: 'Martillo de goma', codigoBarras: '00001', categoria: 'Herramientas',
  costoCompra: 4, precioVenta: 8, stockMinimo: 1, esPerecedero: false, fechaVencimiento: null,
};
let api, base;

beforeEach(async () => {
  api = createApi({ adminKey, operatorKey, database: ':memory:' });
  api.listen(0, '127.0.0.1');
  await once(api, 'listening');
  base = `http://127.0.0.1:${api.address().port}/api`;
});
afterEach(async () => {
  await new Promise((resolve, reject) => api.close(error => error ? reject(error) : resolve()));
});

async function call(method, path, body, key = adminKey) {
  const response = await fetch(base + path, {
    method,
    headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return [response.status, response.status === 204 ? null : await response.json()];
}
const results = async path => (await call('GET', path))[1];

async function product(body = data) {
  const [status, json] = await call('POST', '/productos', body);
  assert.equal(status, 201);
  return json;
}
const movement = (id, productoId, tipo, cantidad = 1) => ({
  id, productoId, tipo, cantidad, lote: 'LOTE-1',
});

test('requires distinct configured credentials and a database', () => {
  assert.throws(() => createApi({ adminKey, operatorKey: adminKey, database: ':memory:' }));
  assert.throws(() => createApi({ adminKey, operatorKey, database: '' }));
  assert.throws(() => createApi({ operatorKey, database: ':memory:' }));
});

test('rejects malformed bodies without inserting a movement', async () => {
  const p = await product();
  const response = await fetch(base + '/movimientos', {
    method: 'POST', headers: { authorization: 'Bearer ' + operatorKey, 'content-type': 'application/json' }, body: '{',
  });
  assert.equal(response.status, 400);
  assert.equal((await response.json()).code, 'BODY_INVALIDO');
  assert.deepEqual(await results('/movimientos'), []);
  assert.equal((await results('/productos'))[0].stockActual, 0);
  assert.equal((await call('POST', '/movimientos', movement('after-invalid', p.id, 'entrada'), operatorKey))[0], 201);
});

test('rejects a reversal debit that exceeds stock without consuming its id', async () => {
  const p = await product();
  await call('POST', '/movimientos', movement('receipt', p.id, 'entrada'));
  await call('POST', '/movimientos', movement('sale', p.id, 'venta'));
  const [status, body] = await call('POST', '/movimientos/receipt/reversion', { id: 'inverse' });
  assert.equal(status, 409);
  assert.equal(body.code, 'STOCK_INSUFICIENTE');
  assert.deepEqual((await results('/movimientos')).map(m => m.id), ['receipt', 'sale']);
  assert.equal((await results('/productos'))[0].stockActual, 0);
  assert.equal((await call('POST', '/movimientos', movement('inverse', p.id, 'entrada')))[0], 201);
});

test('derives roles from the key and rejects forbidden catalog, adjustments, suppliers and financial requests', async () => {
  assert.deepEqual(await call('GET', '/session', undefined, operatorKey), [200, { role: 'operator' }]);
  assert.equal((await call('GET', '/productos', undefined, 'incorrect'))[0], 401);
  const p = await product();
  for (const [method, path, body] of [
    ['POST', '/productos', data], ['PUT', '/productos/' + p.id, { ...data, precioVenta: 99 }],
    ['DELETE', '/productos/' + p.id], ['POST', '/movimientos/abc/reversion', { id: 'inverse' }],
    ['GET', '/proveedores'], ['GET', '/reportes/valoracion'],
  ]) {
    assert.equal((await call(method, path, body, operatorKey))[0], 403);
  }
  assert.deepEqual(await results('/productos'), [p]);
  assert.deepEqual(await results('/movimientos'), []);
});

test('enforces uniqueness, retains identifiers and history after archiving', async () => {
  const p = await product();
  assert.equal((await call('POST', '/productos', { ...data, codigoBarras: '00002' }))[0], 409);
  assert.equal((await call('POST', '/productos', { ...data, sku: 'PRD-0002' }))[0], 409);
  assert.equal((await call('POST', '/movimientos', movement('saved', p.id, 'entrada')))[0], 201);
  assert.deepEqual(await call('DELETE', '/productos/' + p.id), [204, null]);
  assert.deepEqual(await results('/productos'), []);
  assert.deepEqual(await results('/productos/sku/PRD-0001'), { existe: true });
  assert.equal((await results('/movimientos'))[0].id, 'saved');
  assert.equal((await call('POST', '/productos', data))[0], 409);
});

test('stock comes only from the ledger; filters include the reorder boundary', async () => {
  const p = await product({ ...data, stockActual: 330 });
  assert.equal(p.stockActual, 0);
  assert.equal((await call('POST', '/movimientos', movement('receipt', p.id, 'entrada', 2), operatorKey))[0], 201);
  assert.deepEqual(await results('/productos?termino=martillo&categoria=Herramientas&soloCriticos=true'), []);
  assert.equal((await call('POST', '/movimientos', movement('debit', p.id, 'merma'), operatorKey))[0], 201);
  const filtered = await results('/productos?termino=martillo&categoria=Herramientas&soloCriticos=true');
  assert.equal(filtered[0].stockActual, 1);
  assert.equal((await call('PUT', '/productos/' + p.id, { ...data, stockActual: 500 }))[1].stockActual, 1);
  assert.equal((await call('PUT', '/productos/' + p.id, { ...data, sku: 'PRD-2222' }))[0], 409);
});

test('one concurrent debit wins; the rejected debit leaves the ledger untouched and retry is idempotent', async () => {
  const p = await product();
  await call('POST', '/movimientos', movement('receipt', p.id, 'entrada'));
  const requests = [movement('first', p.id, 'venta'), movement('second', p.id, 'salida')];
  const responses = await Promise.all(requests.map(body => call('POST', '/movimientos', body, operatorKey)));
  assert.deepEqual(responses.map(([status]) => status).sort(), [201, 409]);
  assert.equal(responses.find(([status]) => status === 409)[1].code, 'STOCK_INSUFICIENTE');
  const winner = responses.find(([status]) => status === 201)[1];
  const original = requests.find(request => request.id === winner.id);
  assert.deepEqual(await call('POST', '/movimientos', original, operatorKey), [200, winner]);
  assert.equal((await call('POST', '/movimientos', { ...original, cantidad: 5 }, operatorKey))[0], 409);
  assert.deepEqual((await results('/movimientos')).map(x => x.id), ['receipt', winner.id]);
  assert.equal((await results('/productos'))[0].stockActual, 0);
});

test('a confirmed movement can only be corrected by an auditable inverse', async () => {
  const p = await product();
  await call('POST', '/movimientos', movement('erroneous', p.id, 'entrada', 3));
  assert.equal((await call('DELETE', '/movimientos/erroneous'))[0], 404);
  assert.equal((await call('PUT', '/movimientos/erroneous', movement('erroneous', p.id, 'entrada', 7)))[0], 404);
  assert.equal((await call('POST', '/movimientos/erroneous/reversion', { id: 'inverse' }))[0], 201);
  assert.equal((await call('POST', '/movimientos/erroneous/reversion', { id: 'again' }))[0], 409);
  assert.deepEqual((await results('/movimientos')).map(x => [x.id, x.delta, x.reversaDe]),
    [['erroneous', 3, null], ['inverse', -3, 'erroneous']]);
  assert.equal((await results('/productos'))[0].stockActual, 0);
});

test('supervisor manages suppliers and reads valuation computed from stock', async () => {
  const [created, s] = await call('POST', '/proveedores', { nombre: 'Suministros SAC', contacto: 'ventas@example.test' });
  assert.equal(created, 201);
  assert.deepEqual(await results('/proveedores'), [s]);
  const changed = { ...s, nombre: 'Suministros del Centro' };
  assert.deepEqual(await call('PUT', '/proveedores/' + s.id, changed), [200, changed]);
  assert.deepEqual(await call('DELETE', '/proveedores/' + s.id), [204, null]);
  assert.deepEqual(await results('/proveedores'), []);
  const p = await product();
  await call('POST', '/movimientos', movement('receipt', p.id, 'entrada', 2));
  assert.deepEqual(await results('/reportes/valoracion'), { costoInventario: 8, valorVenta: 16, margenPotencial: 8 });
});
