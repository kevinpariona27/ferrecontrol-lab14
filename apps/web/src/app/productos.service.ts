import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { map } from 'rxjs';
import { Product, ProductInput } from '@ferrecontrol/domain';

@Injectable({ providedIn: 'root' })
export class ProductosService {
  constructor(private http: HttpClient) {}
  buscarProductos(termino: string, categoria: string, soloCriticos: boolean) {
    const params = new HttpParams().set('termino', termino).set('categoria', categoria).set('soloCriticos', String(soloCriticos));
    return this.http.get<Product[]>('/api/productos', { params });
  }
  verificarSku(sku: string) {
    return this.http.get<{existe: boolean}>(`/api/productos/sku/${encodeURIComponent(sku)}`).pipe(map(result => result.existe));
  }
  crearProducto(data: ProductInput) { return this.http.post<Product>('/api/productos', data); }
  actualizarProducto(id: string, data: ProductInput) { return this.http.put<Product>(`/api/productos/${encodeURIComponent(id)}`, data); }
  archivarProducto(id: string) { return this.http.delete<void>(`/api/productos/${encodeURIComponent(id)}`); }
}
