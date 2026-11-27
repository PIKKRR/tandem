import { HttpErrorResponse } from '@angular/common/http';

export function apiErrorMessage(error: unknown, fallback = 'No se pudo completar la acción.'): string {
  if (error instanceof HttpErrorResponse) {
    const body = error.error;
    if (typeof body === 'string' && body.trim()) return body;
    if (body && typeof body === 'object') {
      const detail = (body as { detail?: unknown }).detail;
      if (typeof detail === 'string') return detail;
      for (const value of Object.values(body as Record<string, unknown>)) {
        if (typeof value === 'string') return value;
        if (Array.isArray(value) && typeof value[0] === 'string') return value[0];
      }
    }
    if (error.status === 0) return 'No hay conexión con Tandem. Revisa tu red.';
  }
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}
