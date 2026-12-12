import test from 'node:test';
import assert from 'node:assert/strict';
import { addBarcode, syncQueue, storageKeyForBase, conflictMessage } from './inventory.mjs';

test('aísla inventarios por dirección canónica de API', () => {
  assert.equal(storageKeyForBase('HTTP://Example.COM:80/'), storageKeyForBase('http://example.com'));
  assert.notEqual(storageKeyForBase('http://example.com'), storageKeyForBase('https://example.com'));
  assert.notEqual(storageKeyForBase('http://example.com/api-a'), storageKeyForBase('http://example.com/api-b'));
  assert.throws(() => storageKeyForBase('not a URL'));
});

test('normaliza la dirección sin depender de la implementación global de URL', t => {
  t.mock.method(globalThis, 'URL', function () { throw new Error('URL no disponible'); });
  assert.equal(storageKeyForBase(' HTTPS://Ejemplo.test:443/Almacen/ '), '@ferrecontrol/inventario:https://ejemplo.test/Almacen');
  assert.notEqual(storageKeyForBase('http://10.0.2.2:3000'), storageKeyForBase('http://10.0.2.2:3001'));
  assert.throws(() => storageKeyForBase('http://ejemplo.test:99999'));
  assert.throws(() => storageKeyForBase('http://usuario:secreto@ejemplo.test'));
});

test('clasifica conflictos sin ocultar el mensaje del servidor', () => {
  assert.equal(conflictMessage({ code: 'STOCK_INSUFICIENTE', message: 'Stock insuficiente.' }), 'Stock insuficiente. Revisá el inventario físico y resolvé el movimiento pendiente.');
  assert.equal(conflictMessage({ code: 'CONFLICTO', message: 'El identificador ya existe.' }), 'El identificador ya existe.');
});

test('sincroniza en FIFO y conserva la cola hasta confirmar cada movimiento', async () => {
  let queue = [{ id: '1' }, { id: '2' }];
  const sent = [];
  await syncQueue(() => queue, async next => { queue = next; }, async item => { sent.push(item.id); });
  assert.deepEqual(sent, ['1', '2']);
  assert.deepEqual(queue, []);
});

test('un conflicto conserva la cabeza y bloquea movimientos posteriores', async () => {
  let queue = [{ id: '1' }, { id: '2' }];
  const sent = [];
  const result = await syncQueue(() => queue, async next => { queue = next; }, async item => {
    sent.push(item.id); throw Object.assign(new Error('Stock insuficiente'), { status: 409 });
  });
  assert.deepEqual(sent, ['1']);
  assert.deepEqual(queue, [{ id: '1' }, { id: '2' }]);
  assert.equal(result.conflict, true);
});

test('agrega un escaneo repetido a la fila existente', () => {
  const product = { id: 'p1', codigoBarras: '123', nombre: 'Martillo' };
  const once = addBarcode([], [product], '123');
  assert.deepEqual(addBarcode(once, [product], '123'), [{ product, cantidad: 2 }]);
  assert.deepEqual(addBarcode(once, [product], 'desconocido'), once);
});
