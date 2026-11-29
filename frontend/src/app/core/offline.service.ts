import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { apiErrorMessage } from './api.util';
import { AuthService } from './auth.service';
import { addDays, recurrenceDescription } from './date.util';
import {
  BudgetAccount,
  BudgetAccountPayload,
  BudgetTag,
  BudgetTagPayload,
  BudgetTransaction,
  BudgetTransactionPayload,
  Couple,
  EventPayload,
  EventSeries,
  Occurrence,
  OccurrenceQuery,
  ParticipantState,
  ShoppingItem,
  ShoppingItemPayload,
  ShoppingList,
  ShoppingListPayload,
  ShoppingTemplate,
  Supermarket,
  SupermarketPayload,
  typeLabel,
} from './models';
import { RefreshService } from './refresh.service';
import { ToastService } from './toast.service';

export type MutationKind =
  | 'create-event'
  | 'update-event'
  | 'delete-event'
  | 'complete'
  | 'uncomplete'
  | 'snooze'
  | 'create-budget-account'
  | 'update-budget-account'
  | 'delete-budget-account'
  | 'create-budget-transaction'
  | 'update-budget-transaction'
  | 'delete-budget-transaction'
  | 'create-budget-tag'
  | 'update-budget-tag'
  | 'delete-budget-tag'
  | 'create-supermarket'
  | 'update-supermarket'
  | 'delete-supermarket'
  | 'create-shopping-list'
  | 'update-shopping-list'
  | 'delete-shopping-list'
  | 'create-shopping-item'
  | 'update-shopping-item'
  | 'delete-shopping-item'
  | 'close-shopping-list'
  | 'update-shopping-purchase';

export interface PendingMutation {
  id: string;
  kind: MutationKind;
  method: 'POST' | 'PATCH' | 'DELETE';
  url: string;
  body?: unknown;
  createdAt: number;
  label: string;
  tempEventId?: number;
  tempOccurrenceId?: number;
  tempAccountId?: number;
  tempTransactionId?: number;
  tempTagId?: number;
  tempSupermarketId?: number;
  tempShoppingListId?: number;
  tempShoppingItemId?: number;
}

interface CacheEntry<T> {
  at: number;
  data: T;
}

const QUEUE_KEY = 'tandem.offline.queue';
const CACHE_PREFIX = 'tandem.cache.';
const OCCURRENCE_PREFIX = 'tandem.cache.occ.';
const EVENT_OCCURRENCE_PREFIX = 'tandem.cache.eventocc.';
const EVENT_PREFIX = 'tandem.cache.event.';
const BUDGET_ACCOUNTS_KEY = 'tandem.cache.budget.accounts';
const BUDGET_TAGS_KEY = 'tandem.cache.budget.tags';
const BUDGET_TRANSACTIONS_PREFIX = 'tandem.cache.budget.tx.';
const SHOPPING_SUPERMARKETS_KEY = 'tandem.cache.shopping.supermarkets';
const SHOPPING_LISTS_KEY = 'tandem.cache.shopping.lists';
const SHOPPING_TEMPLATES_KEY = 'tandem.cache.shopping.templates';
const MAX_OCCURRENCE_CACHES = 30;

export function isOfflineError(error: unknown): boolean {
  return (
    error instanceof HttpErrorResponse &&
    [0, 502, 503, 504].includes(error.status)
  );
}

@Injectable({ providedIn: 'root' })
export class OfflineService {
  private http = inject(HttpClient);
  private auth = inject(AuthService);
  private toast = inject(ToastService);
  private refresh = inject(RefreshService);

  private _online = signal(
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );
  private _pending = signal<PendingMutation[]>(this.readQueue());
  private _syncing = signal(false);
  private tempCounter = 0;
  private flushTimer: ReturnType<typeof setTimeout> | null = null;

  readonly online = this._online.asReadonly();
  readonly pending = this._pending.asReadonly();
  readonly pendingCount = computed(() => this._pending().length);
  readonly syncing = this._syncing.asReadonly();

  constructor() {
    if (typeof window === 'undefined') return;
    window.addEventListener('online', () => {
      this._online.set(true);
      void this.flush();
    });
    window.addEventListener('offline', () => this._online.set(false));
    window.setInterval(() => {
      if (!this._online()) void this.probe();
    }, 15_000);
    window.setTimeout(() => void this.flush(), 1_200);
  }

  markOnline(): void {
    if (!this._online()) {
      this._online.set(true);
      void this.flush();
    }
  }

  markOffline(): void {
    this._online.set(false);
  }

  async probe(): Promise<void> {
    try {
      await firstValueFrom(this.http.get('/api/health/'));
      this.markOnline();
    } catch {
      this._online.set(false);
    }
  }

  // ── Caché de lectura ────────────────────────────────────────
  getCachedCouple(): Couple | null {
    return this.readCache<Couple>(`${CACHE_PREFIX}couple`);
  }

  cacheCouple(couple: Couple): void {
    this.writeCache(`${CACHE_PREFIX}couple`, couple);
  }

  getCachedEvent(id: number): EventSeries | null {
    return this.readCache<EventSeries>(`${EVENT_PREFIX}${id}`);
  }

  cacheEvent(event: EventSeries): void {
    this.writeCache(`${EVENT_PREFIX}${event.id}`, event);
  }

  getCachedEventOccurrences(eventId: number): Occurrence[] | null {
    return this.readCache<Occurrence[]>(
      `${EVENT_OCCURRENCE_PREFIX}${eventId}`,
    );
  }

  cacheEventOccurrences(eventId: number, occurrences: Occurrence[]): void {
    this.writeCache(`${EVENT_OCCURRENCE_PREFIX}${eventId}`, occurrences);
  }

  getCachedOccurrences(query: OccurrenceQuery): Occurrence[] | null {
    return this.readCache<Occurrence[]>(this.occurrenceKey(query));
  }

  cacheOccurrences(query: OccurrenceQuery, occurrences: Occurrence[]): void {
    this.writeCache(this.occurrenceKey(query), occurrences);
    this.pruneOccurrenceCaches();
  }

  getCachedOccurrence(id: number): Occurrence | null {
    const direct = this.readCache<Occurrence>(`${OCCURRENCE_PREFIX}one.${id}`);
    if (direct) return direct;
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (!key || !key.startsWith(OCCURRENCE_PREFIX)) continue;
      const entry = this.readCache<Occurrence[] | Occurrence>(key);
      if (!entry) continue;
      const list = Array.isArray(entry) ? entry : [entry];
      const found = list.find((item) => item.id === id);
      if (found) return found;
    }
    return null;
  }

  cacheOccurrence(occurrence: Occurrence): void {
    this.writeCache(`${OCCURRENCE_PREFIX}one.${occurrence.id}`, occurrence);
  }

  removeEventCaches(eventId: number): void {
    this.removeCache(`${EVENT_PREFIX}${eventId}`);
    this.removeCache(`${EVENT_OCCURRENCE_PREFIX}${eventId}`);
    for (let index = localStorage.length - 1; index >= 0; index -= 1) {
      const key = localStorage.key(index);
      if (!key?.startsWith(OCCURRENCE_PREFIX)) continue;
      const list = this.readCache<Occurrence[]>(key);
      if (!Array.isArray(list)) continue;
      const filtered = list.filter((item) => item.event_id !== eventId);
      if (filtered.length !== list.length) this.writeCache(key, filtered);
    }
  }

  // ── Caché de gastos ─────────────────────────────────────────
  getCachedBudgetAccounts(): BudgetAccount[] | null {
    return this.readCache<BudgetAccount[]>(BUDGET_ACCOUNTS_KEY);
  }

  cacheBudgetAccounts(accounts: BudgetAccount[]): void {
    this.writeCache(BUDGET_ACCOUNTS_KEY, accounts);
  }

  getCachedBudgetTags(): BudgetTag[] | null {
    return this.readCache<BudgetTag[]>(BUDGET_TAGS_KEY);
  }

  cacheBudgetTags(tags: BudgetTag[]): void {
    this.writeCache(BUDGET_TAGS_KEY, tags);
  }

  getCachedBudgetTransactions(accountId: number): BudgetTransaction[] | null {
    return this.readCache<BudgetTransaction[]>(
      `${BUDGET_TRANSACTIONS_PREFIX}${accountId}`,
    );
  }

  cacheBudgetTransactions(
    accountId: number,
    transactions: BudgetTransaction[],
  ): void {
    this.writeCache(`${BUDGET_TRANSACTIONS_PREFIX}${accountId}`, transactions);
  }

  // ── Caché de compra ─────────────────────────────────────────
  getCachedShoppingSupermarkets(): Supermarket[] | null {
    return this.readCache<Supermarket[]>(SHOPPING_SUPERMARKETS_KEY);
  }

  cacheShoppingSupermarkets(supermarkets: Supermarket[]): void {
    this.writeCache(SHOPPING_SUPERMARKETS_KEY, supermarkets);
  }

  getCachedShoppingTemplates(): ShoppingTemplate[] | null {
    return this.readCache<ShoppingTemplate[]>(SHOPPING_TEMPLATES_KEY);
  }

  cacheShoppingTemplates(templates: ShoppingTemplate[]): void {
    this.writeCache(SHOPPING_TEMPLATES_KEY, templates);
  }

  getCachedShoppingLists(): ShoppingList[] | null {
    return this.readCache<ShoppingList[]>(SHOPPING_LISTS_KEY);
  }

  cacheShoppingLists(lists: ShoppingList[]): void {
    this.writeCache(SHOPPING_LISTS_KEY, lists);
  }

  upsertCachedShoppingList(list: ShoppingList): void {
    const lists = this.getCachedShoppingLists() ?? [];
    const normalized = this.recalcShoppingList(list);
    this.cacheShoppingLists(
      lists.some((item) => item.id === normalized.id)
        ? lists.map((item) => (item.id === normalized.id ? normalized : item))
        : [normalized, ...lists],
    );
  }

  removeCachedShoppingList(id: number): void {
    const lists = this.getCachedShoppingLists() ?? [];
    this.cacheShoppingLists(lists.filter((list) => list.id !== id));
  }

  upsertShoppingItem(item: ShoppingItem): void {
    const lists = this.getCachedShoppingLists() ?? [];
    this.cacheShoppingLists(
      lists.map((list) => {
        if (list.id !== item.shopping_list_id) return list;
        const items = list.items.some((existing) => existing.id === item.id)
          ? list.items.map((existing) => (existing.id === item.id ? item : existing))
          : [...list.items, item];
        return this.recalcShoppingList({ ...list, items });
      }),
    );
  }

  removeCachedShoppingItem(id: number): void {
    const lists = this.getCachedShoppingLists() ?? [];
    this.cacheShoppingLists(
      lists.map((list) => {
        if (!list.items.some((item) => item.id === id)) return list;
        return this.recalcShoppingList({
          ...list,
          items: list.items.filter((item) => item.id !== id),
        });
      }),
    );
  }

  clearAll(): void {
    if (typeof localStorage === 'undefined') return;
    const keys: string[] = [];
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (key?.startsWith(CACHE_PREFIX) || key === QUEUE_KEY) keys.push(key);
    }
    keys.forEach((key) => localStorage.removeItem(key));
    this._pending.set([]);
  }

  // ── Cola de escritura ───────────────────────────────────────
  queueCreateEvent(payload: EventPayload, clientMutationId?: string): EventSeries {
    const tempEventId = this.nextTempId();
    const tempOccurrenceId = this.nextTempId();
    const event = this.buildSyntheticEvent(payload, tempEventId);
    const mutationId = clientMutationId ?? this.mutationId();
    this.enqueue({
      id: mutationId,
      kind: 'create-event',
      method: 'POST',
      url: '/api/events/',
      body: { ...payload, client_mutation_id: mutationId },
      createdAt: Date.now(),
      label: `Crear «${payload.title}»`,
      tempEventId,
      tempOccurrenceId,
    });
    return event;
  }

  queueUpdateEvent(id: number, payload: Partial<EventPayload>): EventSeries | null {
    this.enqueue({
      id: this.mutationId(),
      kind: 'update-event',
      method: 'PATCH',
      url: `/api/events/${id}/`,
      body: payload,
      createdAt: Date.now(),
      label: `Editar «${payload.title ?? `evento ${id}`}»`,
    });
    const cached = this.getCachedEvent(id);
    if (!cached) return null;
    const updated = this.mergeEvent(cached, payload);
    this.cacheEvent(updated);
    return updated;
  }

  queueDeleteEvent(id: number): void {
    this.enqueue({
      id: this.mutationId(),
      kind: 'delete-event',
      method: 'DELETE',
      url: `/api/events/${id}/`,
      body: undefined,
      createdAt: Date.now(),
      label: `Eliminar evento ${id}`,
    });
    this.removeEventCaches(id);
  }

  queueComplete(id: number, completed: boolean, clientMutationId?: string): void {
    const mutationId = clientMutationId ?? this.mutationId();
    this.enqueue({
      id: mutationId,
      kind: completed ? 'complete' : 'uncomplete',
      method: 'POST',
      url: `/api/occurrences/${id}/complete/`,
      body: { completed, client_mutation_id: mutationId },
      createdAt: Date.now(),
      label: completed ? 'Completar evento' : 'Desmarcar evento',
    });
  }

  queueSnooze(
    id: number,
    body: { minutes?: number; until?: string },
    clientMutationId?: string,
  ): void {
    const mutationId = clientMutationId ?? this.mutationId();
    this.enqueue({
      id: mutationId,
      kind: 'snooze',
      method: 'POST',
      url: `/api/occurrences/${id}/snooze/`,
      body: { ...body, client_mutation_id: mutationId },
      createdAt: Date.now(),
      label: 'Posponer evento',
    });
  }

  // ── Cola de gastos ──────────────────────────────────────────
  queueCreateBudgetAccount(
    payload: BudgetAccountPayload,
    clientMutationId?: string,
  ): BudgetAccount {
    const id = this.nextTempId();
    const key = clientMutationId ?? this.mutationId();
    const now = new Date().toISOString();
    const account: BudgetAccount = {
      id,
      name: payload.name,
      color: payload.color,
      balance: '0.00',
      income_total: '0.00',
      expense_total: '0.00',
      transaction_count: 0,
      created_at: now,
      updated_at: now,
    };
    const accounts = this.getCachedBudgetAccounts() ?? [];
    this.cacheBudgetAccounts([...accounts, account]);
    this.enqueue({
      id: key,
      kind: 'create-budget-account',
      method: 'POST',
      url: '/api/budget/accounts/',
      body: { ...payload, client_mutation_id: key },
      createdAt: Date.now(),
      label: `Crear sobre «${payload.name}»`,
      tempAccountId: id,
    });
    return account;
  }

  queueUpdateBudgetAccount(id: number, payload: BudgetAccountPayload): void {
    this.enqueue({
      id: this.mutationId(),
      kind: 'update-budget-account',
      method: 'PATCH',
      url: `/api/budget/accounts/${id}/`,
      body: payload,
      createdAt: Date.now(),
      label: `Editar sobre «${payload.name}»`,
    });
    const accounts = this.getCachedBudgetAccounts();
    if (!accounts) return;
    this.cacheBudgetAccounts(
      accounts.map((account) =>
        account.id === id
          ? { ...account, name: payload.name, color: payload.color }
          : account,
      ),
    );
  }

  queueDeleteBudgetAccount(id: number): void {
    this.enqueue({
      id: this.mutationId(),
      kind: 'delete-budget-account',
      method: 'DELETE',
      url: `/api/budget/accounts/${id}/`,
      createdAt: Date.now(),
      label: 'Eliminar sobre',
    });
    const accounts = this.getCachedBudgetAccounts();
    if (accounts) {
      this.cacheBudgetAccounts(accounts.filter((account) => account.id !== id));
    }
    this.removeCache(`${BUDGET_TRANSACTIONS_PREFIX}${id}`);
  }

  queueCreateBudgetTransaction(
    accountId: number,
    payload: BudgetTransactionPayload,
    clientMutationId?: string,
  ): BudgetTransaction {
    const id = this.nextTempId();
    const key = clientMutationId ?? this.mutationId();
    const now = new Date().toISOString();
    const tag = this.budgetTagFor(payload.tag_id);
    const transaction: BudgetTransaction = {
      id,
      account_id: accountId,
      kind: payload.kind,
      kind_label: payload.kind === 'income' ? 'Ingreso' : 'Gasto',
      amount: payload.amount,
      description: payload.description ?? '',
      tag,
      occurred_on: payload.occurred_on,
      created_by: this.auth.user(),
      created_at: now,
      updated_at: now,
    };
    const list = this.getCachedBudgetTransactions(accountId) ?? [];
    this.cacheBudgetTransactions(
      accountId,
      this.sortBudgetTransactions([transaction, ...list]),
    );
    this.recalculateBudgetAccount(accountId);
    this.enqueue({
      id: key,
      kind: 'create-budget-transaction',
      method: 'POST',
      url: '/api/budget/transactions/',
      body: { ...payload, account_id: accountId, client_mutation_id: key },
      createdAt: Date.now(),
      label: `Añadir ${payload.kind === 'income' ? 'ingreso' : 'gasto'}`,
      tempTransactionId: id,
    });
    return transaction;
  }

  queueUpdateBudgetTransaction(
    id: number,
    payload: BudgetTransactionPayload,
  ): void {
    this.enqueue({
      id: this.mutationId(),
      kind: 'update-budget-transaction',
      method: 'PATCH',
      url: `/api/budget/transactions/${id}/`,
      body: payload,
      createdAt: Date.now(),
      label: 'Editar movimiento',
    });
    const existing = this.findCachedBudgetTransaction(id);
    if (!existing) return;
    const updated: BudgetTransaction = {
      ...existing,
      account_id: payload.account_id,
      kind: payload.kind,
      kind_label: payload.kind === 'income' ? 'Ingreso' : 'Gasto',
      amount: payload.amount,
      description: payload.description ?? '',
      tag: this.budgetTagFor(payload.tag_id),
      occurred_on: payload.occurred_on,
      updated_at: new Date().toISOString(),
    };
    const list = this.getCachedBudgetTransactions(existing.account_id) ?? [];
    this.cacheBudgetTransactions(
      existing.account_id,
      this.sortBudgetTransactions(
        list.map((item) => (item.id === id ? updated : item)),
      ),
    );
    this.recalculateBudgetAccount(existing.account_id);
  }

  queueDeleteBudgetTransaction(id: number): void {
    this.enqueue({
      id: this.mutationId(),
      kind: 'delete-budget-transaction',
      method: 'DELETE',
      url: `/api/budget/transactions/${id}/`,
      createdAt: Date.now(),
      label: 'Eliminar movimiento',
    });
    const existing = this.findCachedBudgetTransaction(id);
    if (!existing) return;
    const list = this.getCachedBudgetTransactions(existing.account_id) ?? [];
    this.cacheBudgetTransactions(
      existing.account_id,
      list.filter((item) => item.id !== id),
    );
    this.recalculateBudgetAccount(existing.account_id);
  }

  queueCreateBudgetTag(
    payload: BudgetTagPayload,
    clientMutationId?: string,
  ): BudgetTag {
    const id = this.nextTempId();
    const key = clientMutationId ?? this.mutationId();
    const tag: BudgetTag = { id, name: payload.name, color: payload.color };
    const tags = this.getCachedBudgetTags() ?? [];
    this.cacheBudgetTags([...tags, tag]);
    this.enqueue({
      id: key,
      kind: 'create-budget-tag',
      method: 'POST',
      url: '/api/budget/tags/',
      body: { ...payload, client_mutation_id: key },
      createdAt: Date.now(),
      label: `Crear etiqueta «${payload.name}»`,
      tempTagId: id,
    });
    return tag;
  }

  queueUpdateBudgetTag(id: number, payload: BudgetTagPayload): void {
    this.enqueue({
      id: this.mutationId(),
      kind: 'update-budget-tag',
      method: 'PATCH',
      url: `/api/budget/tags/${id}/`,
      body: payload,
      createdAt: Date.now(),
      label: `Editar etiqueta «${payload.name}»`,
    });
    const tags = this.getCachedBudgetTags();
    if (!tags) return;
    this.cacheBudgetTags(
      tags.map((tag) =>
        tag.id === id ? { ...tag, name: payload.name, color: payload.color } : tag,
      ),
    );
  }

  queueDeleteBudgetTag(id: number): void {
    this.enqueue({
      id: this.mutationId(),
      kind: 'delete-budget-tag',
      method: 'DELETE',
      url: `/api/budget/tags/${id}/`,
      createdAt: Date.now(),
      label: 'Eliminar etiqueta',
    });
    const tags = this.getCachedBudgetTags();
    if (tags) {
      this.cacheBudgetTags(tags.filter((tag) => tag.id !== id));
    }
  }

  // ── Cola de compra ──────────────────────────────────────────
  queueCreateSupermarket(
    payload: SupermarketPayload,
    clientMutationId?: string,
  ): Supermarket {
    const id = this.nextTempId();
    const key = clientMutationId ?? this.mutationId();
    const supermarket: Supermarket = { id, ...payload };
    const supermarkets = this.getCachedShoppingSupermarkets() ?? [];
    this.cacheShoppingSupermarkets([...supermarkets, supermarket]);
    this.enqueue({
      id: key,
      kind: 'create-supermarket',
      method: 'POST',
      url: '/api/shopping/supermarkets/',
      body: { ...payload, client_mutation_id: key },
      createdAt: Date.now(),
      label: `Crear supermercado «${payload.name}»`,
      tempSupermarketId: id,
    });
    return supermarket;
  }

  queueUpdateSupermarket(id: number, payload: SupermarketPayload): void {
    this.enqueue({
      id: this.mutationId(),
      kind: 'update-supermarket',
      method: 'PATCH',
      url: `/api/shopping/supermarkets/${id}/`,
      body: payload,
      createdAt: Date.now(),
      label: `Editar supermercado «${payload.name}»`,
    });
    const supermarkets = this.getCachedShoppingSupermarkets();
    if (supermarkets) {
      this.cacheShoppingSupermarkets(
        supermarkets.map((item) =>
          item.id === id ? { ...item, ...payload } : item,
        ),
      );
    }
  }

  queueDeleteSupermarket(id: number): void {
    this.enqueue({
      id: this.mutationId(),
      kind: 'delete-supermarket',
      method: 'DELETE',
      url: `/api/shopping/supermarkets/${id}/`,
      createdAt: Date.now(),
      label: 'Eliminar supermercado',
    });
    const supermarkets = this.getCachedShoppingSupermarkets();
    if (supermarkets) {
      this.cacheShoppingSupermarkets(supermarkets.filter((item) => item.id !== id));
    }
  }

  queueCreateShoppingList(
    payload: ShoppingListPayload,
    clientMutationId?: string,
  ): ShoppingList {
    const id = this.nextTempId();
    const key = clientMutationId ?? this.mutationId();
    const now = new Date().toISOString();
    const list: ShoppingList = {
      id,
      supermarket: this.shoppingSupermarketFor(payload.supermarket_id),
      shopping_date: payload.shopping_date,
      reflect_expense: payload.reflect_expense,
      budget_account: this.budgetAccountFor(payload.budget_account_id),
      status: 'open',
      total_amount: null,
      ticket_url: null,
      closed_at: null,
      items: [],
      created_by: this.auth.user(),
      checked_count: 0,
      item_count: 0,
      pending_close: false,
      created_at: now,
      updated_at: now,
      _offline: true,
    };
    const lists = this.getCachedShoppingLists() ?? [];
    this.cacheShoppingLists([list, ...lists]);
    this.enqueue({
      id: key,
      kind: 'create-shopping-list',
      method: 'POST',
      url: '/api/shopping/lists/',
      body: { ...payload, client_mutation_id: key },
      createdAt: Date.now(),
      label: 'Crear lista de la compra',
      tempShoppingListId: id,
    });
    return list;
  }

  queueUpdateShoppingList(id: number, payload: ShoppingListPayload): void {
    this.enqueue({
      id: this.mutationId(),
      kind: 'update-shopping-list',
      method: 'PATCH',
      url: `/api/shopping/lists/${id}/`,
      body: payload,
      createdAt: Date.now(),
      label: 'Editar lista de la compra',
    });
    const lists = this.getCachedShoppingLists();
    if (!lists) return;
    this.cacheShoppingLists(
      lists.map((list) =>
        list.id === id
          ? {
              ...list,
              supermarket: this.shoppingSupermarketFor(payload.supermarket_id),
              shopping_date: payload.shopping_date,
              reflect_expense: payload.reflect_expense,
              budget_account: this.budgetAccountFor(payload.budget_account_id),
              updated_at: new Date().toISOString(),
            }
          : list,
      ),
    );
  }

  queueDeleteShoppingList(id: number): void {
    this.enqueue({
      id: this.mutationId(),
      kind: 'delete-shopping-list',
      method: 'DELETE',
      url: `/api/shopping/lists/${id}/`,
      createdAt: Date.now(),
      label: 'Eliminar lista de la compra',
    });
    this.removeCachedShoppingList(id);
  }

  queueCreateShoppingItem(
    payload: ShoppingItemPayload,
    clientMutationId?: string,
  ): ShoppingItem {
    const id = this.nextTempId();
    const key = clientMutationId ?? this.mutationId();
    const now = new Date().toISOString();
    const item: ShoppingItem = {
      id,
      shopping_list_id: payload.shopping_list_id,
      text: payload.text,
      checked: false,
      checked_by: null,
      checked_at: null,
      position: payload.position ?? 0,
      created_at: now,
      updated_at: now,
    };
    this.upsertShoppingItem(item);
    this.enqueue({
      id: key,
      kind: 'create-shopping-item',
      method: 'POST',
      url: '/api/shopping/items/',
      body: { ...payload, client_mutation_id: key },
      createdAt: Date.now(),
      label: `Añadir «${payload.text}»`,
      tempShoppingItemId: id,
    });
    return item;
  }

  queueUpdateShoppingItem(
    id: number,
    payload: { text?: string; checked?: boolean; position?: number },
  ): ShoppingItem {
    const existing = this.findCachedShoppingItem(id);
    if (!existing) {
      throw new Error('Producto no encontrado en la caché.');
    }
    const now = new Date().toISOString();
    const checked = payload.checked ?? existing.checked;
    const item: ShoppingItem = {
      ...existing,
      text: payload.text ?? existing.text,
      checked,
      checked_by: checked ? (existing.checked_by ?? this.auth.user()) : null,
      checked_at: checked ? (existing.checked_at ?? now) : null,
      position: payload.position ?? existing.position,
      updated_at: now,
    };
    this.upsertShoppingItem(item);
    this.enqueue({
      id: this.mutationId(),
      kind: 'update-shopping-item',
      method: 'PATCH',
      url: `/api/shopping/items/${id}/`,
      body: payload,
      createdAt: Date.now(),
      label: 'Editar producto',
    });
    return item;
  }

  queueDeleteShoppingItem(id: number): void {
    this.enqueue({
      id: this.mutationId(),
      kind: 'delete-shopping-item',
      method: 'DELETE',
      url: `/api/shopping/items/${id}/`,
      createdAt: Date.now(),
      label: 'Eliminar producto',
    });
    this.removeCachedShoppingItem(id);
  }

  queueCloseShoppingList(id: number, amount: string): ShoppingList {
    const list = this.getCachedShoppingLists()?.find((item) => item.id === id);
    if (!list) throw new Error('Lista no encontrada en la caché.');
    const now = new Date().toISOString();
    const closed = this.recalcShoppingList({
      ...list,
      status: 'closed',
      total_amount: amount,
      closed_at: now,
      updated_at: now,
    });
    this.upsertCachedShoppingList(closed);
    this.enqueue({
      id: this.mutationId(),
      kind: 'close-shopping-list',
      method: 'POST',
      url: `/api/shopping/lists/${id}/close/`,
      body: { total_amount: amount },
      createdAt: Date.now(),
      label: 'Cerrar compra',
    });
    return closed;
  }

  queueUpdateShoppingPurchase(
    id: number,
    amount: string,
    reflectExpense?: boolean,
    budgetAccountId?: number | null,
  ): ShoppingList {
    const list = this.getCachedShoppingLists()?.find((item) => item.id === id);
    if (!list) throw new Error('Compra no encontrada en la caché.');
    const updated = {
      ...list,
      total_amount: amount,
      reflect_expense: reflectExpense ?? list.reflect_expense,
      budget_account:
        budgetAccountId === undefined
          ? list.budget_account
          : this.budgetAccountFor(budgetAccountId),
      updated_at: new Date().toISOString(),
    };
    this.upsertCachedShoppingList(updated);
    this.enqueue({
      id: this.mutationId(),
      kind: 'update-shopping-purchase',
      method: 'PATCH',
      url: `/api/shopping/lists/${id}/purchase/`,
      body: {
        total_amount: amount,
        ...(reflectExpense === undefined
          ? {}
          : { reflect_expense: reflectExpense }),
        ...(budgetAccountId === undefined
          ? {}
          : { budget_account_id: budgetAccountId ?? 0 }),
      },
      createdAt: Date.now(),
      label: 'Editar compra',
    });
    return updated;
  }

  async flush(): Promise<void> {
    if (!this._online() || this._syncing() || this._pending().length === 0) return;
    if (!this.auth.user()) return;
    this._syncing.set(true);
    let synced = 0;
    const errors: string[] = [];
    for (const snapshot of [...this._pending()]) {
      // La cola puede haberse reescrito al mapear IDs temporales.
      const mutation = this._pending().find((item) => item.id === snapshot.id);
      if (!mutation) continue;
      try {
        const response = await firstValueFrom(
          this.http.request(mutation.method, mutation.url, {
            body: mutation.body,
          }),
        );
        this.applyBudgetMapping(mutation, response);
        this.applyShoppingMapping(mutation, response);
        this.removeMutation(mutation.id);
        synced += 1;
      } catch (error) {
        if (
          isOfflineError(error) ||
          (error instanceof HttpErrorResponse &&
            (error.status === 401 || error.status >= 500))
        ) {
          if (
            isOfflineError(error) ||
            (error instanceof HttpErrorResponse && error.status >= 500)
          ) {
            this._online.set(false);
          }
          break;
        }
        if (
          error instanceof HttpErrorResponse &&
          error.status === 404 &&
          mutation.kind.startsWith('delete-')
        ) {
          this.removeMutation(mutation.id);
          synced += 1;
          continue;
        }
        this.removeMutation(mutation.id);
        errors.push(apiErrorMessage(error, `No se pudo sincronizar: ${mutation.label}`));
      }
    }
    this._syncing.set(false);
    if (synced > 0) {
      this.refresh.bump();
      this.toast.show(
        synced === 1 ? 'Cambio sincronizado' : `${synced} cambios sincronizados`,
        'success',
      );
    }
    if (errors.length > 0) this.toast.show(errors[0], 'error');
  }

  // ── Overlays offline ────────────────────────────────────────
  applyOccurrenceOverlays(
    occurrences: Occurrence[],
    query: OccurrenceQuery,
  ): Occurrence[] {
    let list = occurrences.map((occurrence) => ({ ...occurrence }));
    for (const mutation of this._pending()) {
      if (mutation.kind === 'delete-event') {
        list = list.filter((occurrence) => occurrence.event_id !== this.eventIdFromUrl(mutation));
      } else if (mutation.kind === 'update-event') {
        const eventId = this.eventIdFromUrl(mutation);
        list = list.map((occurrence) =>
          occurrence.event_id === eventId
            ? this.mergeOccurrence(occurrence, mutation.body as Partial<EventPayload>)
            : occurrence,
        );
      } else if (mutation.kind === 'complete' || mutation.kind === 'uncomplete') {
        const occurrenceId = this.occurrenceIdFromUrl(mutation);
        list = list.map((occurrence) =>
          occurrence.id === occurrenceId
            ? this.applyCompletion(
                occurrence,
                Boolean((mutation.body as { completed?: boolean })?.completed),
              )
            : occurrence,
        );
      } else if (mutation.kind === 'snooze') {
        const occurrenceId = this.occurrenceIdFromUrl(mutation);
        list = list.map((occurrence) =>
          occurrence.id === occurrenceId
            ? this.applySnooze(occurrence, mutation.body as { minutes?: number; until?: string })
            : occurrence,
        );
      }
    }

    for (const mutation of this._pending()) {
      if (mutation.kind !== 'create-event' || !mutation.tempEventId) continue;
      const event = this.buildSyntheticEvent(
        mutation.body as EventPayload,
        mutation.tempEventId,
      );
      const occurrence = this.buildSyntheticOccurrence(
        event,
        mutation.tempOccurrenceId ?? mutation.tempEventId - 1,
      );
      if (this.matchesQuery(occurrence, query)) list.push(occurrence);
    }

    return list.sort(
      (a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime(),
    );
  }

  applyOneOccurrence(occurrence: Occurrence): Occurrence {
    let result = { ...occurrence };
    for (const mutation of this._pending()) {
      if (
        mutation.kind === 'delete-event' &&
        result.event_id === this.eventIdFromUrl(mutation)
      ) {
        return result;
      }
      if (
        mutation.kind === 'update-event' &&
        result.event_id === this.eventIdFromUrl(mutation)
      ) {
        result = this.mergeOccurrence(result, mutation.body as Partial<EventPayload>);
      }
      if (
        (mutation.kind === 'complete' || mutation.kind === 'uncomplete') &&
        result.id === this.occurrenceIdFromUrl(mutation)
      ) {
        result = this.applyCompletion(
          result,
          Boolean((mutation.body as { completed?: boolean })?.completed),
        );
      }
      if (mutation.kind === 'snooze' && result.id === this.occurrenceIdFromUrl(mutation)) {
        result = this.applySnooze(
          result,
          mutation.body as { minutes?: number; until?: string },
        );
      }
    }
    return result;
  }

  applyEvent(event: EventSeries): EventSeries {
    let result = { ...event };
    for (const mutation of this._pending()) {
      if (mutation.kind === 'delete-event' && result.id === this.eventIdFromUrl(mutation)) {
        return result;
      }
      if (mutation.kind === 'update-event' && result.id === this.eventIdFromUrl(mutation)) {
        result = this.mergeEvent(result, mutation.body as Partial<EventPayload>);
      }
    }
    return result;
  }

  isEventDeleted(id: number): boolean {
    return this._pending().some(
      (mutation) =>
        mutation.kind === 'delete-event' && this.eventIdFromUrl(mutation) === id,
    );
  }

  getQueuedCreateEvent(id: number): EventSeries | null {
    const mutation = this._pending().find(
      (item) => item.kind === 'create-event' && item.tempEventId === id,
    );
    if (!mutation?.tempEventId) return null;
    return this.buildSyntheticEvent(mutation.body as EventPayload, mutation.tempEventId);
  }

  getQueuedCreateOccurrence(eventId: number): Occurrence | null {
    const event = this.getQueuedCreateEvent(eventId);
    if (!event) return null;
    const mutation = this._pending().find(
      (item) => item.kind === 'create-event' && item.tempEventId === eventId,
    );
    return this.buildSyntheticOccurrence(
      event,
      mutation?.tempOccurrenceId ?? eventId - 1,
    );
  }

  buildSyntheticEvent(payload: EventPayload, tempEventId: number): EventSeries {
    const couple = this.getCachedCouple();
    const me = this.auth.user();
    const members = couple?.members ?? (me ? [me] : []);
    const participants = members.filter((member) =>
      payload.participant_ids.includes(member.id),
    );
    if (participants.length === 0 && me) participants.push(me);
    const now = new Date().toISOString();
    return {
      id: tempEventId,
      couple_id: couple?.id ?? 0,
      title: payload.title,
      description: payload.description ?? '',
      type: payload.type,
      type_label: typeLabel(payload.type),
      location: payload.location ?? '',
      starts_at: payload.starts_at,
      ends_at: payload.ends_at ?? null,
      all_day: payload.all_day ?? false,
      timezone: payload.timezone ?? 'Europe/Madrid',
      recurrence: payload.recurrence,
      recurrence_label: recurrenceDescription(
        payload.recurrence,
        payload.recurrence_interval ?? 1,
        payload.recurrence_weekdays ?? [],
        payload.recurrence_end_date ?? null,
      ),
      recurrence_interval: payload.recurrence_interval ?? 1,
      recurrence_weekdays: payload.recurrence_weekdays ?? [],
      recurrence_end_date: payload.recurrence_end_date ?? null,
      participants,
      reminders: (payload.reminders ?? []).map((reminder, index) => ({
        ...reminder,
        id: tempEventId - 10 - index,
      })),
      created_by: me,
      is_recurring: payload.recurrence !== 'none',
      is_shared: participants.length > 1,
      is_active: true,
      created_at: now,
      updated_at: now,
      _offline: true,
    };
  }

  buildSyntheticOccurrence(event: EventSeries, tempOccurrenceId: number): Occurrence {
    const now = new Date().toISOString();
    const states: ParticipantState[] = event.participants.map((user, index) => ({
      id: tempOccurrenceId - 1 - index,
      user,
      status: 'pending',
      effective_status: 'pending',
      completed_at: null,
      snoozed_until: null,
    }));
    return {
      id: tempOccurrenceId,
      event_id: event.id,
      title: event.title,
      description: event.description,
      type: event.type,
      type_label: event.type_label,
      location: event.location,
      starts_at: event.starts_at,
      ends_at: event.ends_at,
      all_day: event.all_day,
      recurrence: event.recurrence,
      recurrence_label: event.recurrence_label,
      is_recurring: event.is_recurring,
      is_shared: event.is_shared,
      participant_states: states,
      global_status: 'pending',
      my_status: 'pending',
      my_completed_at: null,
      my_snoozed_until: null,
      can_complete: false,
      event_updated_at: now,
      reminders: event.reminders,
      is_cancelled: false,
      _offline: true,
    };
  }

  // ── Internos ────────────────────────────────────────────────
  private shoppingSupermarketFor(id: number): Supermarket {
    const supermarkets = this.getCachedShoppingSupermarkets() ?? [];
    return (
      supermarkets.find((supermarket) => supermarket.id === id) ?? {
        id,
        name: 'Supermercado',
        color: '#8E8E93',
      }
    );
  }

  private budgetAccountFor(
    id: number | null,
  ): { id: number; name: string; color: string } | null {
    if (id === null || id === undefined) return null;
    const account = (this.getCachedBudgetAccounts() ?? []).find(
      (item) => item.id === id,
    );
    return account
      ? { id: account.id, name: account.name, color: account.color }
      : { id, name: 'Cuenta', color: '#0A84FF' };
  }

  private recalcShoppingList(list: ShoppingList): ShoppingList {
    const items = list.items ?? [];
    const checked = items.filter((item) => item.checked).length;
    return {
      ...list,
      item_count: items.length,
      checked_count: checked,
      pending_close:
        list.status === 'open' &&
        items.length > 0 &&
        checked === items.length,
    };
  }

  private findCachedShoppingItem(id: number): ShoppingItem | null {
    for (const list of this.getCachedShoppingLists() ?? []) {
      const found = list.items.find((item) => item.id === id);
      if (found) return found;
    }
    return null;
  }

  private budgetTagFor(id: number): BudgetTag {
    const tags = this.getCachedBudgetTags() ?? [];
    return (
      tags.find((tag) => tag.id === id) ?? {
        id,
        name: 'Etiqueta',
        color: '#8E8E93',
      }
    );
  }

  private sortBudgetTransactions(
    transactions: BudgetTransaction[],
  ): BudgetTransaction[] {
    return [...transactions].sort(
      (a, b) =>
        b.occurred_on.localeCompare(a.occurred_on) ||
        b.created_at.localeCompare(a.created_at),
    );
  }

  private findCachedBudgetTransaction(id: number): BudgetTransaction | null {
    if (typeof localStorage === 'undefined') return null;
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (!key?.startsWith(BUDGET_TRANSACTIONS_PREFIX)) continue;
      const list = this.readCache<BudgetTransaction[]>(key);
      if (!Array.isArray(list)) continue;
      const found = list.find((transaction) => transaction.id === id);
      if (found) return found;
    }
    return null;
  }

  private recalculateBudgetAccount(accountId: number): void {
    const accounts = this.getCachedBudgetAccounts();
    if (!accounts) return;
    const transactions = this.getCachedBudgetTransactions(accountId) ?? [];
    const income = transactions
      .filter((transaction) => transaction.kind === 'income')
      .reduce((total, transaction) => total + Number(transaction.amount), 0);
    const expense = transactions
      .filter((transaction) => transaction.kind === 'expense')
      .reduce((total, transaction) => total + Number(transaction.amount), 0);
    this.cacheBudgetAccounts(
      accounts.map((account) =>
        account.id === accountId
          ? {
              ...account,
              income_total: income.toFixed(2),
              expense_total: expense.toFixed(2),
              balance: (income - expense).toFixed(2),
              transaction_count: transactions.length,
            }
          : account,
      ),
    );
  }

  private applyBudgetMapping(mutation: PendingMutation, response: unknown): void {
    const created = response as { id?: number } | null;
    const realId = created?.id;
    if (!realId) return;
    if (mutation.kind === 'create-budget-account' && mutation.tempAccountId) {
      this.remapBudgetId('account', mutation.tempAccountId, realId);
    } else if (mutation.kind === 'create-budget-tag' && mutation.tempTagId) {
      this.remapBudgetId('tag', mutation.tempTagId, realId);
    } else if (
      mutation.kind === 'create-budget-transaction' &&
      mutation.tempTransactionId
    ) {
      this.remapBudgetId('transaction', mutation.tempTransactionId, realId);
    }
  }

  private applyShoppingMapping(
    mutation: PendingMutation,
    response: unknown,
  ): void {
    const created = response as { id?: number } | null;
    const realId = created?.id;
    if (!realId) return;
    if (
      mutation.kind === 'create-supermarket' &&
      mutation.tempSupermarketId
    ) {
      this.remapShoppingId('supermarket', mutation.tempSupermarketId, realId);
    } else if (
      mutation.kind === 'create-shopping-list' &&
      mutation.tempShoppingListId
    ) {
      this.remapShoppingId('list', mutation.tempShoppingListId, realId);
    } else if (
      mutation.kind === 'create-shopping-item' &&
      mutation.tempShoppingItemId
    ) {
      this.remapShoppingId('item', mutation.tempShoppingItemId, realId);
    }
  }

  private remapShoppingId(
    kind: 'supermarket' | 'list' | 'item',
    tempId: number,
    realId: number,
  ): void {
    const resource =
      kind === 'supermarket' ? 'supermarkets' : kind === 'list' ? 'lists' : 'items';
    const rewriteBody = (body: unknown): unknown => {
      if (!body || typeof body !== 'object') return body;
      const copy = { ...(body as Record<string, unknown>) };
      let changed = false;
      if (kind === 'supermarket' && copy['supermarket_id'] === tempId) {
        copy['supermarket_id'] = realId;
        changed = true;
      }
      if (kind === 'list' && copy['shopping_list_id'] === tempId) {
        copy['shopping_list_id'] = realId;
        changed = true;
      }
      return changed ? copy : body;
    };
    this._pending.update((pending) =>
      pending.map((mutation) => ({
        ...mutation,
        url: mutation.url.replace(
          `/${resource}/${tempId}/`,
          `/${resource}/${realId}/`,
        ),
        body: rewriteBody(mutation.body),
      })),
    );
    this.writeQueue();
  }

  private remapBudgetId(
    kind: 'account' | 'tag' | 'transaction',
    tempId: number,
    realId: number,
  ): void {
    const rewriteBody = (body: unknown): unknown => {
      if (!body || typeof body !== 'object') return body;
      const copy = { ...(body as Record<string, unknown>) };
      let changed = false;
      if (kind === 'account' && copy['account_id'] === tempId) {
        copy['account_id'] = realId;
        changed = true;
      }
      if (kind === 'account' && copy['budget_account_id'] === tempId) {
        copy['budget_account_id'] = realId;
        changed = true;
      }
      if (kind === 'tag' && copy['tag_id'] === tempId) {
        copy['tag_id'] = realId;
        changed = true;
      }
      return changed ? copy : body;
    };

    this._pending.update((pending) =>
      pending.map((mutation) => ({
        ...mutation,
        url: mutation.url.replace(
          `/${kind === 'account' ? 'accounts' : kind === 'tag' ? 'tags' : 'transactions'}/${tempId}/`,
          `/${kind === 'account' ? 'accounts' : kind === 'tag' ? 'tags' : 'transactions'}/${realId}/`,
        ),
        body: rewriteBody(mutation.body),
      })),
    );
    this.writeQueue();
  }

  private enqueue(mutation: PendingMutation): void {
    this._pending.update((pending) => [...pending, mutation]);
    this.writeQueue();
    if (this._online()) {
      if (this.flushTimer) clearTimeout(this.flushTimer);
      this.flushTimer = setTimeout(() => void this.flush(), 5_000);
    }
  }

  private removeMutation(id: string): void {
    this._pending.update((pending) => pending.filter((mutation) => mutation.id !== id));
    this.writeQueue();
  }

  private readQueue(): PendingMutation[] {
    if (typeof localStorage === 'undefined') return [];
    try {
      const raw = localStorage.getItem(QUEUE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as PendingMutation[]) : [];
    } catch {
      return [];
    }
  }

  private writeQueue(): void {
    try {
      localStorage.setItem(QUEUE_KEY, JSON.stringify(this._pending()));
    } catch {
      // Sin espacio: la cola sigue en memoria.
    }
  }

  private mutationId(): string {
    if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
      return crypto.randomUUID();
    }
    return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  private nextTempId(): number {
    this.tempCounter += 1;
    return -(Date.now() * 1000 + this.tempCounter);
  }

  private eventIdFromUrl(mutation: PendingMutation): number {
    const match = mutation.url.match(/\/events\/(-?\d+)\//);
    return match ? Number(match[1]) : Number.NaN;
  }

  private occurrenceIdFromUrl(mutation: PendingMutation): number {
    const match = mutation.url.match(/\/occurrences\/(-?\d+)\//);
    return match ? Number(match[1]) : Number.NaN;
  }

  private mergeEvent(event: EventSeries, payload: Partial<EventPayload>): EventSeries {
    const couple = this.getCachedCouple();
    const participants = payload.participant_ids
      ? (couple?.members ?? []).filter((member) =>
          payload.participant_ids!.includes(member.id),
        )
      : event.participants;
    return {
      ...event,
      title: payload.title ?? event.title,
      description: payload.description ?? event.description,
      type: payload.type ?? event.type,
      type_label: typeLabel(payload.type ?? event.type),
      location: payload.location ?? event.location,
      starts_at: payload.starts_at ?? event.starts_at,
      ends_at: payload.ends_at === undefined ? event.ends_at : payload.ends_at,
      all_day: payload.all_day ?? event.all_day,
      recurrence: payload.recurrence ?? event.recurrence,
      recurrence_interval: payload.recurrence_interval ?? event.recurrence_interval,
      recurrence_weekdays: payload.recurrence_weekdays ?? event.recurrence_weekdays,
      recurrence_end_date:
        payload.recurrence_end_date === undefined
          ? event.recurrence_end_date
          : payload.recurrence_end_date,
      participants,
      reminders: payload.reminders
        ? payload.reminders.map((reminder) => ({ ...reminder }))
        : event.reminders,
      is_recurring: (payload.recurrence ?? event.recurrence) !== 'none',
      is_shared: participants.length > 1,
      updated_at: new Date().toISOString(),
      _offline: true,
    };
  }

  private mergeOccurrence(
    occurrence: Occurrence,
    payload: Partial<EventPayload>,
  ): Occurrence {
    return {
      ...occurrence,
      title: payload.title ?? occurrence.title,
      description: payload.description ?? occurrence.description,
      type: payload.type ?? occurrence.type,
      type_label: typeLabel(payload.type ?? occurrence.type),
      location: payload.location ?? occurrence.location,
      starts_at: payload.starts_at ?? occurrence.starts_at,
      ends_at: payload.ends_at === undefined ? occurrence.ends_at : payload.ends_at,
      all_day: payload.all_day ?? occurrence.all_day,
      recurrence: payload.recurrence ?? occurrence.recurrence,
      is_recurring: (payload.recurrence ?? occurrence.recurrence) !== 'none',
      event_updated_at: new Date().toISOString(),
    };
  }

  private applyCompletion(occurrence: Occurrence, completed: boolean): Occurrence {
    const me = this.auth.user();
    if (!me) return occurrence;
    const states = occurrence.participant_states.map((state) =>
      state.user.id === me.id
        ? {
            ...state,
            status: completed ? ('completed' as const) : ('pending' as const),
            effective_status: completed ? ('completed' as const) : ('pending' as const),
            completed_at: completed ? new Date().toISOString() : null,
            snoozed_until: null,
          }
        : state,
    );
    return this.recomputeStatus(occurrence, states);
  }

  private applySnooze(
    occurrence: Occurrence,
    body: { minutes?: number; until?: string },
  ): Occurrence {
    const me = this.auth.user();
    if (!me) return occurrence;
    const until =
      body.until ??
      new Date(Date.now() + (body.minutes ?? 15) * 60_000).toISOString();
    const states = occurrence.participant_states.map((state) =>
      state.user.id === me.id
        ? {
            ...state,
            status: 'snoozed' as const,
            effective_status: 'snoozed' as const,
            completed_at: null,
            snoozed_until: until,
          }
        : state,
    );
    const next = this.recomputeStatus(occurrence, states);
    return {
      ...next,
      my_status: 'snoozed',
      my_snoozed_until: until,
      global_status:
        next.global_status === 'completed' ? 'completed' : 'in_progress',
    };
  }

  private recomputeStatus(
    occurrence: Occurrence,
    states: ParticipantState[],
  ): Occurrence {
    const me = this.auth.user();
    const myState = states.find((state) => state.user.id === me?.id);
    const completed = states.length > 0 && states.every(
      (state) => state.status === 'completed' || state.effective_status === 'completed',
    );
    const inProgress =
      !completed &&
      states.some(
        (state) =>
          state.status === 'completed' ||
          state.effective_status === 'completed' ||
          state.effective_status === 'snoozed',
      );
    return {
      ...occurrence,
      participant_states: states,
      global_status: completed ? 'completed' : inProgress ? 'in_progress' : 'pending',
      my_status: myState?.effective_status ?? occurrence.my_status,
      my_completed_at: myState?.completed_at ?? null,
      my_snoozed_until:
        myState?.effective_status === 'snoozed' ? myState.snoozed_until : null,
    };
  }

  private matchesQuery(occurrence: Occurrence, query: OccurrenceQuery): boolean {
    if (query.filter === 'snoozed' || query.filter === 'completed') return false;
    if (query.event && occurrence.event_id !== query.event) return false;
    if (query.type && occurrence.type !== query.type) return false;
    if (
      query.participant &&
      !occurrence.participant_states.some((state) => state.user.id === query.participant)
    ) {
      return false;
    }
    if (query.q) {
      const needle = query.q.toLowerCase();
      if (
        !occurrence.title.toLowerCase().includes(needle) &&
        !occurrence.description.toLowerCase().includes(needle)
      ) {
        return false;
      }
    }
    const start = new Date(occurrence.starts_at);
    const now = new Date();
    const from = query.from
      ? new Date(query.from)
      : query.filter === 'upcoming'
        ? now
        : addDays(now, -30);
    const to = query.to ? new Date(query.to) : addDays(now, 90);
    if (start < from || start > to) return false;
    if (query.filter === 'upcoming' && start < now) return false;
    return true;
  }

  private occurrenceKey(query: OccurrenceQuery): string {
    const entries = Object.entries(query)
      .filter(([, value]) => value !== undefined && value !== null && value !== '')
      .sort(([a], [b]) => a.localeCompare(b));
    return `${OCCURRENCE_PREFIX}${entries.map(([key, value]) => `${key}=${value}`).join('&')}`;
  }

  private readCache<T>(key: string): T | null {
    if (typeof localStorage === 'undefined') return null;
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      const entry = JSON.parse(raw) as CacheEntry<T>;
      return entry?.data ?? null;
    } catch {
      return null;
    }
  }

  private writeCache<T>(key: string, data: T): void {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(key, JSON.stringify({ at: Date.now(), data }));
    } catch {
      // Cuota llena: se conserva la copia en memoria de la sesión.
    }
  }

  private removeCache(key: string): void {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
  }

  private pruneOccurrenceCaches(): void {
    if (typeof localStorage === 'undefined') return;
    const entries: { key: string; at: number }[] = [];
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (!key?.startsWith(OCCURRENCE_PREFIX)) continue;
      try {
        const parsed = JSON.parse(localStorage.getItem(key) ?? '{}') as CacheEntry<unknown>;
        entries.push({ key, at: parsed.at ?? 0 });
      } catch {
        entries.push({ key, at: 0 });
      }
    }
    entries
      .sort((a, b) => a.at - b.at)
      .slice(0, Math.max(0, entries.length - MAX_OCCURRENCE_CACHES))
      .forEach((entry) => localStorage.removeItem(entry.key));
  }
}
