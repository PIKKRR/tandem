import { Injectable, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class QuickAddService {
  private _budgetTransaction = signal(0);
  readonly budgetTransaction = this._budgetTransaction.asReadonly();

  requestBudgetTransaction(): void {
    this._budgetTransaction.update((value) => value + 1);
  }
}
