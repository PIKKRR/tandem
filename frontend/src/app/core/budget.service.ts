import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import {
  BudgetAccount,
  BudgetAccountPayload,
  BudgetTag,
  BudgetTagPayload,
  BudgetTransaction,
  BudgetTransactionPayload,
} from './models';
import { OfflineService, isOfflineError } from './offline.service';

const API = '/api/budget';

@Injectable({ providedIn: 'root' })
export class BudgetService {
  private http = inject(HttpClient);
  private offline = inject(OfflineService);

  async listAccounts(): Promise<BudgetAccount[]> {
    if (!this.offline.online()) {
      return this.offline.getCachedBudgetAccounts() ?? [];
    }
    try {
      const accounts = await firstValueFrom(
        this.http.get<BudgetAccount[]>(`${API}/accounts/`),
      );
      this.offline.markOnline();
      this.offline.cacheBudgetAccounts(accounts);
      return accounts;
    } catch (error) {
      if (!this.isRetryable(error)) throw error;
      this.offline.markOffline();
      return this.offline.getCachedBudgetAccounts() ?? [];
    }
  }

  async createAccount(payload: BudgetAccountPayload): Promise<BudgetAccount> {
    if (!this.offline.online()) {
      return this.offline.queueCreateBudgetAccount(payload);
    }
    const clientMutationId = this.newMutationId();
    try {
      const account = await firstValueFrom(
        this.http.post<BudgetAccount>(`${API}/accounts/`, {
          ...payload,
          client_mutation_id: clientMutationId,
        }),
      );
      this.offline.markOnline();
      const cached = this.offline.getCachedBudgetAccounts();
      if (cached) this.offline.cacheBudgetAccounts([...cached, account]);
      return account;
    } catch (error) {
      if (!this.isRetryable(error)) throw error;
      this.offline.markOffline();
      return this.offline.queueCreateBudgetAccount(payload, clientMutationId);
    }
  }

  async updateAccount(id: number, payload: BudgetAccountPayload): Promise<BudgetAccount> {
    if (!this.offline.online()) {
      this.offline.queueUpdateBudgetAccount(id, payload);
      const cached = this.offline
        .getCachedBudgetAccounts()
        ?.find((item) => item.id === id);
      if (cached) return cached;
      return {
        id,
        name: payload.name,
        color: payload.color,
        balance: '0.00',
        income_total: '0.00',
        expense_total: '0.00',
        transaction_count: 0,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
    }
    try {
      const account = await firstValueFrom(
        this.http.patch<BudgetAccount>(`${API}/accounts/${id}/`, payload),
      );
      this.offline.markOnline();
      const cached = this.offline.getCachedBudgetAccounts();
      if (cached) {
        this.offline.cacheBudgetAccounts(
          cached.map((item) => (item.id === id ? account : item)),
        );
      }
      return account;
    } catch (error) {
      if (!this.isRetryable(error)) throw error;
      this.offline.markOffline();
      this.offline.queueUpdateBudgetAccount(id, payload);
      return {
        id,
        name: payload.name,
        color: payload.color,
        balance: '0.00',
        income_total: '0.00',
        expense_total: '0.00',
        transaction_count: 0,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
    }
  }

  async deleteAccount(id: number): Promise<void> {
    if (!this.offline.online()) {
      this.offline.queueDeleteBudgetAccount(id);
      return;
    }
    try {
      await firstValueFrom(this.http.delete<void>(`${API}/accounts/${id}/`));
      this.offline.markOnline();
      const cached = this.offline.getCachedBudgetAccounts();
      if (cached) {
        this.offline.cacheBudgetAccounts(cached.filter((item) => item.id !== id));
      }
    } catch (error) {
      if (!this.isRetryable(error)) throw error;
      this.offline.markOffline();
      this.offline.queueDeleteBudgetAccount(id);
    }
  }

  async listTransactions(accountId: number): Promise<BudgetTransaction[]> {
    if (!this.offline.online()) {
      return this.offline.getCachedBudgetTransactions(accountId) ?? [];
    }
    try {
      const transactions = await firstValueFrom(
        this.http.get<BudgetTransaction[]>(`${API}/transactions/`, {
          params: { account: accountId },
        }),
      );
      this.offline.markOnline();
      this.offline.cacheBudgetTransactions(accountId, transactions);
      return transactions;
    } catch (error) {
      if (!this.isRetryable(error)) throw error;
      this.offline.markOffline();
      return this.offline.getCachedBudgetTransactions(accountId) ?? [];
    }
  }

  async createTransaction(
    payload: BudgetTransactionPayload,
  ): Promise<BudgetTransaction> {
    if (!this.offline.online()) {
      return this.offline.queueCreateBudgetTransaction(
        payload.account_id,
        payload,
      );
    }
    const clientMutationId = this.newMutationId();
    try {
      const transaction = await firstValueFrom(
        this.http.post<BudgetTransaction>(`${API}/transactions/`, {
          ...payload,
          client_mutation_id: clientMutationId,
        }),
      );
      this.offline.markOnline();
      const cached = this.offline.getCachedBudgetTransactions(payload.account_id);
      if (cached) {
        this.offline.cacheBudgetTransactions(payload.account_id, [
          transaction,
          ...cached,
        ]);
      }
      return transaction;
    } catch (error) {
      if (!this.isRetryable(error)) throw error;
      this.offline.markOffline();
      return this.offline.queueCreateBudgetTransaction(
        payload.account_id,
        payload,
        clientMutationId,
      );
    }
  }

  async updateTransaction(
    id: number,
    payload: BudgetTransactionPayload,
  ): Promise<BudgetTransaction> {
    if (!this.offline.online()) {
      this.offline.queueUpdateBudgetTransaction(id, payload);
      const cached = this.offline
        .getCachedBudgetTransactions(payload.account_id)
        ?.find((item) => item.id === id);
      if (cached) return cached;
      const tag = this.offline
        .getCachedBudgetTags()
        ?.find((item) => item.id === payload.tag_id) ?? {
        id: payload.tag_id,
        name: 'Etiqueta',
        color: '#8E8E93',
      };
      const now = new Date().toISOString();
      return {
        id,
        account_id: payload.account_id,
        kind: payload.kind,
        kind_label: payload.kind === 'income' ? 'Ingreso' : 'Gasto',
        amount: payload.amount,
        description: payload.description ?? '',
        tag,
        occurred_on: payload.occurred_on,
        created_by: null,
        created_at: now,
        updated_at: now,
      };
    }
    try {
      const transaction = await firstValueFrom(
        this.http.patch<BudgetTransaction>(`${API}/transactions/${id}/`, payload),
      );
      this.offline.markOnline();
      const cached = this.offline.getCachedBudgetTransactions(payload.account_id);
      if (cached) {
        this.offline.cacheBudgetTransactions(
          payload.account_id,
          cached.map((item) => (item.id === id ? transaction : item)),
        );
      }
      return transaction;
    } catch (error) {
      if (!this.isRetryable(error)) throw error;
      this.offline.markOffline();
      this.offline.queueUpdateBudgetTransaction(id, payload);
      const cached = this.offline
        .getCachedBudgetTransactions(payload.account_id)
        ?.find((item) => item.id === id);
      if (!cached) throw error;
      return cached;
    }
  }

  async deleteTransaction(id: number): Promise<void> {
    if (!this.offline.online()) {
      this.offline.queueDeleteBudgetTransaction(id);
      return;
    }
    try {
      await firstValueFrom(this.http.delete<void>(`${API}/transactions/${id}/`));
      this.offline.markOnline();
    } catch (error) {
      if (!this.isRetryable(error)) throw error;
      this.offline.markOffline();
      this.offline.queueDeleteBudgetTransaction(id);
    }
  }

  async listTags(): Promise<BudgetTag[]> {
    if (!this.offline.online()) {
      return this.offline.getCachedBudgetTags() ?? [];
    }
    try {
      const tags = await firstValueFrom(this.http.get<BudgetTag[]>(`${API}/tags/`));
      this.offline.markOnline();
      this.offline.cacheBudgetTags(tags);
      return tags;
    } catch (error) {
      if (!this.isRetryable(error)) throw error;
      this.offline.markOffline();
      return this.offline.getCachedBudgetTags() ?? [];
    }
  }

  async createTag(payload: BudgetTagPayload): Promise<BudgetTag> {
    if (!this.offline.online()) {
      return this.offline.queueCreateBudgetTag(payload);
    }
    const clientMutationId = this.newMutationId();
    try {
      const tag = await firstValueFrom(
        this.http.post<BudgetTag>(`${API}/tags/`, {
          ...payload,
          client_mutation_id: clientMutationId,
        }),
      );
      this.offline.markOnline();
      const cached = this.offline.getCachedBudgetTags();
      if (cached) this.offline.cacheBudgetTags([...cached, tag]);
      return tag;
    } catch (error) {
      if (!this.isRetryable(error)) throw error;
      this.offline.markOffline();
      return this.offline.queueCreateBudgetTag(payload, clientMutationId);
    }
  }

  async updateTag(id: number, payload: BudgetTagPayload): Promise<BudgetTag> {
    if (!this.offline.online()) {
      this.offline.queueUpdateBudgetTag(id, payload);
      return { id, name: payload.name, color: payload.color };
    }
    try {
      const tag = await firstValueFrom(
        this.http.patch<BudgetTag>(`${API}/tags/${id}/`, payload),
      );
      this.offline.markOnline();
      const cached = this.offline.getCachedBudgetTags();
      if (cached) {
        this.offline.cacheBudgetTags(
          cached.map((item) => (item.id === id ? tag : item)),
        );
      }
      return tag;
    } catch (error) {
      if (!this.isRetryable(error)) throw error;
      this.offline.markOffline();
      this.offline.queueUpdateBudgetTag(id, payload);
      return { id, name: payload.name, color: payload.color };
    }
  }

  async deleteTag(id: number): Promise<void> {
    if (!this.offline.online()) {
      this.offline.queueDeleteBudgetTag(id);
      return;
    }
    try {
      await firstValueFrom(this.http.delete<void>(`${API}/tags/${id}/`));
      this.offline.markOnline();
      const cached = this.offline.getCachedBudgetTags();
      if (cached) {
        this.offline.cacheBudgetTags(cached.filter((item) => item.id !== id));
      }
    } catch (error) {
      if (!this.isRetryable(error)) throw error;
      this.offline.markOffline();
      this.offline.queueDeleteBudgetTag(id);
    }
  }

  private newMutationId(): string {
    if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
      return crypto.randomUUID();
    }
    return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  private isRetryable(error: unknown): boolean {
    return (
      isOfflineError(error) ||
      (error instanceof HttpErrorResponse && error.status >= 500)
    );
  }
}
