import { Component, Inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AbstractControl, AsyncValidatorFn, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { catchError, debounceTime, map, of, startWith, switchMap, take } from 'rxjs';
import { Product, validateProduct } from '@ferrecontrol/domain';
import { ProductosService } from './productos.service';

@Component({
 selector:'app-producto-dialog', standalone:true,
 imports:[CommonModule,ReactiveFormsModule,MatDialogModule,MatButtonModule,MatFormFieldModule,MatInputModule,MatCheckboxModule],
 template:`<h2 mat-dialog-title>{{data ? 'Editar Producto' : 'Guardar Producto'}}</h2>
 <mat-dialog-content><form [formGroup]="form" class="product-form">
 <mat-form-field><mat-label>SKU</mat-label><input matInput formControlName="sku"><mat-error>SKU inválido, existente o no verificable</mat-error></mat-form-field>
 <mat-form-field><mat-label>Nombre</mat-label><input matInput formControlName="nombre"><mat-error>Ingresá entre 4 y 80 caracteres</mat-error></mat-form-field>
 <mat-form-field><mat-label>Código de barras</mat-label><input matInput formControlName="codigoBarras"><mat-error>Obligatorio</mat-error></mat-form-field>
 <mat-form-field><mat-label>Categoría</mat-label><input matInput formControlName="categoria"><mat-error>Obligatorio</mat-error></mat-form-field>
 <mat-form-field><mat-label>Costo de compra</mat-label><input matInput type="number" formControlName="costoCompra"><mat-error>Ingresá un costo mayor a cero</mat-error></mat-form-field>
 <mat-form-field><mat-label>Precio de venta</mat-label><input matInput type="number" formControlName="precioVenta"><mat-error>El precio debe superar el costo</mat-error></mat-form-field>
 <mat-form-field><mat-label>Stock mínimo</mat-label><input matInput type="number" formControlName="stockMinimo"><mat-error>Ingresá un entero positivo</mat-error></mat-form-field>
 <mat-checkbox formControlName="esPerecedero">Es perecedero</mat-checkbox>
 <mat-form-field><mat-label>Fecha de vencimiento</mat-label><input matInput type="date" formControlName="fechaVencimiento"><mat-error>Fecha obligatoria</mat-error></mat-form-field>
 </form><p class="error" role="alert">{{error}}</p></mat-dialog-content>
 <mat-dialog-actions align="end"><button mat-button (click)="cancelar()">Cancelar</button><button mat-flat-button (click)="guardar()" [disabled]="form.pending">Guardar Producto</button></mat-dialog-actions>`
})
export class ProductoDialog {
 error = '';
 private skuDisponible: AsyncValidatorFn = control => control.valueChanges.pipe(
  startWith(control.value),
  debounceTime(350),
  switchMap(sku => this.productos.verificarSku(sku)),
  map(existe => existe ? {skuExistente:true} : null),
  catchError(() => of({skuNoVerificable:true})),
  take(1),
 );
 form = this.fb.group({
  sku: ['', {validators:[Validators.required, Validators.pattern(/^[A-Za-z]{3}-\d{4}$/)], asyncValidators:[this.skuDisponible], updateOn:'change'}],
  nombre:['',[Validators.required,Validators.minLength(4),Validators.maxLength(80)]],
  codigoBarras:['',Validators.required], categoria:['',Validators.required],
  costoCompra:[null as number | null,[Validators.required,Validators.min(Number.MIN_VALUE)]],
  precioVenta:[null as number | null,[Validators.required,Validators.min(Number.MIN_VALUE)]],
  stockMinimo:[null as number | null,[Validators.required,Validators.min(1),Validators.pattern(/^[0-9]+$/)]],
  esPerecedero:[false], fechaVencimiento:[{value:'',disabled:true}]
 }, {validators: (control: AbstractControl): ValidationErrors | null => {
  const costo = control.get('costoCompra')?.value, precio = control.get('precioVenta')?.value;
  return costo != null && precio != null && precio <= costo ? {precioInvalido:true} : null;
 }});
 constructor(private fb:FormBuilder, private productos:ProductosService, public ref:MatDialogRef<ProductoDialog>, @Inject(MAT_DIALOG_DATA) public data:Product | null) {
  if (data) { this.form.patchValue({...data, fechaVencimiento:data.fechaVencimiento || ''}); this.form.controls.sku.clearAsyncValidators(); this.form.controls.sku.disable(); }
  this.fecha(!!this.form.controls.esPerecedero.value);
  this.form.controls.esPerecedero.valueChanges.subscribe(value => this.fecha(!!value));
  ref.backdropClick().subscribe(() => this.cancelar());
  ref.keydownEvents().subscribe(event => { if(event.key === 'Escape') { event.preventDefault(); this.cancelar(); } });
 }
 fecha(enabled:boolean) { const c=this.form.controls.fechaVencimiento; if(enabled) { c.enable(); c.setValidators(Validators.required); } else { c.clearValidators(); c.setValue(''); c.disable(); } c.updateValueAndValidity(); }
 cancelar() { if (!this.form.dirty || confirm('Hay cambios sin guardar. ¿Deseás descartarlos?')) this.ref.close(); }
 guardar() {
  this.form.markAllAsTouched();
  if(this.form.invalid || this.form.pending) { if(this.form.hasError('precioInvalido')) this.error='El precio debe superar el costo.'; return; }
  const result = validateProduct(this.form.getRawValue());
  if (!result.ok) { this.error = Object.values(result.errors).join(' '); return; }
  const req = this.data ? this.productos.actualizarProducto(this.data.id,result.data) : this.productos.crearProducto(result.data);
  req.subscribe({next: () => this.ref.close(true), error: e => this.error = e.error?.message || 'No se pudo guardar el producto.'});
 }
}
