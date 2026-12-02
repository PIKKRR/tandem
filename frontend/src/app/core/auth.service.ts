import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { AuthResponse, LoginPayload, Me, RegisterPayload } from './models';
import { I18nService } from './i18n.service';

const API = '/api';
const STORAGE_KEY = 'tandem.auth';
const LOCAL = 'local';
const SESSION = 'session';

interface StoredSession {
  access: string;
  refresh: string;
  remember: boolean;
  user: Me;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);
  private i18n = inject(I18nService);
  private _user = signal<Me | null>(null);
  private _ready = signal(false);
  private _accessToken = signal<string | null>(null);
  private _refreshToken: string | null = null;
  private _remember = true;
  private refreshPromise: Promise<boolean> | null = null;

  readonly user = this._user.asReadonly();
  readonly ready = this._ready.asReadonly();
  readonly isAuthenticated = computed(() => this._user() !== null);

  get accessTokenValue(): string | null {
    return this._accessToken();
  }

  async bootstrap(): Promise<void> {
    const stored = this.readStoredSession();
    if (stored) {
      this._accessToken.set(stored.access);
      this._refreshToken = stored.refresh;
      this._remember = stored.remember;
      this._user.set(stored.user);
      this.i18n.useUserLanguage(stored.user.language);
    }
    try {
      if (stored?.access) {
        const me = await firstValueFrom(this.http.get<Me>(`${API}/auth/me/`));
        this._user.set(me);
        this.i18n.useUserLanguage(me.language);
        this.persist(stored.access, stored.refresh, stored.remember, me);
      }
    } catch {
      // Si no hay red conservamos la sesión cacheada; si el refresh falló,
      // el interceptor ya habrá limpiado la sesión.
    } finally {
      this._ready.set(true);
    }
  }

  async login(payload: LoginPayload): Promise<Me> {
    const response = await firstValueFrom(
      this.http.post<AuthResponse>(`${API}/auth/login/`, payload),
    );
    this.applySession(response);
    return response.user;
  }

  async register(payload: RegisterPayload): Promise<Me> {
    const response = await firstValueFrom(
      this.http.post<AuthResponse>(`${API}/auth/register/`, payload),
    );
    this.applySession(response);
    return response.user;
  }

  async refreshAccess(): Promise<boolean> {
    if (this.refreshPromise) return this.refreshPromise;
    if (!this._refreshToken) return false;

    this.refreshPromise = (async () => {
      try {
        const response = await firstValueFrom(
          this.http.post<{ access: string; refresh?: string }>(`${API}/auth/refresh/`, {
            refresh: this._refreshToken,
          }),
        );
        const refresh = response.refresh ?? this._refreshToken!;
        const user = this._user();
        this.persist(response.access, refresh, this._remember, user);
        return true;
      } catch {
        this.clearSession();
        return false;
      } finally {
        this.refreshPromise = null;
      }
    })();

    return this.refreshPromise;
  }

  async updateProfile(patch: Partial<Me>): Promise<Me> {
    const user = await firstValueFrom(this.http.patch<Me>(`${API}/auth/me/`, patch));
    this.applyUser(user);
    return user;
  }

  async uploadAvatar(file: File): Promise<Me> {
    const form = new FormData();
    form.append("avatar", file);
    const user = await firstValueFrom(
      this.http.post<Me>(`${API}/auth/avatar/`, form),
    );
    this.applyUser(user);
    return user;
  }

  async removeAvatar(): Promise<Me> {
    const user = await firstValueFrom(this.http.delete<Me>(`${API}/auth/avatar/`));
    this.applyUser(user);
    return user;
  }

  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    await firstValueFrom(
      this.http.post(`${API}/auth/password/`, {
        current_password: currentPassword,
        new_password: newPassword,
      }),
    );
  }

  async logout(): Promise<void> {
    const refresh = this._refreshToken;
    if (!refresh) {
      this.clearSession();
      return;
    }
    try {
      await firstValueFrom(
        this.http.post(`${API}/auth/logout/`, { refresh }, { observe: 'response' }),
      );
    } catch {
      // Aunque el refresh haya caducado, la sesión local se cierra igualmente.
    } finally {
      this.clearSession();
    }
  }

  private applyUser(user: Me): void {
    this._user.set(user);
    this.i18n.useUserLanguage(user.language);
    if (this._accessToken() && this._refreshToken) {
      this.persist(this._accessToken()!, this._refreshToken, this._remember, user);
    }
  }

  clearSession(): void {
    this._user.set(null);
    this._accessToken.set(null);
    this._refreshToken = null;
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(STORAGE_KEY);
      sessionStorage.removeItem(STORAGE_KEY);
    }
  }

  private applySession(response: AuthResponse): void {
    const remember = response.remember ?? true;
    this._remember = remember;
    this._user.set(response.user);
    this.i18n.useUserLanguage(response.user.language);
    this.persist(response.access, response.refresh, remember, response.user);
  }

  private persist(access: string, refresh: string, remember: boolean, user: Me | null): void {
    this._accessToken.set(access);
    this._refreshToken = refresh;
    this._remember = remember;
    this.writeStoredSession({ access, refresh, remember, user: user ?? this._user()! });
    if (user) this._user.set(user);
  }

  private writeStoredSession(session: StoredSession): void {
    if (typeof localStorage === 'undefined') return;
    const serialized = JSON.stringify(session);
    if (session.remember) {
      localStorage.setItem(STORAGE_KEY, serialized);
      sessionStorage.removeItem(STORAGE_KEY);
    } else {
      sessionStorage.setItem(STORAGE_KEY, serialized);
      localStorage.removeItem(STORAGE_KEY);
    }
  }

  private readStoredSession(): StoredSession | null {
    if (typeof localStorage === 'undefined') return null;
    for (const storage of [localStorage, sessionStorage]) {
      const raw = storage.getItem(STORAGE_KEY);
      if (!raw) continue;
      try {
        const parsed = JSON.parse(raw) as StoredSession;
        if (parsed.access && parsed.refresh && parsed.user) return parsed;
      } catch {
        storage.removeItem(STORAGE_KEY);
      }
    }
    return null;
  }
}
