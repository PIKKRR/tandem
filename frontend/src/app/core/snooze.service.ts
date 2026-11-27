import { Injectable, signal } from '@angular/core';

import { Occurrence } from './models';

@Injectable({ providedIn: 'root' })
export class SnoozeService {
  private _target = signal<Occurrence | null>(null);
  readonly target = this._target.asReadonly();

  open(occurrence: Occurrence): void {
    this._target.set(occurrence);
  }

  close(): void {
    this._target.set(null);
  }
}
