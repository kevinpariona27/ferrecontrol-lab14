import { createServer } from 'node:http';
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { validateProduct, validateMovement } from '../../packages/inventory-domain/index.ts';

const digest = key => createHash('sha256').update(key).digest();
const error = (status, code, message, errors) => Object.assign(new Error(message), { status, code, errors });
const notFound = () => error(404, 'NOT_FOUND', 'Recurso no encontrado.');
const conflict = message => error(409, 'CONFLICTO', message);

export function createApi({ adminKey, operatorKey, database } = {}) {
  if (typeof adminKey !== 'string' || !adminKey || typeof operatorKey !== 'string' || !operatorKey || adminKey === operatorKey || typeof database !== 'string' || !database) {
    throw new Error('Se requieren claves distintas y una base de datos.');
  }
  const adminDigest = digest(adminKey), operatorDigest = digest(operatorKey);
  const db = new DatabaseSync(database);
  db.exec(`PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS products (id TEXT PRIMARY KEY, sku TEXT NOT NULL UNIQUE, nombre TEXT NOT NULL, codigoBarras TEXT NOT NULL UNIQUE, categoria TEXT NOT NULL, costoCompra REAL NOT NULL, precioVenta REAL NOT NULL, stockMinimo INTEGER NOT NULL, esPerecedero INTEGER NOT NULL, fechaVencimiento TEXT, activo INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS movements (id TEXT PRIMARY KEY, productoId TEXT NOT NULL REFERENCES products(id), tipo TEXT NOT NULL, cantidad INTEGER NOT NULL, lote TEXT NOT NULL, delta INTEGER NOT NULL, fecha TEXT NOT NULL, reversaDe TEXT UNIQUE REFERENCES movements(id));
    CREATE TABLE IF NOT EXISTS suppliers (id TEXT PRIMARY KEY, nombre TEXT NOT NULL, contacto TEXT NOT NULL);`);
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  const productQuery = `SELECT p.*, COALESCE((SELECT SUM(delta) FROM movements m WHERE m.productoId=p.id),0) AS stockActual FROM products p`;
  const productView = row => row && ({ ...row, esPerecedero: !!row.esPerecedero, activo: !!row.activo });
  const movementView = row => row && ({ ...row });
  const transaction = fn => {
    db.exec('BEGIN IMMEDIATE');
    try { const result = fn(); db.exec('COMMIT'); return result; }
    catch (e) { db.exec('ROLLBACK'); throw e; }
  };
  const stock = id => get('SELECT COALESCE(SUM(delta),0) AS total FROM movements WHERE productoId=?', id).total;
  const insertMovement = m => run('INSERT INTO movements (id,productoId,tipo,cantidad,lote,delta,fecha,reversaDe) VALUES (?,?,?,?,?,?,?,?)', m.id, m.productoId, m.tipo, m.cantidad, m.lote, m.delta, m.fecha, m.reversaDe);
  const checkStock = (id, delta) => { if (delta < 0 && stock(id) + delta < 0) throw error(409, 'STOCK_INSUFICIENTE', 'Stock insuficiente.'); };
  const readBody = async req => {
    let body = '';
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 1024 * 1024) throw error(400, 'BODY_INVALIDO', 'Cuerpo inválido.');
    }
    try {
      const value = JSON.parse(body);
      if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
      return value;
    } catch { throw error(400, 'BODY_INVALIDO', 'Cuerpo JSON inválido.'); }
  };
  const validated = (validator, body) => {
    const result = validator(body);
    if (!result.ok) throw error(400, 'VALIDACION', 'Datos inválidos.', result.errors);
    return result.data;
  };
  const supplierInput = body => {
    if (typeof body.nombre !== 'string' || !body.nombre.trim() || typeof body.contacto !== 'string' || !body.contacto.trim()) throw error(400, 'VALIDACION', 'Datos inválidos.');
    return { nombre: body.nombre.trim(), contacto: body.contacto.trim() };
  };
  const server = createServer(async (req, res) => {
    const send = (status, data) => {
      if (status === 204) { res.writeHead(status); res.end(); return; }
      res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(data));
    };
    try {
      const url = new URL(req.url, 'http://localhost');
      const path = url.pathname, method = req.method;
      if (method === 'GET' && path === '/api/health') return send(200, { ok: true });
      const match = /^Bearer (\S+)$/.exec(req.headers.authorization || '');
      if (!match) throw error(401, 'NO_AUTORIZADO', 'Credencial requerida.');
      const candidate = digest(match[1]);
      const isAdmin = timingSafeEqual(candidate, adminDigest);
      const isOperator = timingSafeEqual(candidate, operatorDigest);
      if (!isAdmin && !isOperator) throw error(401, 'NO_AUTORIZADO', 'Credencial inválida.');
      const role = isAdmin ? 'admin' : 'operator';
      const mobileRoute = (method === 'GET' && (path === '/api/session' || path === '/api/productos' || path === '/api/movimientos')) || (method === 'POST' && path === '/api/movimientos');
      if (!isAdmin && !mobileRoute) throw error(403, 'PROHIBIDO', 'Acceso denegado.');
      if (method === 'GET' && path === '/api/session') return send(200, { role });
      if (method === 'GET' && path === '/api/productos') {
        const term = (url.searchParams.get('termino') || '').toLocaleLowerCase();
        const category = url.searchParams.get('categoria');
        const critical = url.searchParams.get('soloCriticos') === 'true';
        const products = all(productQuery + ' WHERE p.activo=1 ORDER BY p.rowid').map(productView).filter(p =>
          (!term || [p.nombre, p.sku, p.codigoBarras].some(v => v.toLocaleLowerCase().includes(term))) &&
          (!category || p.categoria === category) && (!critical || p.stockActual <= p.stockMinimo));
        return send(200, products);
      }
      let route = /^\/api\/productos\/sku\/([^/]+)$/.exec(path);
      if (method === 'GET' && route) return send(200, { existe: !!get('SELECT id FROM products WHERE sku=?', decodeURIComponent(route[1]).trim().toUpperCase()) });
      if (method === 'POST' && path === '/api/productos') {
        const p = validated(validateProduct, await readBody(req));
        if (get('SELECT id FROM products WHERE sku=? OR codigoBarras=?', p.sku, p.codigoBarras)) throw conflict('SKU o código de barras duplicado.');
        const id = randomUUID();
        run('INSERT INTO products VALUES (?,?,?,?,?,?,?,?,?,?,?)', id, p.sku, p.nombre, p.codigoBarras, p.categoria, p.costoCompra, p.precioVenta, p.stockMinimo, Number(p.esPerecedero), p.fechaVencimiento, 1);
        return send(201, productView(get(productQuery + ' WHERE p.id=?', id)));
      }
      route = /^\/api\/productos\/([^/]+)$/.exec(path);
      if (route && (method === 'PUT' || method === 'DELETE')) {
        const id = decodeURIComponent(route[1]);
        const existing = get('SELECT * FROM products WHERE id=? AND activo=1', id);
        if (!existing) throw notFound();
        if (method === 'DELETE') { run('UPDATE products SET activo=0 WHERE id=?', id); return send(204); }
        const p = validated(validateProduct, await readBody(req));
        if (p.sku !== existing.sku) throw conflict('El SKU no se puede modificar.');
        if (get('SELECT id FROM products WHERE codigoBarras=? AND id<>?', p.codigoBarras, id)) throw conflict('Código de barras duplicado.');
        run('UPDATE products SET nombre=?, codigoBarras=?, categoria=?, costoCompra=?, precioVenta=?, stockMinimo=?, esPerecedero=?, fechaVencimiento=? WHERE id=?', p.nombre, p.codigoBarras, p.categoria, p.costoCompra, p.precioVenta, p.stockMinimo, Number(p.esPerecedero), p.fechaVencimiento, id);
        return send(200, productView(get(productQuery + ' WHERE p.id=?', id)));
      }
      if (method === 'GET' && path === '/api/movimientos') {
        const id = url.searchParams.get('productoId');
        return send(200, (id === null ? all('SELECT * FROM movements ORDER BY rowid') : all('SELECT * FROM movements WHERE productoId=? ORDER BY rowid', id)).map(movementView));
      }
      if (method === 'POST' && path === '/api/movimientos') {
        const input = validated(validateMovement, await readBody(req));
        const result = transaction(() => {
          const previous = get('SELECT * FROM movements WHERE id=?', input.id);
          if (previous) {
            if (previous.reversaDe !== null || Object.keys(input).some(key => input[key] !== previous[key])) throw conflict('Identificador de movimiento ya utilizado.');
            return [200, movementView(previous)];
          }
          if (!get('SELECT id FROM products WHERE id=? AND activo=1', input.productoId)) throw notFound();
          const delta = input.tipo === 'entrada' ? input.cantidad : -input.cantidad;
          checkStock(input.productoId, delta);
          const m = { ...input, delta, fecha: new Date().toISOString(), reversaDe: null };
          insertMovement(m);
          return [201, m];
        });
        return send(...result);
      }
      route = /^\/api\/movimientos\/([^/]+)\/reversion$/.exec(path);
      if (method === 'POST' && route) {
        const body = await readBody(req);
        if (typeof body.id !== 'string' || !body.id.trim()) throw error(400, 'VALIDACION', 'Identificador inválido.');
        const id = body.id.trim(), originalId = decodeURIComponent(route[1]);
        const inverse = transaction(() => {
          const original = get('SELECT * FROM movements WHERE id=?', originalId);
          if (!original) throw notFound();
          if (get('SELECT id FROM movements WHERE id=? OR reversaDe=?', id, originalId)) throw conflict('Movimiento ya revertido o identificador utilizado.');
          const delta = -original.delta;
          checkStock(original.productoId, delta);
          const m = { id, productoId: original.productoId, tipo: delta > 0 ? 'entrada' : 'salida', cantidad: original.cantidad, lote: original.lote, delta, fecha: new Date().toISOString(), reversaDe: originalId };
          insertMovement(m);
          return m;
        });
        return send(201, inverse);
      }
      if (path === '/api/proveedores' && method === 'GET') return send(200, all('SELECT * FROM suppliers ORDER BY rowid').map(row => ({ ...row })));
      if (path === '/api/proveedores' && method === 'POST') {
        const supplier = { id: randomUUID(), ...supplierInput(await readBody(req)) };
        run('INSERT INTO suppliers VALUES (?,?,?)', supplier.id, supplier.nombre, supplier.contacto);
        return send(201, supplier);
      }
      route = /^\/api\/proveedores\/([^/]+)$/.exec(path);
      if (route && (method === 'PUT' || method === 'DELETE')) {
        const id = decodeURIComponent(route[1]);
        if (!get('SELECT id FROM suppliers WHERE id=?', id)) throw notFound();
        if (method === 'DELETE') { run('DELETE FROM suppliers WHERE id=?', id); return send(204); }
        const supplier = { id, ...supplierInput(await readBody(req)) };
        run('UPDATE suppliers SET nombre=?,contacto=? WHERE id=?', supplier.nombre, supplier.contacto, id);
        return send(200, supplier);
      }
      if (method === 'GET' && path === '/api/reportes/valoracion') {
        const products = all(productQuery + ' WHERE p.activo=1');
        const costoInventario = products.reduce((sum, p) => sum + p.costoCompra * p.stockActual, 0);
        const valorVenta = products.reduce((sum, p) => sum + p.precioVenta * p.stockActual, 0);
        return send(200, { costoInventario, valorVenta, margenPotencial: valorVenta - costoInventario });
      }
      throw notFound();
    } catch (e) {
      if (e instanceof URIError) return send(400, { code: 'RUTA_INVALIDA', message: 'Ruta inválida.' });
      if (!e.status) console.error(e);
      return send(e.status || 500, { code: e.code && e.status ? e.code : 'ERROR_INTERNO', message: e.status ? e.message : 'Error interno.', ...(e.errors ? { errors: e.errors } : {}) });
    }
  });
  server.on('close', () => db.close());
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { INVENTORY_ADMIN_KEY, INVENTORY_OPERATOR_KEY, INVENTORY_DB, PORT, HOST } = process.env;
  const port = PORT === undefined ? 3000 : Number(PORT);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('PORT inválido.');
  createApi({ adminKey: INVENTORY_ADMIN_KEY, operatorKey: INVENTORY_OPERATOR_KEY, database: INVENTORY_DB }).listen(port, HOST || '127.0.0.1');
}
