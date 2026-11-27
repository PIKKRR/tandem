import { Injectable, computed, effect, signal } from '@angular/core';

export type ThemePreference = 'auto' | 'light' | 'dark';

const STORAGE_KEY = 'tandem.theme';

@Injectable({ providedIn: 'root' })
export class ThemeService {
  private _preference = signal<ThemePreference>(this.readPreference());
  private _systemDark = signal(this.systemPrefersDark());
  private _resolved = computed<'light' | 'dark'>(() => {
    const preference = this._preference();
    if (preference === 'auto') return this._systemDark() ? 'dark' : 'light';
    return preference;
  });

  readonly preference = this._preference.asReadonly();
  readonly resolved = this._resolved;

  constructor() {
    if (typeof window !== 'undefined' && window.matchMedia) {
      const media = window.matchMedia('(prefers-color-scheme: dark)');
      media.addEventListener('change', (event) => {
        this._systemDark.set(event.matches);
      });
    }
    effect(() => {
      const preference = this._preference();
      const resolved = this._resolved();
      if (typeof document === 'undefined') return;
      const root = document.documentElement;
      root.dataset['theme'] = resolved;
      root.style.colorScheme = resolved;
      const meta = document.querySelector('meta[name="theme-color"]');
      meta?.setAttribute('content', resolved === 'dark' ? '#000000' : '#f5f5f7');
      if (preference === 'auto') localStorage.removeItem(STORAGE_KEY);
      else localStorage.setItem(STORAGE_KEY, preference);
    });
  }

  set(preference: ThemePreference): void {
    this._preference.set(preference);
  }

  cycle(): void {
    const current = this._preference();
    this.set(current === 'auto' ? 'light' : current === 'light' ? 'dark' : 'auto');
  }

  private readPreference(): ThemePreference {
    if (typeof localStorage === 'undefined') return 'auto';
    const value = localStorage.getItem(STORAGE_KEY);
    return value === 'light' || value === 'dark' ? value : 'auto';
  }

  private systemPrefersDark(): boolean {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
}
