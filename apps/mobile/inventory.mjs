export function canonicalBase(base) {
  const match = /^(https?):\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)*)(?::(\d+))?((?:\/[a-z0-9._~-]+)*\/*)$/i.exec(base.trim());
  if (!match) throw new Error('Dirección de API inválida.');
  const [, protocol, host, port, path] = match;
  const scheme = protocol.toLowerCase();
  const portNumber = port === undefined ? (scheme === 'https' ? 443 : 80) : Number(port);
  if (portNumber < 1 || portNumber > 65535 || path.split('/').some(segment => segment === '.' || segment === '..')) {
    throw new Error('Dirección de API inválida.');
  }
  const defaultPort = scheme === 'https' ? 443 : 80;
  return `${scheme}://${host.toLowerCase()}${portNumber === defaultPort ? '' : `:${portNumber}`}${path.replace(/\/+$/, '')}`;
}

export function storageKeyForBase(base) {
  return `@ferrecontrol/inventario:${canonicalBase(base)}`;
}

export function conflictMessage(error) {
  return error?.code === 'STOCK_INSUFICIENTE'
    ? `${error.message} Revisá el inventario físico y resolvé el movimiento pendiente.`
    : error?.message || 'Conflicto en el movimiento pendiente.';
}

export function addBarcode(count, catalog, barcode) {
  const product = catalog.find(item => item.codigoBarras === barcode);
  if (!product) return count;
  const existing = count.find(row => row.product.id === product.id);
  return existing ? count.map(row => row.product.id === product.id ? { ...row, cantidad: row.cantidad + 1 } : row)
    : [...count, { product, cantidad: 1 }];
}

export async function syncQueue(getQueue, saveQueue, send) {
  while (getQueue().length) {
    try {
      await send(getQueue()[0]);
    } catch (error) {
      return { conflict: error?.status === 409, error };
    }
    await saveQueue(getQueue().slice(1));
  }
  return { conflict: false };
}
