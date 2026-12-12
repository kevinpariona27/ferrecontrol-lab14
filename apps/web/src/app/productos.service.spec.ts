import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ProductosService } from './productos.service';
import { ProductInput } from '@ferrecontrol/domain';

describe('ProductosService', () => {
  let service: ProductosService;
  let http: HttpTestingController;
  const product: ProductInput = { sku: 'PRD-0001', nombre: 'Martillo', codigoBarras: '123', categoria: 'Herramientas', costoCompra: 10, precioVenta: 20, stockMinimo: 1, esPerecedero: false, fechaVencimiento: null };
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(ProductosService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());
  it('envía los filtros como parámetros', () => {
    service.buscarProductos('martillo', 'Herramientas', true).subscribe(items => expect(items).toEqual([]));
    const req = http.expectOne(r => r.url === '/api/productos');
    expect(req.request.params.get('termino')).toBe('martillo');
    expect(req.request.params.get('categoria')).toBe('Herramientas');
    expect(req.request.params.get('soloCriticos')).toBe('true');
    req.flush([]);
  });
  it('convierte la respuesta de SKU a booleano', () => {
    service.verificarSku('PRD-0001').subscribe(existe => expect(existe).toBeTrue());
    http.expectOne('/api/productos/sku/PRD-0001').flush({ existe: true });
  });
  it('propaga el error controlado del POST', () => {
    service.crearProducto(product).subscribe({ next: () => fail('debe fallar'), error: error => expect(error.error.message).toBe('SKU duplicado.') });
    const req = http.expectOne('/api/productos');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(product);
    req.flush({ code: 'CONFLICTO', message: 'SKU duplicado.' }, { status: 409, statusText: 'Conflict' });
  });
  it('actualiza el producto indicado', () => {
    service.actualizarProducto('p1', product).subscribe(result => expect(result.id).toBe('p1'));
    const req = http.expectOne('/api/productos/p1');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual(product);
    req.flush({ ...product, id: 'p1', stockActual: 0, activo: true });
  });
});
