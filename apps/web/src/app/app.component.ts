import { Component, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { FormControl, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatPaginator, MatPaginatorModule } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTableDataSource, MatTableModule } from '@angular/material/table';
import { BehaviorSubject, catchError, combineLatest, debounceTime, distinctUntilChanged, finalize, of, startWith, switchMap } from 'rxjs';
import { MovementInput, Product, validateMovement } from '@ferrecontrol/domain';
import { Auth } from './auth';
import { ProductoDialog } from './producto-dialog';
import { ProductosService } from './productos.service';

type Movement = MovementInput & {delta:number; fecha:string; reversaDe:string | null};
type Supplier = {id:string; nombre:string; contacto:string};
type Valuation = {costoInventario:number; valorVenta:number; margenPotencial:number};
@Component({
 selector:'app-root', standalone:true,
 imports:[CommonModule,FormsModule,ReactiveFormsModule,MatButtonModule,MatCheckboxModule,MatDialogModule,MatFormFieldModule,MatInputModule,MatPaginatorModule,MatProgressBarModule,MatTableModule],
 template:`<header><h1>FerreControl · Inventario</h1></header><main>
 <section *ngIf="!auth.role"><h2>Ingresar</h2><p>Ingresá tu clave de operador o supervisor.</p><mat-form-field><mat-label>Clave</mat-label><input matInput type="password" [(ngModel)]="key" (keyup.enter)="ingresar()"></mat-form-field><button mat-flat-button (click)="ingresar()">Ingresar</button></section>
 <ng-container *ngIf="auth.role"><div class="row"><span>Sesión: {{auth.role === 'admin' ? 'Supervisor' : 'Operador'}}</span><button mat-button (click)="salir()">Cerrar sesión</button></div>
 <section><div class="row"><h2>Catálogo</h2><button *ngIf="auth.role === 'admin'" mat-flat-button (click)="editar()">Nuevo Producto</button></div>
 <div class="row"><mat-form-field><mat-label>Buscar</mat-label><input matInput [formControl]="termino"></mat-form-field><mat-form-field><mat-label>Categoría</mat-label><input matInput [formControl]="categoria"></mat-form-field><mat-checkbox [formControl]="criticos">Solo stock crítico</mat-checkbox></div>
 <mat-progress-bar *ngIf="loading" mode="indeterminate"></mat-progress-bar><div class="scroll"><table mat-table [dataSource]="tabla">
 <ng-container matColumnDef="sku"><th mat-header-cell *matHeaderCellDef>SKU</th><td mat-cell *matCellDef="let p">{{p.sku}}</td></ng-container>
 <ng-container matColumnDef="nombre"><th mat-header-cell *matHeaderCellDef>Producto</th><td mat-cell *matCellDef="let p">{{p.nombre}}</td></ng-container>
 <ng-container matColumnDef="categoria"><th mat-header-cell *matHeaderCellDef>Categoría</th><td mat-cell *matCellDef="let p">{{p.categoria}}</td></ng-container>
 <ng-container matColumnDef="stock"><th mat-header-cell *matHeaderCellDef>Stock / mínimo</th><td mat-cell *matCellDef="let p"><span [class.critical]="p.stockActual <= p.stockMinimo" [class.normal]="p.stockActual > p.stockMinimo">{{p.stockActual}} / {{p.stockMinimo}} · {{p.stockActual <= p.stockMinimo ? 'Crítico' : 'Normal'}}</span></td></ng-container>
 <ng-container matColumnDef="acciones"><th mat-header-cell *matHeaderCellDef>Acciones</th><td mat-cell *matCellDef="let p"><ng-container *ngIf="auth.role === 'admin'"><button mat-button (click)="editar(p)">Editar</button><button mat-button (click)="archivar(p)">Archivar</button></ng-container></td></ng-container>
 <tr mat-header-row *matHeaderRowDef="columnas"></tr><tr mat-row *matRowDef="let row; columns: columnas"></tr></table></div><mat-paginator [pageSize]="10" [pageSizeOptions]="[5,10,25]"></mat-paginator></section>
 <section><h2>Movimientos de inventario</h2><div class="row"><mat-form-field><mat-label>Producto</mat-label><select matNativeControl [(ngModel)]="movement.productoId"><option value="">Seleccionar</option><option *ngFor="let p of productos" [value]="p.id">{{p.nombre}} ({{p.sku}})</option></select></mat-form-field>
 <mat-form-field><mat-label>Tipo</mat-label><select matNativeControl [(ngModel)]="movement.tipo"><option value="entrada">Entrada</option><option value="salida">Salida</option><option value="venta">Venta</option><option value="merma">Merma</option></select></mat-form-field><mat-form-field><mat-label>Cantidad</mat-label><input matInput type="number" [(ngModel)]="movement.cantidad"></mat-form-field><mat-form-field><mat-label>Lote</mat-label><input matInput [(ngModel)]="movement.lote"></mat-form-field><button mat-flat-button (click)="registrar()">Registrar</button></div>
 <div *ngFor="let m of movimientos" class="row">{{m.fecha}} · {{nombreProducto(m.productoId)}} · {{m.tipo}} · {{m.delta}} · lote {{m.lote}} <span *ngIf="m.reversaDe">(reversión de {{m.reversaDe}})</span><button *ngIf="auth.role === 'admin'" mat-button (click)="revertir(m)">Revertir</button></div></section>
 <ng-container *ngIf="auth.role === 'admin'"><section><h2>Proveedores</h2><div class="row"><mat-form-field><mat-label>Nombre</mat-label><input matInput [(ngModel)]="supplier.nombre"></mat-form-field><mat-form-field><mat-label>Contacto</mat-label><input matInput [(ngModel)]="supplier.contacto"></mat-form-field><button mat-flat-button (click)="guardarProveedor()">{{supplierId ? 'Actualizar' : 'Agregar'}}</button><button mat-button *ngIf="supplierId" (click)="cancelarProveedor()">Cancelar</button></div><div *ngFor="let s of proveedores">{{s.nombre}} · {{s.contacto}} <button mat-button (click)="editarProveedor(s)">Editar</button><button mat-button (click)="borrarProveedor(s)">Eliminar</button></div></section>
 <section><h2>Valoración</h2><div *ngIf="valoracion as v">Costo: {{v.costoInventario | number:'1.2-2'}} · Venta: {{v.valorVenta | number:'1.2-2'}} · Margen potencial: {{v.margenPotencial | number:'1.2-2'}}</div></section></ng-container></ng-container>
 <p class="error" role="alert">{{error}}</p></main>`
})
export class AppComponent {
 key=''; error=''; loading=false;
 termino=new FormControl('',{nonNullable:true}); categoria=new FormControl('',{nonNullable:true}); criticos=new FormControl(false,{nonNullable:true});
 private refresh = new BehaviorSubject(0); tabla=new MatTableDataSource<Product>(); productos:Product[]=[]; columnas=['sku','nombre','categoria','stock','acciones'];
 movimientos:Movement[]=[]; proveedores:Supplier[]=[]; valoracion:Valuation | null=null;
 movement:MovementInput={id:'',productoId:'',tipo:'entrada',cantidad:1,lote:''}; supplier={nombre:'',contacto:''}; supplierId='';
 @ViewChild(MatPaginator) set paginator(value:MatPaginator | undefined) { if(value) this.tabla.paginator=value; }
 constructor(public auth:Auth, private http:HttpClient, private productosService:ProductosService, private dialog:MatDialog) {
  combineLatest([this.termino.valueChanges.pipe(startWith(''),debounceTime(350),distinctUntilChanged()),this.categoria.valueChanges.pipe(startWith(''),distinctUntilChanged()),this.criticos.valueChanges.pipe(startWith(false),distinctUntilChanged()),this.refresh]).pipe(switchMap(([term,category,critical]) => {
   if(!this.auth.role) return of([] as Product[]); this.loading=true;
   return this.productosService.buscarProductos(term,category,critical).pipe(catchError(e => {this.fallo(e); return of([] as Product[]);}),finalize(() => this.loading=false));
  })).subscribe(items => {this.productos=items; this.tabla.data=items;});
 }
 fallo(e:any) { this.error=e?.error?.message || 'No se pudo completar la operación.'; }
 ingresar() { this.error=''; this.auth.key=this.key.trim(); this.http.get<{role:'admin'|'operator'}>('/api/session').subscribe({next:r => {this.auth.role=r.role; this.key=''; this.recargar();},error:e => {this.auth.key=''; this.fallo(e);}}); }
 salir() {this.auth.key='';this.auth.role=null;this.productos=[];this.tabla.data=[];this.movimientos=[];this.proveedores=[];this.valoracion=null;}
 recargar() {this.refresh.next(this.refresh.value+1); this.http.get<Movement[]>('/api/movimientos').subscribe({next:r=>this.movimientos=r,error:e=>this.fallo(e)}); if(this.auth.role==='admin') {this.http.get<Supplier[]>('/api/proveedores').subscribe({next:r=>this.proveedores=r,error:e=>this.fallo(e)}); this.http.get<Valuation>('/api/reportes/valoracion').subscribe({next:r=>this.valoracion=r,error:e=>this.fallo(e)});}}
 editar(p?:Product) {this.dialog.open(ProductoDialog,{data:p || null,disableClose:true,width:'760px'}).afterClosed().subscribe(ok=>{if(ok) this.recargar();});}
 archivar(p:Product) {if(confirm(`¿Archivar ${p.nombre}?`)) this.productosService.archivarProducto(p.id).subscribe({next:()=>this.recargar(),error:e=>this.fallo(e)});}
 nombreProducto(id:string) {return this.productos.find(p=>p.id===id)?.nombre || id;}
 registrar() {const result=validateMovement({...this.movement,id:crypto.randomUUID()}); if(!result.ok) {this.error=Object.values(result.errors).join(' ');return;} this.http.post('/api/movimientos',result.data).subscribe({next:()=>{this.error='';this.movement.lote='';this.recargar();},error:e=>this.fallo(e)});}
 revertir(m:Movement) {if(confirm('¿Crear un movimiento inverso?')) this.http.post(`/api/movimientos/${encodeURIComponent(m.id)}/reversion`,{id:crypto.randomUUID()}).subscribe({next:()=>this.recargar(),error:e=>this.fallo(e)});}
 editarProveedor(s:Supplier) {this.supplierId=s.id;this.supplier={nombre:s.nombre,contacto:s.contacto};}
 cancelarProveedor(){this.supplierId='';this.supplier={nombre:'',contacto:''};}
 guardarProveedor(){const req=this.supplierId ? this.http.put(`/api/proveedores/${encodeURIComponent(this.supplierId)}`,this.supplier) : this.http.post('/api/proveedores',this.supplier);req.subscribe({next:()=>{this.cancelarProveedor();this.recargar();},error:e=>this.fallo(e)});}
 borrarProveedor(s:Supplier){if(confirm(`¿Eliminar ${s.nombre}?`)) this.http.delete(`/api/proveedores/${encodeURIComponent(s.id)}`).subscribe({next:()=>this.recargar(),error:e=>this.fallo(e)});}
}
