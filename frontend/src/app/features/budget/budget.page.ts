import { CommonModule } from '@angular/common';
import {
  Component,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';

import { apiErrorMessage } from '../../core/api.util';
import { BudgetService } from '../../core/budget.service';
import { ConfirmService } from '../../core/confirm.service';
import { I18nService } from '../../core/i18n.service';
import { toDateInput } from '../../core/date.util';
import {
  BudgetAccount,
  BudgetKind,
  BudgetTag,
  BudgetTransaction,
} from '../../core/models';
import { QuickAddService } from '../../core/quick-add.service';
import { RefreshService } from '../../core/refresh.service';
import { ToastService } from '../../core/toast.service';
import { AvatarComponent } from '../../shared/avatar.component';
import { EmptyStateComponent } from '../../shared/empty-state.component';
import { IconComponent } from '../../shared/icon.component';
import { TranslatePipe } from '../../shared/translate.pipe';

const COLORS = ['#FF9F0A', '#0A84FF', '#BF5AF2', '#30D158', '#FF375F', '#8E8E93'];

@Component({
  selector: 'app-budget-page',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    IconComponent,
    AvatarComponent,
    EmptyStateComponent,
    TranslatePipe,
  ],
  templateUrl: './budget.page.html',
  styleUrl: './budget.page.css',
})
export class BudgetPage implements OnInit {
  private budget = inject(BudgetService);
  private i18n = inject(I18nService);
  private refreshService = inject(RefreshService);
  private quickAdd = inject(QuickAddService);
  private confirm = inject(ConfirmService);
  private toast = inject(ToastService);
  private fb = inject(FormBuilder);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  readonly accounts = signal<BudgetAccount[]>([]);
  readonly selectedId = signal<number | null>(null);
  readonly transactions = signal<BudgetTransaction[]>([]);
  readonly tags = signal<BudgetTag[]>([]);
  readonly loading = signal(true);
  readonly transactionsLoading = signal(false);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly formError = signal('');
  readonly accountModal = signal<{ account: BudgetAccount | null } | null>(null);
  readonly transactionModal = signal<{
    transaction: BudgetTransaction | null;
  } | null>(null);
  readonly tagsOpen = signal(false);
  readonly editingTag = signal<BudgetTag | null>(null);

  readonly colors = COLORS;
  readonly today = toDateInput(new Date());
  readonly activeAccount = computed(
    () => this.accounts().find((account) => account.id === this.selectedId()) ?? null,
  );
  readonly totalBalance = computed(() =>
    this.accounts().reduce((total, account) => total + Number(account.balance), 0),
  );

  readonly accountForm = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(60)]],
    color: [COLORS[0]],
  });

  readonly transactionForm = this.fb.nonNullable.group({
    kind: ['expense' as BudgetKind, [Validators.required]],
    amount: ['', [Validators.required]],
    tag_id: [0, [Validators.required, Validators.min(1)]],
    occurred_on: [this.today, [Validators.required]],
    description: [''],
  });

  readonly tagForm = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(40)]],
    color: [COLORS[1]],
  });

  private started = false;
  private longPressTimer: ReturnType<typeof setTimeout> | null = null;
  private longPressStart = { x: 0, y: 0 };
  private longPressFired = false;
  private swipeStartX: number | null = null;
  private swipeStartY = 0;

  constructor() {
    effect(() => {
      this.refreshService.version();
      if (!this.started) return;
      untracked(() => void this.loadAll(true));
    });
    effect(() => {
      const request = this.quickAdd.budgetTransaction();
      if (!this.started || request === 0) return;
      untracked(() => {
        if (this.selectedId() === null) {
          this.openAccountModal(null);
        } else {
          void this.openTransactionModal(null);
        }
      });
    });
  }

  ngOnInit(): void {
    const requested = Number(this.route.snapshot.queryParamMap.get('account'));
    if (Number.isFinite(requested) && requested > 0) {
      this.selectedId.set(requested);
    }
    this.started = true;
    void this.loadAll(false).then(() => {
      if (this.route.snapshot.queryParamMap.get('tags') === '1') {
        this.tagsOpen.set(true);
      }
    });
  }

  async loadAll(silent = false): Promise<void> {
    if (!silent) this.loading.set(true);
    try {
      const [accounts, tags] = await Promise.all([
        this.budget.listAccounts(),
        this.budget.listTags(),
      ]);
      this.accounts.set(accounts);
      this.tags.set(tags);
      let id = this.selectedId();
      if (id === null || !accounts.some((account) => account.id === id)) {
        id = accounts[0]?.id ?? null;
      }
      this.selectedId.set(id);
      if (id !== null) {
        await this.loadTransactions(id, silent);
      } else {
        this.transactions.set([]);
      }
    } catch (error) {
      this.error.set(apiErrorMessage(error, 'No se pudieron cargar las cuentas.'));
    } finally {
      this.loading.set(false);
    }
  }

  async loadTransactions(accountId: number, silent = false): Promise<void> {
    if (!silent) this.transactionsLoading.set(true);
    try {
      this.transactions.set(await this.budget.listTransactions(accountId));
    } catch (error) {
      this.error.set(
        apiErrorMessage(error, 'No se pudieron cargar los movimientos.'),
      );
    } finally {
      this.transactionsLoading.set(false);
    }
  }

  selectAccount(account: BudgetAccount): void {
    if (this.longPressFired) {
      this.longPressFired = false;
      return;
    }
    this.selectedId.set(account.id);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { account: account.id },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
    void this.loadTransactions(account.id);
  }

  openAccountModal(account: BudgetAccount | null): void {
    this.formError.set('');
    this.accountForm.reset({
      name: account?.name ?? '',
      color: account?.color ?? COLORS[0],
    });
    this.accountModal.set({ account });
  }

  closeAccountModal(): void {
    this.accountModal.set(null);
    this.formError.set('');
  }

  pickAccountColor(color: string): void {
    this.accountForm.controls.color.setValue(color);
    this.accountForm.controls.color.markAsDirty();
  }

  async saveAccount(): Promise<void> {
    const modal = this.accountModal();
    if (!modal || this.accountForm.invalid || this.saving()) {
      this.accountForm.markAllAsTouched();
      return;
    }
    const value = this.accountForm.getRawValue();
    this.saving.set(true);
    this.formError.set('');
    try {
      const payload = { name: value.name.trim(), color: value.color };
      if (modal.account) {
        await this.budget.updateAccount(modal.account.id, payload);
      } else {
        const created = await this.budget.createAccount(payload);
        this.selectedId.set(created.id);
      }
      this.accountModal.set(null);
      await this.loadAll(true);
      this.toast.show(
        modal.account ? 'Cuenta actualizada' : 'Cuenta creada',
        'success',
      );
    } catch (error) {
      this.formError.set(apiErrorMessage(error, 'No se pudo guardar la cuenta.'));
    } finally {
      this.saving.set(false);
    }
  }

  async deleteAccount(account: BudgetAccount): Promise<void> {
    const confirmed = await this.confirm.ask({
      title: 'Eliminar cuenta',
      message: this.i18n.t('Se borrarán también todos los movimientos de «{name}».', {
        name: account.name,
      }),
      confirmLabel: 'Eliminar',
      danger: true,
    });
    if (!confirmed) return;
    try {
      await this.budget.deleteAccount(account.id);
      this.accountModal.set(null);
      if (this.selectedId() === account.id) this.selectedId.set(null);
      await this.loadAll(true);
      this.toast.show('Cuenta eliminada', 'success');
    } catch (error) {
      this.toast.show(apiErrorMessage(error), 'error');
    }
  }

  async openTransactionModal(
    transaction: BudgetTransaction | null,
  ): Promise<void> {
    this.formError.set('');
    if (this.tags().length === 0) {
      await this.loadTags();
    }
    if (this.tags().length === 0) {
      this.tagsOpen.set(true);
      this.toast.show('Crea primero una etiqueta', 'info');
      return;
    }
    const accountId = this.selectedId();
    if (accountId === null) return;
    this.transactionForm.reset({
      kind: transaction?.kind ?? 'expense',
      amount: transaction
        ? String(transaction.amount).replace('.', ',')
        : '',
      tag_id: transaction?.tag.id ?? this.tags()[0].id,
      occurred_on: transaction?.occurred_on ?? this.today,
      description: transaction?.description ?? '',
    });
    this.transactionModal.set({ transaction });
  }

  closeTransactionModal(): void {
    this.transactionModal.set(null);
    this.formError.set('');
  }

  selectTag(tagId: number): void {
    this.transactionForm.controls.tag_id.setValue(tagId);
    this.transactionForm.controls.tag_id.markAsDirty();
  }

  setKind(kind: BudgetKind): void {
    this.transactionForm.controls.kind.setValue(kind);
    this.transactionForm.controls.kind.markAsDirty();
  }

  async saveTransaction(): Promise<void> {
    const modal = this.transactionModal();
    const accountId = this.selectedId();
    if (!modal || accountId === null || this.saving()) return;
    if (this.transactionForm.invalid) {
      this.transactionForm.markAllAsTouched();
      return;
    }
    const value = this.transactionForm.getRawValue();
    const amount = this.normalizeAmount(value.amount);
    if (amount === null) {
      this.formError.set('Escribe una cantidad válida, por ejemplo 32,13.');
      return;
    }
    if (!value.tag_id) {
      this.formError.set('Elige una etiqueta.');
      return;
    }
    this.saving.set(true);
    this.formError.set('');
    try {
      const payload = {
        account_id: accountId,
        kind: value.kind,
        amount: amount.toFixed(2),
        tag_id: value.tag_id,
        occurred_on: value.occurred_on,
        description: value.description.trim(),
      };
      if (modal.transaction) {
        await this.budget.updateTransaction(modal.transaction.id, payload);
      } else {
        await this.budget.createTransaction(payload);
      }
      this.transactionModal.set(null);
      await this.loadAll(true);
      this.toast.show(
        modal.transaction ? 'Movimiento actualizado' : 'Movimiento añadido',
        'success',
      );
    } catch (error) {
      this.formError.set(
        apiErrorMessage(error, 'No se pudo guardar el movimiento.'),
      );
    } finally {
      this.saving.set(false);
    }
  }

  async deleteTransaction(transaction: BudgetTransaction): Promise<void> {
    const confirmed = await this.confirm.ask({
      title: 'Eliminar movimiento',
      message: this.i18n.t('¿Borrar este {kind} de {amount}?', {
        kind: this.i18n.t(transaction.kind === 'income' ? 'ingreso' : 'gasto'),
        amount: this.formatMoney(transaction.amount),
      }),
      confirmLabel: 'Eliminar',
      danger: true,
    });
    if (!confirmed) return;
    try {
      await this.budget.deleteTransaction(transaction.id);
      this.transactionModal.set(null);
      await this.loadAll(true);
      this.toast.show('Movimiento eliminado', 'success');
    } catch (error) {
      this.toast.show(apiErrorMessage(error), 'error');
    }
  }

  openTags(): void {
    this.editingTag.set(null);
    this.tagForm.reset({ name: '', color: COLORS[1] });
    this.tagsOpen.set(true);
  }

  closeTags(): void {
    this.tagsOpen.set(false);
    this.editingTag.set(null);
    this.formError.set('');
  }

  editTag(tag: BudgetTag): void {
    this.editingTag.set(tag);
    this.tagForm.reset({ name: tag.name, color: tag.color });
  }

  cancelTagEdit(): void {
    this.editingTag.set(null);
    this.tagForm.reset({ name: '', color: COLORS[1] });
  }

  pickTagColor(color: string): void {
    this.tagForm.controls.color.setValue(color);
    this.tagForm.controls.color.markAsDirty();
  }

  async saveTag(): Promise<void> {
    if (this.tagForm.invalid || this.saving()) {
      this.tagForm.markAllAsTouched();
      return;
    }
    const value = this.tagForm.getRawValue();
    this.saving.set(true);
    this.formError.set('');
    try {
      const payload = { name: value.name.trim(), color: value.color };
      const editing = this.editingTag();
      if (editing) {
        await this.budget.updateTag(editing.id, payload);
      } else {
        await this.budget.createTag(payload);
      }
      this.cancelTagEdit();
      await this.loadTags();
      this.toast.show(editing ? 'Etiqueta actualizada' : 'Etiqueta creada', 'success');
    } catch (error) {
      this.formError.set(apiErrorMessage(error, 'No se pudo guardar la etiqueta.'));
    } finally {
      this.saving.set(false);
    }
  }

  async deleteTag(tag: BudgetTag): Promise<void> {
    const confirmed = await this.confirm.ask({
      title: 'Eliminar etiqueta',
      message: this.i18n.t('¿Borrar la etiqueta «{name}»?', { name: tag.name }),
      confirmLabel: 'Eliminar',
      danger: true,
    });
    if (!confirmed) return;
    try {
      await this.budget.deleteTag(tag.id);
      if (this.editingTag()?.id === tag.id) this.cancelTagEdit();
      await this.loadTags();
      this.toast.show('Etiqueta eliminada', 'success');
    } catch (error) {
      this.toast.show(apiErrorMessage(error), 'error');
    }
  }

  private async loadTags(): Promise<void> {
    try {
      this.tags.set(await this.budget.listTags());
    } catch (error) {
      this.toast.show(apiErrorMessage(error), 'error');
    }
  }

  private normalizeAmount(raw: string): number | null {
    let value = raw.trim().replace('€', '').replace(/\s/g, '');
    if (!value) return null;
    if (value.includes(',') && value.includes('.')) {
      value = value.replace(/\./g, '').replace(',', '.');
    } else {
      value = value.replace(',', '.');
    }
    const amount = Number(value);
    if (!Number.isFinite(amount) || amount <= 0) return null;
    return Math.round(amount * 100) / 100;
  }

  formatMoney(value: string | number): string {
    const amount = typeof value === 'number' ? value : Number(value);
    return new Intl.NumberFormat(this.i18n.locale(), {
      style: 'currency',
      currency: 'EUR',
    }).format(Number.isFinite(amount) ? amount : 0);
  }

  formatSigned(transaction: BudgetTransaction): string {
    const sign = transaction.kind === 'income' ? '+' : '−';
    return `${sign}${this.formatMoney(transaction.amount)}`;
  }

  formatDate(value: string): string {
    return new Intl.DateTimeFormat(this.i18n.locale(), {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(`${value}T12:00:00`));
  }

  isNegative(value: string): boolean {
    return Number(value) < 0;
  }

  onAccountPointerDown(event: PointerEvent, account: BudgetAccount): void {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    this.longPressFired = false;
    this.beginLongPress(event, () => this.openAccountModal(account));
  }

  onAccountPointerUp(): void {
    this.clearLongPress();
  }

  onAccountContextMenu(event: MouseEvent, account: BudgetAccount): void {
    event.preventDefault();
    this.openAccountModal(account);
  }

  onTransactionPointerDown(
    event: PointerEvent,
    transaction: BudgetTransaction,
  ): void {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    this.longPressFired = false;
    this.swipeStartX = event.clientX;
    this.swipeStartY = event.clientY;
    this.beginLongPress(event, () => {
      this.longPressFired = true;
      void this.openTransactionModal(transaction);
    });
  }

  onTransactionPointerMove(event: PointerEvent): void {
    if (
      this.longPressTimer &&
      (Math.abs(event.clientX - this.longPressStart.x) > 12 ||
        Math.abs(event.clientY - this.longPressStart.y) > 12)
    ) {
      this.clearLongPress();
    }
  }

  onTransactionPointerUp(
    event: PointerEvent,
    transaction: BudgetTransaction,
  ): void {
    const startX = this.swipeStartX;
    this.swipeStartX = null;
    this.clearLongPress();
    if (startX === null || this.longPressFired) {
      this.longPressFired = false;
      return;
    }
    const dx = event.clientX - startX;
    const dy = Math.abs(event.clientY - this.swipeStartY);
    if (Math.abs(dx) > 80 && dy < 60) {
      void this.deleteTransaction(transaction);
    }
  }

  onTransactionContextMenu(
    event: MouseEvent,
    transaction: BudgetTransaction,
  ): void {
    event.preventDefault();
    void this.openTransactionModal(transaction);
  }

  private beginLongPress(event: PointerEvent, action: () => void): void {
    this.clearLongPress();
    this.longPressStart = { x: event.clientX, y: event.clientY };
    this.longPressTimer = setTimeout(() => {
      this.longPressTimer = null;
      action();
    }, 520);
  }

  private clearLongPress(): void {
    if (this.longPressTimer) {
      clearTimeout(this.longPressTimer);
      this.longPressTimer = null;
    }
  }
}
