import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import {
  ShoppingItem,
  ShoppingItemPayload,
  ShoppingList,
  ShoppingListPayload,
  ShoppingTemplate,
  Supermarket,
  SupermarketPayload,
} from './models';
import { OfflineService, isOfflineError } from './offline.service';

const API = '/api/shopping';

@Injectable({ providedIn: 'root' })
export class ShoppingService {
  private http = inject(HttpClient);
  private offline = inject(OfflineService);

  async listSupermarkets(): Promise<Supermarket[]> {
    if (!this.offline.online()) {
      return this.offline.getCachedShoppingSupermarkets() ?? [];
    }
    try {
      const items = await firstValueFrom(
        this.http.get<Supermarket[]>(`${API}/supermarkets/`),
      );
      this.offline.markOnline();
      this.offline.cacheShoppingSupermarkets(items);
      return items;
    } catch (error) {
      if (!this.isRetryable(error)) throw error;
      this.offline.markOffline();
      return this.offline.getCachedShoppingSupermarkets() ?? [];
    }
  }

  async listTemplates(): Promise<ShoppingTemplate[]> {
    if (!this.offline.online()) {
      return this.offline.getCachedShoppingTemplates() ?? [];
    }
    try {
      const templates = await firstValueFrom(
        this.http.get<ShoppingTemplate[]>(`${API}/templates/`),
      );
      this.offline.markOnline();
      this.offline.cacheShoppingTemplates(templates);
      return templates;
    } catch (error) {
      if (!this.isRetryable(error)) throw error;
      this.offline.markOffline();
      return this.offline.getCachedShoppingTemplates() ?? [];
    }
  }

  async createTemplate(payload: {
    name: string;
    items: { text: string; position: number }[];
  }): Promise<ShoppingTemplate> {
    if (!this.offline.online()) {
      throw new Error('Necesitas conexión para editar plantillas.');
    }
    const template = await firstValueFrom(
      this.http.post<ShoppingTemplate>(`${API}/templates/`, payload),
    );
    this.offline.markOnline();
    return template;
  }

  async updateTemplate(
    id: number,
    payload: { name: string; items: { text: string; position: number }[] },
  ): Promise<ShoppingTemplate> {
    if (!this.offline.online()) {
      throw new Error('Necesitas conexión para editar plantillas.');
    }
    const template = await firstValueFrom(
      this.http.patch<ShoppingTemplate>(`${API}/templates/${id}/`, payload),
    );
    this.offline.markOnline();
    return template;
  }

  async deleteTemplate(id: number): Promise<void> {
    if (!this.offline.online()) {
      throw new Error('Necesitas conexión para editar plantillas.');
    }
    await firstValueFrom(this.http.delete<void>(`${API}/templates/${id}/`));
    this.offline.markOnline();
  }

  async createSupermarket(payload: SupermarketPayload): Promise<Supermarket> {    if (!this.offline.online()) {
      return this.offline.queueCreateSupermarket(payload);
    }
    const key = this.newMutationId();
    try {
      const item = await firstValueFrom(
        this.http.post<Supermarket>(`${API}/supermarkets/`, {
          ...payload,
          client_mutation_id: key,
        }),
      );
      this.offline.markOnline();
      return item;
    } catch (error) {
      if (!this.isRetryable(error)) throw error;
      this.offline.markOffline();
      return this.offline.queueCreateSupermarket(payload, key);
    }
  }

  async updateSupermarket(id: number, payload: SupermarketPayload): Promise<Supermarket> {
    if (!this.offline.online()) {
      this.offline.queueUpdateSupermarket(id, payload);
      return { id, ...payload };
    }
    try {
      const item = await firstValueFrom(
        this.http.patch<Supermarket>(`${API}/supermarkets/${id}/`, payload),
      );
      this.offline.markOnline();
      return item;
    } catch (error) {
      if (!this.isRetryable(error)) throw error;
      this.offline.markOffline();
      this.offline.queueUpdateSupermarket(id, payload);
      return { id, ...payload };
    }
  }

  async deleteSupermarket(id: number): Promise<void> {
    if (!this.offline.online()) {
      this.offline.queueDeleteSupermarket(id);
      return;
    }
    try {
      await firstValueFrom(this.http.delete<void>(`${API}/supermarkets/${id}/`));
      this.offline.markOnline();
    } catch (error) {
      if (!this.isRetryable(error)) throw error;
      this.offline.markOffline();
      this.offline.queueDeleteSupermarket(id);
    }
  }

  async listLists(): Promise<ShoppingList[]> {
    if (!this.offline.online()) {
      return this.offline.getCachedShoppingLists() ?? [];
    }
    try {
      const lists = await firstValueFrom(
        this.http.get<ShoppingList[]>(`${API}/lists/`),
      );
      this.offline.markOnline();
      this.offline.cacheShoppingLists(lists);
      return lists;
    } catch (error) {
      if (!this.isRetryable(error)) throw error;
      this.offline.markOffline();
      return this.offline.getCachedShoppingLists() ?? [];
    }
  }

  async getList(id: number): Promise<ShoppingList> {
    if (!this.offline.online()) {
      const cached = this.offline
        .getCachedShoppingLists()
        ?.find((list) => list.id === id);
      if (cached) return cached;
    }
    try {
      const list = await firstValueFrom(
        this.http.get<ShoppingList>(`${API}/lists/${id}/`),
      );
      this.offline.markOnline();
      this.offline.upsertCachedShoppingList(list);
      return list;
    } catch (error) {
      if (!this.isRetryable(error)) throw error;
      this.offline.markOffline();
      const cached = this.offline
        .getCachedShoppingLists()
        ?.find((item) => item.id === id);
      if (!cached) throw error;
      return cached;
    }
  }

  async createList(payload: ShoppingListPayload): Promise<ShoppingList> {
    if (!this.offline.online()) {
      return this.offline.queueCreateShoppingList(payload);
    }
    const key = this.newMutationId();
    try {
      const list = await firstValueFrom(
        this.http.post<ShoppingList>(`${API}/lists/`, {
          ...payload,
          client_mutation_id: key,
        }),
      );
      this.offline.markOnline();
      this.offline.upsertCachedShoppingList(list);
      return list;
    } catch (error) {
      if (!this.isRetryable(error)) throw error;
      this.offline.markOffline();
      return this.offline.queueCreateShoppingList(payload, key);
    }
  }

  async updateList(
    id: number,
    payload: ShoppingListPayload,
  ): Promise<ShoppingList> {
    if (!this.offline.online()) {
      this.offline.queueUpdateShoppingList(id, payload);
      const cached = this.offline
        .getCachedShoppingLists()
        ?.find((list) => list.id === id);
      if (cached) return cached;
    }
    try {
      const list = await firstValueFrom(
        this.http.patch<ShoppingList>(`${API}/lists/${id}/`, payload),
      );
      this.offline.markOnline();
      this.offline.upsertCachedShoppingList(list);
      return list;
    } catch (error) {
      if (!this.isRetryable(error)) throw error;
      this.offline.markOffline();
      this.offline.queueUpdateShoppingList(id, payload);
      const cached = this.offline
        .getCachedShoppingLists()
        ?.find((list) => list.id === id);
      if (!cached) throw error;
      return cached;
    }
  }

  async deleteList(id: number): Promise<void> {
    if (!this.offline.online()) {
      this.offline.queueDeleteShoppingList(id);
      return;
    }
    try {
      await firstValueFrom(this.http.delete<void>(`${API}/lists/${id}/`));
      this.offline.markOnline();
      this.offline.removeCachedShoppingList(id);
    } catch (error) {
      if (!this.isRetryable(error)) throw error;
      this.offline.markOffline();
      this.offline.queueDeleteShoppingList(id);
    }
  }

  async createItem(payload: ShoppingItemPayload): Promise<ShoppingItem> {
    if (!this.offline.online()) {
      return this.offline.queueCreateShoppingItem(payload);
    }
    const key = this.newMutationId();
    try {
      const item = await firstValueFrom(
        this.http.post<ShoppingItem>(`${API}/items/`, {
          ...payload,
          client_mutation_id: key,
        }),
      );
      this.offline.markOnline();
      this.offline.upsertShoppingItem(item);
      return item;
    } catch (error) {
      if (!this.isRetryable(error)) throw error;
      this.offline.markOffline();
      return this.offline.queueCreateShoppingItem(payload, key);
    }
  }

  async updateItem(
    id: number,
    payload: { text?: string; checked?: boolean; position?: number },
  ): Promise<ShoppingItem> {
    if (!this.offline.online()) {
      return this.offline.queueUpdateShoppingItem(id, payload);
    }
    try {
      const item = await firstValueFrom(
        this.http.patch<ShoppingItem>(`${API}/items/${id}/`, payload),
      );
      this.offline.markOnline();
      this.offline.upsertShoppingItem(item);
      return item;
    } catch (error) {
      if (!this.isRetryable(error)) throw error;
      this.offline.markOffline();
      return this.offline.queueUpdateShoppingItem(id, payload);
    }
  }

  async deleteItem(id: number): Promise<void> {
    if (!this.offline.online()) {
      this.offline.queueDeleteShoppingItem(id);
      return;
    }
    try {
      await firstValueFrom(this.http.delete<void>(`${API}/items/${id}/`));
      this.offline.markOnline();
      this.offline.removeCachedShoppingItem(id);
    } catch (error) {
      if (!this.isRetryable(error)) throw error;
      this.offline.markOffline();
      this.offline.queueDeleteShoppingItem(id);
    }
  }

  async closeList(id: number, amount: string, ticket: File | null): Promise<ShoppingList> {
    if (!this.offline.online()) {
      return this.offline.queueCloseShoppingList(id, amount);
    }
    try {
      const form = new FormData();
      form.append('total_amount', amount);
      if (ticket) form.append('ticket', ticket);
      const list = await firstValueFrom(
        this.http.post<ShoppingList>(`${API}/lists/${id}/close/`, form),
      );
      this.offline.markOnline();
      this.offline.upsertCachedShoppingList(list);
      return list;
    } catch (error) {
      if (!this.isRetryable(error)) throw error;
      this.offline.markOffline();
      return this.offline.queueCloseShoppingList(id, amount);
    }
  }

  async updatePurchase(
    id: number,
    amount: string,
    ticket: File | null,
    removeTicket = false,
    reflectExpense?: boolean,
    budgetAccountId?: number | null,
  ): Promise<ShoppingList> {
    if (!this.offline.online()) {
      return this.offline.queueUpdateShoppingPurchase(
        id,
        amount,
        reflectExpense,
        budgetAccountId,
      );
    }
    try {
      const form = new FormData();
      form.append('total_amount', amount);
      if (ticket) form.append('ticket', ticket);
      if (removeTicket) form.append('remove_ticket', '1');
      if (reflectExpense !== undefined) {
        form.append('reflect_expense', reflectExpense ? '1' : '0');
      }
      if (budgetAccountId !== undefined) {
        form.append('budget_account_id', String(budgetAccountId ?? 0));
      }
      const list = await firstValueFrom(
        this.http.patch<ShoppingList>(`${API}/lists/${id}/purchase/`, form),
      );
      this.offline.markOnline();
      this.offline.upsertCachedShoppingList(list);
      return list;
    } catch (error) {
      if (!this.isRetryable(error)) throw error;
      this.offline.markOffline();
      return this.offline.queueUpdateShoppingPurchase(
        id,
        amount,
        reflectExpense,
        budgetAccountId,
      );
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
