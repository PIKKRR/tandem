import { Injectable, inject, signal } from '@angular/core';

import { AuthService } from './auth.service';
import { RealtimeEvent } from './models';
import { RefreshService } from './refresh.service';

@Injectable({ providedIn: 'root' })
export class RealtimeService {
  private auth = inject(AuthService);
  private refreshService = inject(RefreshService);
  private socket: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private attempts = 0;
  private manualClose = false;
  private _connected = signal(false);

  readonly connected = this._connected.asReadonly();

  constructor() {
    if (typeof window === 'undefined') return;
    window.addEventListener('online', () => this.connect());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') this.connect();
    });
  }

  connect(): void {
    if (typeof window === 'undefined') return;
    if (!navigator.onLine) return;
    if (
      this.socket &&
      (this.socket.readyState === WebSocket.OPEN ||
        this.socket.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }
    const token = this.auth.accessTokenValue;
    if (!token) return;

    this.manualClose = false;
    const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const url = `${protocol}://${window.location.host}/ws/tandem/?token=${encodeURIComponent(token)}`;
    this.socket = new WebSocket(url);

    this.socket.onopen = () => {
      this.attempts = 0;
      this._connected.set(true);
      this.startPing();
    };

    this.socket.onmessage = (message) => {
      try {
        const event = JSON.parse(message.data) as RealtimeEvent;
        if (event.type === 'connected' || event.type === 'pong') return;
        this.refreshService.bump();
      } catch {
        // Mensaje inesperado: lo ignoramos.
      }
    };

    this.socket.onclose = (event) => {
      this._connected.set(false);
      this.stopPing();
      this.socket = null;
      if (this.manualClose) return;
      if (event.code === 4401) {
        void this.auth.refreshAccess().then((refreshed) => {
          if (refreshed) this.connect();
        });
        return;
      }
      this.scheduleReconnect();
    };

    this.socket.onerror = () => {
      this.socket?.close();
    };
  }

  disconnect(): void {
    this.manualClose = true;
    this.stopPing();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.socket?.close();
    this.socket = null;
    this._connected.set(false);
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer) return;
    if (!navigator.onLine) return;
    const delay = Math.min(1000 * 2 ** this.attempts, 20_000);
    this.attempts += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  private startPing(): void {
    this.stopPing();
    this.pingTimer = setInterval(() => {
      if (this.socket?.readyState === WebSocket.OPEN) {
        this.socket.send(JSON.stringify({ type: 'ping' }));
      }
    }, 25_000);
  }

  private stopPing(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }
}
