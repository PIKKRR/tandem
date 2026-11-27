import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, from, switchMap, throwError } from 'rxjs';

import { AuthService } from './auth.service';

const AUTH_PATHS = ['/auth/login/', '/auth/register/', '/auth/refresh/'];

export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  if (AUTH_PATHS.some((path) => request.url.includes(path))) {
    return next(request);
  }

  const token = auth.accessTokenValue;
  const authenticatedRequest = token
    ? request.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
    : request;

  return next(authenticatedRequest).pipe(
    catchError((error: unknown) => {
      if (!(error instanceof HttpErrorResponse) || error.status !== 401) {
        return throwError(() => error);
      }
      return from(auth.refreshAccess()).pipe(
        switchMap((refreshed) => {
          if (!refreshed) {
            if (!router.url.startsWith('/login')) {
              void router.navigate(['/login'], {
                queryParams: { redirect: router.url },
              });
            }
            return throwError(() => error);
          }
          return next(
            request.clone({
              setHeaders: { Authorization: `Bearer ${auth.accessTokenValue}` },
            }),
          );
        }),
      );
    }),
  );
};
