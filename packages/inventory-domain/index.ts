export type ProductInput = {
  sku: string;
  nombre: string;
  codigoBarras: string;
  categoria: string;
  costoCompra: number;
  precioVenta: number;
  stockMinimo: number;
  esPerecedero: boolean;
  fechaVencimiento: string | null;
};

export type Product = ProductInput & { id: string; stockActual: number; activo: boolean };
export type MovementInput = {
  id: string;
  productoId: string;
  tipo: 'entrada' | 'salida' | 'venta' | 'merma';
  cantidad: number;
  lote: string;
};

export type Validation<T> =
  | { ok: true; data: T }
  | { ok: false; errors: Partial<Record<keyof T, string>> };

function fields(input: unknown): Record<string, unknown> {
  return input && typeof input === 'object' && !Array.isArray(input)
    ? (input as Record<string, unknown>)
    : {};
}

const text = (value: unknown) => typeof value === 'string' ? value.trim() : '';
const number = (value: unknown) => typeof value === 'number' ? value : NaN;
const positiveInteger = (value: number) => Number.isSafeInteger(value) && value > 0;

function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

export function validateProduct(input: unknown): Validation<ProductInput> {
  const raw = fields(input);
  const sku = text(raw.sku).toUpperCase();
  const nombre = text(raw.nombre);
  const codigoBarras = text(raw.codigoBarras);
  const categoria = text(raw.categoria);
  const costoCompra = number(raw.costoCompra);
  const precioVenta = number(raw.precioVenta);
  const stockMinimo = number(raw.stockMinimo);
  const esPerecedero = raw.esPerecedero === true;
  const fechaVencimiento = esPerecedero ? text(raw.fechaVencimiento) : null;
  const errors: Partial<Record<keyof ProductInput, string>> = {};

  if (!/^[A-Z]{3}-\d{4}$/.test(sku)) errors.sku = 'Usá tres letras y cuatro dígitos (PRD-0000).';
  if (nombre.length < 4 || nombre.length > 80) errors.nombre = 'Ingresá entre 4 y 80 caracteres.';
  if (!codigoBarras) errors.codigoBarras = 'Ingresá el código de barras.';
  if (!categoria) errors.categoria = 'Ingresá la categoría.';
  if (!Number.isFinite(costoCompra) || costoCompra <= 0) errors.costoCompra = 'Ingresá un costo mayor a cero.';
  if (!Number.isFinite(precioVenta) || precioVenta <= 0) errors.precioVenta = 'Ingresá un precio mayor a cero.';
  else if (!errors.costoCompra && precioVenta <= costoCompra) errors.precioVenta = 'El precio debe superar el costo.';
  if (!positiveInteger(stockMinimo)) errors.stockMinimo = 'Ingresá un entero positivo.';
  if (typeof raw.esPerecedero !== 'boolean') errors.esPerecedero = 'Indicá si el producto es perecedero.';
  if (fechaVencimiento !== null && !isCalendarDate(fechaVencimiento)) {
    errors.fechaVencimiento = 'Ingresá una fecha de vencimiento válida.';
  }

  return Object.keys(errors).length ? { ok: false, errors } : {
    ok: true,
    data: { sku, nombre, codigoBarras, categoria, costoCompra, precioVenta, stockMinimo, esPerecedero, fechaVencimiento },
  };
}

export function validateMovement(input: unknown): Validation<MovementInput> {
  const raw = fields(input);
  const id = text(raw.id);
  const productoId = text(raw.productoId);
  const cantidad = number(raw.cantidad);
  const lote = text(raw.lote);
  const tipo = raw.tipo;
  const errors: Partial<Record<keyof MovementInput, string>> = {};

  if (!id) errors.id = 'Falta el identificador del movimiento.';
  if (!productoId) errors.productoId = 'Seleccioná un producto.';
  if (!positiveInteger(cantidad)) errors.cantidad = 'Ingresá un entero positivo.';
  if (!lote) errors.lote = 'Ingresá el lote.';
  if (tipo !== 'entrada' && tipo !== 'salida' && tipo !== 'venta' && tipo !== 'merma') {
    errors.tipo = 'Seleccioná un tipo de movimiento válido.';
    return { ok: false, errors };
  }
  return Object.keys(errors).length ? { ok: false, errors }
    : { ok: true, data: { id, productoId, tipo, cantidad, lote } };
}
