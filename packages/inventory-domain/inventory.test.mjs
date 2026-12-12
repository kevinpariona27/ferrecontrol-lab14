import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateMovement, validateProduct } from './index.ts';

const product = {
  sku: 'PRD-0000', nombre: 'Cinta métrica', codigoBarras: '0123456789012',
  categoria: 'Herramientas', costoCompra: 4.5, precioVenta: 8,
  stockMinimo: 2, esPerecedero: false, fechaVencimiento: null,
};

test('accepts a valid product and ignores unauthorised inventory fields', () => {
  assert.deepEqual(validateProduct({ ...product, stockActual: 55 }), { ok: true, data: product });
});

test('rejects invalid SKU, name length and missing barcode', () => {
  const invalid = validateProduct({ ...product, sku: 'x', nombre: 'abc', codigoBarras: '' });
  assert.equal(invalid.ok, false);
  assert.deepEqual(Object.keys(invalid.errors).sort(), ['codigoBarras', 'nombre', 'sku']);
  assert.equal(validateProduct({ ...product, nombre: 'x'.repeat(80) }).ok, true);
  assert.ok(validateProduct({ ...product, nombre: 'x'.repeat(81) }).errors.nombre);
});

test('requires positive prices and a selling price strictly above cost', () => {
  assert.ok(validateProduct({ ...product, costoCompra: 0 }).errors.costoCompra);
  assert.ok(validateProduct({ ...product, precioVenta: 0 }).errors.precioVenta);
  assert.ok(validateProduct({ ...product, precioVenta: 4.5 }).errors.precioVenta);
  assert.ok(validateProduct({ ...product, precioVenta: 4 }).errors.precioVenta);
});

test('requires positive integer minimum stock', () => {
  assert.ok(validateProduct({ ...product, stockMinimo: 0 }).errors.stockMinimo);
  assert.ok(validateProduct({ ...product, stockMinimo: 1.5 }).errors.stockMinimo);
});

test('requires a calendar date for perishables and clears it otherwise', () => {
  assert.ok(validateProduct({ ...product, esPerecedero: true }).errors.fechaVencimiento);
  assert.ok(validateProduct({ ...product, esPerecedero: true, fechaVencimiento: '2027-02-29' }).errors.fechaVencimiento);
  const date = '2027-08-15';
  const valid = validateProduct({ ...product, esPerecedero: true, fechaVencimiento: date });
  assert.equal(valid.data?.fechaVencimiento, date);
  assert.equal(validateProduct({ ...product, fechaVencimiento: date }).data?.fechaVencimiento, null);
});

test('accepts a positive movement with a batch and rejects malformed quantities and batches', () => {
  const movement = { id: 'm1', productoId: 'p1', tipo: 'entrada', cantidad: 2, lote: 'LOTE-01' };
  assert.deepEqual(validateMovement(movement), { ok: true, data: movement });
  assert.ok(validateMovement({ ...movement, cantidad: -1 }).errors.cantidad);
  assert.ok(validateMovement({ ...movement, cantidad: 1.5 }).errors.cantidad);
  assert.ok(validateMovement({ ...movement, lote: '' }).errors.lote);
});
