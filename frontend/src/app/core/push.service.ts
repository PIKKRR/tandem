import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { AuthService } from './auth.service';

export type PushState =
  | 'unsupported'
  | 'default'
  | 'granted'
  | 'denied'
  | 'subscribed'
  | 'working';

interface PushKeyResponse {
  public_key: string;
  enabled: boolean;
}

@Injectable({ providedIn: 'root' })
export class PushService {
  private http = inject(HttpClient);
  private auth = inject(AuthService);
  private _state = signal<PushState>('default');
  private _busy = signal(false);
  private publicKey: string | null = null;

  readonly state = this._state.asReadonly();
  readonly busy = this._busy.asReadonly();
  readonly supported =
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window &&
    window.isSecureContext;

  constructor() {
    if (!this.supported) this._state.set('unsupported');
  }

  async refresh(): Promise<void> {
    if (!this.supported) {
      this._state.set('unsupported');
      return;
    }
    if (Notification.permission === 'denied') {
      this._state.set('denied');
      return;
    }
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        this._state.set('subscribed');
      } else if (Notification.permission === 'granted') {
        this._state.set('granted');
      } else {
        this._state.set('default');
      }
    } catch {
      this._state.set(Notification.permission === 'granted' ? 'granted' : 'default');
    }
  }

  async enable(): Promise<void> {
    if (!this.supported) throw new Error('Este navegador no soporta notificaciones push.');
    this._busy.set(true);
    try {
      // Debe ejecutarse dentro del gesto del usuario (especialmente en iOS).
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        this._state.set(permission === 'denied' ? 'denied' : 'default');
        throw new Error('No se ha concedido permiso para las notificaciones.');
      }
      const keys = await this.loadPublicKey();
      if (!keys.enabled || !keys.public_key) {
        throw new Error('Web Push no está configurado en el servidor.');
      }
      const registration = await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: this.urlBase64ToUint8Array(keys.public_key) as BufferSource,
        });
      }
      await firstValueFrom(
        this.http.post('/api/auth/push/subscribe/', subscription.toJSON()),
      );
      this._state.set('subscribed');
    } finally {
      this._busy.set(false);
    }
  }

  async disable(): Promise<void> {
    if (!this.supported) return;
    this._busy.set(true);
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        try {
          await firstValueFrom(
            this.http.post('/api/auth/push/unsubscribe/', {
              endpoint: subscription.endpoint,
            }),
          );
        } catch {
          // Aunque el servidor falle, desactivamos el dispositivo localmente.
        }
        await subscription.unsubscribe();
      }
      this._state.set('default');
    } finally {
      this._busy.set(false);
    }
  }

  async sendTest(): Promise<number> {
    const response = await firstValueFrom(
      this.http.post<{ sent: number }>('/api/auth/push/test/', {}),
    );
    return response.sent;
  }

  private async loadPublicKey(): Promise<PushKeyResponse> {
    if (this.publicKey) return { public_key: this.publicKey, enabled: true };
    const response = await firstValueFrom(
      this.http.get<PushKeyResponse>('/api/auth/push/public-key/'),
    );
    this.publicKey = response.public_key;
    return response;
  }

  private urlBase64ToUint8Array(base64String: string): Uint8Array {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = atob(base64);
    const output = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; i += 1) output[i] = rawData.charCodeAt(i);
    return output;
  }
}
