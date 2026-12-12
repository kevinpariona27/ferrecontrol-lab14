import { Injectable, inject } from '@angular/core';
import { HttpInterceptorFn } from '@angular/common/http';
@Injectable({providedIn:'root'})
export class Auth { key = ''; role: 'admin' | 'operator' | null = null; }
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const key = inject(Auth).key;
  return next(key && req.url.startsWith('/api/') ? req.clone({setHeaders:{Authorization: 'Bearer ' + key}}) : req);
};
