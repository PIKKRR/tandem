import { Injectable, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class RefreshService {
  private _version = signal(0);
  readonly version = this._version.asReadonly();

  bump(): void {
    this._version.update((value) => value + 1);
  }
}
