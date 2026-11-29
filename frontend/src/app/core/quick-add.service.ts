import { Injectable, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class QuickAddService {
  private _budgetTransaction = signal(0);
  private _shoppingList = signal(0);
  readonly budgetTransaction = this._budgetTransaction.asReadonly();
  readonly shoppingList = this._shoppingList.asReadonly();

  requestBudgetTransaction(): void {
    this._budgetTransaction.update((value) => value + 1);
  }

  requestShoppingList(): void {
    this._shoppingList.update((value) => value + 1);
  }
}
