import { Injectable, signal } from '@angular/core';

export type ToastTone = 'info' | 'success' | 'error';

export interface Toast {
  id: number;
  message: string;
  tone: ToastTone;
}

@Injectable({ providedIn: 'root' })
export class ToastService {
  private _toasts = signal<Toast[]>([]);
  readonly toasts = this._toasts.asReadonly();
  private counter = 0;

  show(message: string, tone: ToastTone = 'info'): void {
    const id = ++this.counter;
    this._toasts.update((toasts) => [...toasts, { id, message, tone }]);
    setTimeout(() => this.dismiss(id), tone === 'error' ? 6000 : 3800);
  }

  dismiss(id: number): void {
    this._toasts.update((toasts) => toasts.filter((toast) => toast.id !== id));
  }
}
