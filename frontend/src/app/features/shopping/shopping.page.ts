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
  ShoppingItem,
  ShoppingList,
  ShoppingTemplate,
  Supermarket,
} from '../../core/models';
import { OfflineService } from '../../core/offline.service';
import { QuickAddService } from '../../core/quick-add.service';
import { RefreshService } from '../../core/refresh.service';
import { ShoppingService } from '../../core/shopping.service';
import { ToastService } from '../../core/toast.service';
import { EmptyStateComponent } from '../../shared/empty-state.component';
import { IconComponent } from '../../shared/icon.component';
import { TranslatePipe } from '../../shared/translate.pipe';

const COLORS = ['#FF9F0A', '#0A84FF', '#BF5AF2', '#30D158', '#FF375F', '#8E8E93', '#64D2FF'];

@Component({
  selector: 'app-shopping-page',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    IconComponent,
    EmptyStateComponent,
    TranslatePipe,
  ],
  templateUrl: './shopping.page.html',
  styleUrl: './shopping.page.css',
})
export class ShoppingPage implements OnInit {
  private shopping = inject(ShoppingService);
  private i18n = inject(I18nService);
  private budget = inject(BudgetService);
  private refreshService = inject(RefreshService);
  private quickAdd = inject(QuickAddService);
  private confirm = inject(ConfirmService);
  private toast = inject(ToastService);
  private fb = inject(FormBuilder);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  readonly offline = inject(OfflineService);

  readonly lists = signal<ShoppingList[]>([]);
  readonly supermarkets = signal<Supermarket[]>([]);
  readonly templates = signal<ShoppingTemplate[]>([]);
  readonly accounts = signal<BudgetAccount[]>([]);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly formError = signal('');
  readonly selectedId = signal<number | null>(null);
  readonly listModal = signal<{ list: ShoppingList | null } | null>(null);
  readonly supermarketModal = signal(false);
  readonly editingSupermarket = signal<Supermarket | null>(null);
  readonly templateModal = signal(false);
  readonly editingTemplate = signal<ShoppingTemplate | null>(null);
  readonly closeModal = signal<ShoppingList | null>(null);
  readonly purchaseDetail = signal<ShoppingList | null>(null);
  readonly purchaseEdit = signal<ShoppingList | null>(null);
  readonly newItemText = signal('');
  readonly modalItemText = signal('');
  readonly ticketFile = signal<File | null>(null);
  readonly closeFile = signal<File | null>(null);
  readonly removeTicket = signal(false);
  readonly colors = COLORS;
  readonly today = toDateInput(new Date());

  readonly openLists = computed(() =>
    this.lists()
      .filter((list) => list.status === 'open')
      .sort((a, b) => b.shopping_date.localeCompare(a.shopping_date)),
  );
  readonly purchases = computed(() =>
    this.lists()
      .filter((list) => list.status === 'closed')
      .sort((a, b) =>
        (b.closed_at ?? b.updated_at).localeCompare(a.closed_at ?? a.updated_at),
      ),
  );
  readonly activeList = computed(
    () => this.lists().find((list) => list.id === this.selectedId()) ?? null,
  );
  readonly editingList = computed(() => {
    const modal = this.listModal();
    if (!modal?.list) return null;
    return (
      this.lists().find((list) => list.id === modal.list!.id) ?? modal.list
    );
  });
  readonly editingPurchase = computed(() => {
    const purchase = this.purchaseEdit();
    if (!purchase) return null;
    return this.lists().find((list) => list.id === purchase.id) ?? purchase;
  });
  readonly totalOpen = computed(() => this.openLists().length);

  readonly listForm = this.fb.nonNullable.group({
    supermarket_id: [0, [Validators.required, Validators.min(1)]],
    shopping_date: [this.today, [Validators.required]],
    reflect_expense: [false],
    budget_account_id: [0],
    template_id: [0],
  });

  readonly templateForm = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(80)]],
    products: [''],
  });

  readonly supermarketForm = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(60)]],
    color: [COLORS[0]],
  });

  readonly closeForm = this.fb.nonNullable.group({
    amount: ['', [Validators.required]],
  });

  readonly purchaseForm = this.fb.nonNullable.group({
    amount: ['', [Validators.required]],
    reflect_expense: [false],
    budget_account_id: [0],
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
      const request = this.quickAdd.shoppingList();
      if (!this.started || request === 0) return;
      untracked(() => {
        this.selectedId.set(null);
        this.openListModal(null);
      });
    });
  }

  ngOnInit(): void {
    const requested = Number(this.route.snapshot.queryParamMap.get('list'));
    if (Number.isFinite(requested) && requested > 0) {
      this.selectedId.set(requested);
    }
    this.started = true;
    void this.loadAll(false);
  }

  async loadAll(silent = false): Promise<void> {
    if (!silent) this.loading.set(true);
    this.error.set('');
    try {
      const [supermarkets, templates, lists, accounts] = await Promise.all([
        this.shopping.listSupermarkets(),
        this.shopping.listTemplates(),
        this.shopping.listLists(),
        this.budget.listAccounts(),
      ]);
      this.supermarkets.set(supermarkets);
      this.templates.set(templates);
      this.lists.set(lists);
      this.accounts.set(accounts);
      if (
        this.selectedId() !== null &&
        !lists.some((list) => list.id === this.selectedId())
      ) {
        this.selectedId.set(null);
      }
    } catch (error) {
      this.error.set(apiErrorMessage(error, 'No se pudo cargar la compra.'));
    } finally {
      this.loading.set(false);
    }
  }

  openList(list: ShoppingList): void {
    if (this.longPressFired) {
      this.longPressFired = false;
      return;
    }
    this.selectedId.set(list.id);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { list: list.id },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  backToLists(): void {
    this.selectedId.set(null);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { list: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  openListModal(list: ShoppingList | null): void {
    this.formError.set('');
    const supermarketId =
      list?.supermarket.id ?? this.supermarkets()[0]?.id ?? 0;
    this.listForm.reset({
      supermarket_id: supermarketId,
      shopping_date: list?.shopping_date ?? this.today,
      reflect_expense: list?.reflect_expense ?? false,
      budget_account_id: list?.budget_account?.id ?? 0,
      template_id: 0,
    });
    this.modalItemText.set('');
    this.listModal.set({ list });
  }

  closeListModal(): void {
    this.listModal.set(null);
    this.formError.set('');
  }

  async saveList(): Promise<void> {
    const modal = this.listModal();
    if (!modal || this.listForm.invalid || this.saving()) {
      this.listForm.markAllAsTouched();
      return;
    }
    const value = this.listForm.getRawValue();
    const templateId = value.template_id || null;
    const payload = {
      supermarket_id: value.supermarket_id,
      shopping_date: value.shopping_date,
      reflect_expense: value.reflect_expense,
      budget_account_id: value.budget_account_id || null,
      template_id: modal.list ? null : templateId,
    };
    this.saving.set(true);
    this.formError.set('');
    try {
      let list: ShoppingList;
      if (modal.list) {
        list = await this.shopping.updateList(modal.list.id, payload);
      } else {
        list = await this.shopping.createList({
          ...payload,
          template_id: this.offline.online() ? templateId : null,
        });
        if (!this.offline.online() && templateId) {
          const template = this.templates().find((item) => item.id === templateId);
          for (const [index, item] of (template?.items ?? []).entries()) {
            await this.shopping.createItem({
              shopping_list_id: list.id,
              text: item.text,
              position: item.position ?? index,
            });
          }
        }
        this.selectedId.set(list.id);
      }
      this.replaceList(list);
      this.listModal.set(null);
      await this.loadAll(true);
      this.toast.show(modal.list ? 'Lista actualizada' : 'Lista creada', 'success');
    } catch (error) {
      this.formError.set(apiErrorMessage(error, 'No se pudo guardar la lista.'));
    } finally {
      this.saving.set(false);
    }
  }

  async deleteList(list: ShoppingList): Promise<void> {
    const confirmed = await this.confirm.ask({
      title: list.status === 'closed' ? 'Eliminar compra' : 'Eliminar lista',
      message:
        list.status === 'closed'
          ? 'Se borrará la compra y el gasto asociado en la cuenta de gastos.'
          : 'Se borrará la lista y todos sus productos.',
      confirmLabel: 'Eliminar',
      danger: true,
    });
    if (!confirmed) return;
    try {
      await this.shopping.deleteList(list.id);
      if (this.selectedId() === list.id) this.selectedId.set(null);
      this.listModal.set(null);
      this.purchaseEdit.set(null);
      this.purchaseDetail.set(null);
      await this.loadAll(true);
      this.toast.show('Eliminado', 'success');
    } catch (error) {
      this.toast.show(apiErrorMessage(error), 'error');
    }
  }

  openSupermarkets(): void {
    this.editingSupermarket.set(null);
    this.supermarketForm.reset({ name: '', color: COLORS[0] });
    this.supermarketModal.set(true);
  }

  closeSupermarkets(): void {
    this.supermarketModal.set(false);
    this.editingSupermarket.set(null);
    this.formError.set('');
  }

  editSupermarket(supermarket: Supermarket): void {
    this.editingSupermarket.set(supermarket);
    this.supermarketForm.reset({
      name: supermarket.name,
      color: supermarket.color,
    });
  }

  cancelSupermarketEdit(): void {
    this.editingSupermarket.set(null);
    this.supermarketForm.reset({ name: '', color: COLORS[0] });
  }

  pickSupermarketColor(color: string): void {
    this.supermarketForm.controls.color.setValue(color);
    this.supermarketForm.controls.color.markAsDirty();
  }

  async saveSupermarket(): Promise<void> {
    if (this.supermarketForm.invalid || this.saving()) {
      this.supermarketForm.markAllAsTouched();
      return;
    }
    const value = this.supermarketForm.getRawValue();
    this.saving.set(true);
    this.formError.set('');
    try {
      const editing = this.editingSupermarket();
      const payload = { name: value.name.trim(), color: value.color };
      if (editing) {
        await this.shopping.updateSupermarket(editing.id, payload);
      } else {
        await this.shopping.createSupermarket(payload);
      }
      this.cancelSupermarketEdit();
      await this.loadAll(true);
      this.toast.show(editing ? 'Supermercado actualizado' : 'Supermercado creado', 'success');
    } catch (error) {
      this.formError.set(apiErrorMessage(error, 'No se pudo guardar.'));
    } finally {
      this.saving.set(false);
    }
  }

  async deleteSupermarket(supermarket: Supermarket): Promise<void> {
    const confirmed = await this.confirm.ask({
      title: 'Eliminar supermercado',
      message: this.i18n.t('¿Borrar «{name}»? No se puede borrar si tiene listas.', {
        name: supermarket.name,
      }),
      confirmLabel: 'Eliminar',
      danger: true,
    });
    if (!confirmed) return;
    try {
      await this.shopping.deleteSupermarket(supermarket.id);
      if (this.editingSupermarket()?.id === supermarket.id) {
        this.cancelSupermarketEdit();
      }
      await this.loadAll(true);
      this.toast.show('Supermercado eliminado', 'success');
    } catch (error) {
      this.toast.show(apiErrorMessage(error), 'error');
    }
  }

  openTemplates(): void {
    this.editingTemplate.set(null);
    this.templateForm.reset({ name: '', products: '' });
    this.formError.set('');
    this.templateModal.set(true);
  }

  closeTemplates(): void {
    this.templateModal.set(false);
    this.editingTemplate.set(null);
    this.formError.set('');
  }

  editTemplate(template: ShoppingTemplate): void {
    this.editingTemplate.set(template);
    this.templateForm.reset({
      name: template.name,
      products: template.items.map((item) => item.text).join('\n'),
    });
  }

  cancelTemplateEdit(): void {
    this.editingTemplate.set(null);
    this.templateForm.reset({ name: '', products: '' });
  }

  async saveTemplate(): Promise<void> {
    if (this.templateForm.invalid || this.saving()) {
      this.templateForm.markAllAsTouched();
      return;
    }
    const value = this.templateForm.getRawValue();
    const items = value.products
      .split('\n')
      .map((line, index) => ({ text: line.trim(), position: index }))
      .filter((item) => item.text.length > 0);
    if (items.length === 0) {
      this.formError.set('Añade al menos un producto a la plantilla.');
      return;
    }
    this.saving.set(true);
    this.formError.set('');
    try {
      const editing = this.editingTemplate();
      const payload = { name: value.name.trim(), items };
      if (editing) {
        await this.shopping.updateTemplate(editing.id, payload);
      } else {
        await this.shopping.createTemplate(payload);
      }
      this.cancelTemplateEdit();
      await this.loadAll(true);
      this.toast.show(editing ? 'Plantilla actualizada' : 'Plantilla creada', 'success');
    } catch (error) {
      this.formError.set(apiErrorMessage(error, 'No se pudo guardar la plantilla.'));
    } finally {
      this.saving.set(false);
    }
  }

  async deleteTemplate(template: ShoppingTemplate): Promise<void> {
    const confirmed = await this.confirm.ask({
      title: 'Eliminar plantilla',
      message: this.i18n.t('¿Borrar la plantilla «{name}»?', { name: template.name }),
      confirmLabel: 'Eliminar',
      danger: true,
    });
    if (!confirmed) return;
    try {
      await this.shopping.deleteTemplate(template.id);
      if (this.editingTemplate()?.id === template.id) this.cancelTemplateEdit();
      await this.loadAll(true);
      this.toast.show('Plantilla eliminada', 'success');
    } catch (error) {
      this.toast.show(apiErrorMessage(error), 'error');
    }
  }

  async addModalItem(list: ShoppingList): Promise<void> {
    const text = this.modalItemText().trim();
    if (!text) return;
    try {
      const item = await this.shopping.createItem({
        shopping_list_id: list.id,
        text,
        position: list.items.length,
      });
      this.patchItem(item);
      this.modalItemText.set('');
    } catch (error) {
      this.toast.show(apiErrorMessage(error), 'error');
    }
  }

  async addItem(): Promise<void> {
    const list = this.activeList();
    const text = this.newItemText().trim();
    if (!list || !text) return;
    try {
      const item = await this.shopping.createItem({
        shopping_list_id: list.id,
        text,
        position: list.items.length,
      });
      this.patchItem(item);
      this.newItemText.set('');
    } catch (error) {
      this.toast.show(apiErrorMessage(error, 'No se pudo añadir el producto.'), 'error');
    }
  }

  async toggleItem(item: ShoppingItem): Promise<void> {
    const next = !item.checked;
    this.updateItemLocal(item.id, { checked: next });
    try {
      const updated = await this.shopping.updateItem(item.id, { checked: next });
      this.patchItem(updated);
    } catch (error) {
      this.updateItemLocal(item.id, { checked: item.checked });
      this.toast.show(apiErrorMessage(error), 'error');
    }
  }

  async saveItemText(item: ShoppingItem, event: Event): Promise<void> {
    const value = (event.target as HTMLInputElement).value.trim();
    if (!value || value === item.text) return;
    this.updateItemLocal(item.id, { text: value });
    try {
      const updated = await this.shopping.updateItem(item.id, { text: value });
      this.patchItem(updated);
    } catch (error) {
      this.updateItemLocal(item.id, { text: item.text });
      this.toast.show(apiErrorMessage(error), 'error');
    }
  }

  async deleteItem(item: ShoppingItem): Promise<void> {
    const confirmed = await this.confirm.ask({
      title: 'Quitar producto',
      message: this.i18n.t('¿Quitar «{text}» de la lista?', { text: item.text }),
      confirmLabel: 'Quitar',
      danger: true,
    });
    if (!confirmed) return;
    try {
      await this.shopping.deleteItem(item.id);
      this.removeItemLocal(item.id);
    } catch (error) {
      this.toast.show(apiErrorMessage(error), 'error');
    }
  }

  openCloseModal(list: ShoppingList): void {
    this.closeForm.reset({ amount: '' });
    this.closeFile.set(null);
    this.formError.set('');
    this.closeModal.set(list);
  }

  closeCloseModal(): void {
    this.closeModal.set(null);
    this.formError.set('');
  }

  selectCloseTicket(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0] ?? null;
    this.closeFile.set(file);
  }

  async saveClose(): Promise<void> {
    const list = this.closeModal();
    if (!list || this.closeForm.invalid || this.saving()) {
      this.closeForm.markAllAsTouched();
      return;
    }
    const amount = this.normalizeAmount(this.closeForm.controls.amount.value);
    if (amount === null) {
      this.formError.set('Escribe un importe válido.');
      return;
    }
    this.saving.set(true);
    this.formError.set('');
    try {
      await this.shopping.closeList(list.id, amount.toFixed(2), this.closeFile());
      this.closeModal.set(null);
      this.selectedId.set(null);
      this.toast.show('Compra cerrada', 'success');
      await this.loadAll(true);
    } catch (error) {
      this.formError.set(apiErrorMessage(error, 'No se pudo cerrar la compra.'));
    } finally {
      this.saving.set(false);
    }
  }

  openPurchaseDetail(list: ShoppingList): void {
    if (this.longPressFired) {
      this.longPressFired = false;
      return;
    }
    this.purchaseDetail.set(list);
  }

  openPurchaseEdit(list: ShoppingList): void {
    this.purchaseForm.reset({
      amount: list.total_amount ? String(list.total_amount).replace('.', ',') : '',
      reflect_expense: list.reflect_expense,
      budget_account_id: list.budget_account?.id ?? 0,
    });
    this.ticketFile.set(null);
    this.removeTicket.set(false);
    this.formError.set('');
    this.purchaseEdit.set(list);
  }

  closePurchaseEdit(): void {
    this.purchaseEdit.set(null);
    this.ticketFile.set(null);
    this.formError.set('');
  }

  selectPurchaseTicket(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0] ?? null;
    this.ticketFile.set(file);
  }

  async savePurchaseEdit(): Promise<void> {
    const list = this.purchaseEdit();
    if (!list || this.purchaseForm.invalid || this.saving()) {
      this.purchaseForm.markAllAsTouched();
      return;
    }
    const amount = this.normalizeAmount(this.purchaseForm.controls.amount.value);
    if (amount === null) {
      this.formError.set('Escribe un importe válido.');
      return;
    }
    this.saving.set(true);
    this.formError.set('');
    try {
      const value = this.purchaseForm.getRawValue();
      await this.shopping.updatePurchase(
        list.id,
        amount.toFixed(2),
        this.ticketFile(),
        this.removeTicket(),
        value.reflect_expense,
        value.budget_account_id || 0,
      );
      this.purchaseEdit.set(null);
      this.ticketFile.set(null);
      await this.loadAll(true);
      this.toast.show('Compra actualizada', 'success');
    } catch (error) {
      this.formError.set(apiErrorMessage(error, 'No se pudo actualizar.'));
    } finally {
      this.saving.set(false);
    }
  }

  formatMoney(value: string | number | null): string {
    const amount = Number(value ?? 0);
    return new Intl.NumberFormat(this.i18n.locale(), {
      style: 'currency',
      currency: 'EUR',
    }).format(Number.isFinite(amount) ? amount : 0);
  }

  formatDate(value: string): string {
    return new Intl.DateTimeFormat(this.i18n.locale(), {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(`${value}T12:00:00`));
  }

  progress(list: ShoppingList): number {
    if (list.item_count === 0) return 0;
    return Math.round((list.checked_count / list.item_count) * 100);
  }

  get templateProductsPlaceholder(): string {
    return this.i18n.t('Leche, pan, huevos, fruta');
  }

  itemProgress(list: ShoppingList): string {
    if (this.i18n.language() === 'en') {
      const noun = list.item_count === 1 ? 'product' : 'products';
      return `${list.checked_count} of ${list.item_count} ${noun}`;
    }
    const noun = list.item_count === 1 ? 'producto' : 'productos';
    return `${list.checked_count} de ${list.item_count} ${noun}`;
  }

  itemToggleLabel(item: ShoppingItem): string {
    const verb = this.i18n.t(item.checked ? 'Desmarcar' : 'Marcar');
    return `${verb} ${item.text}`;
  }

  itemProductLabel(item: ShoppingItem): string {
    return `${this.i18n.t('Producto')} ${item.text}`;
  }

  itemRemoveLabel(item: ShoppingItem): string {
    return `${this.i18n.t('Quitar')} ${item.text}`;
  }

  onListPointerDown(event: PointerEvent, list: ShoppingList): void {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    this.longPressFired = false;
    this.beginLongPress(event, () => {
      this.longPressFired = true;
      this.openListModal(list);
    });
  }

  onPurchasePointerDown(event: PointerEvent, list: ShoppingList): void {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    this.longPressFired = false;
    this.swipeStartX = event.clientX;
    this.swipeStartY = event.clientY;
    this.beginLongPress(event, () => {
      this.longPressFired = true;
      this.openPurchaseEdit(list);
    });
  }

  onPointerMove(event: PointerEvent): void {
    if (
      this.longPressTimer &&
      (Math.abs(event.clientX - this.longPressStart.x) > 12 ||
        Math.abs(event.clientY - this.longPressStart.y) > 12)
    ) {
      this.clearLongPress();
    }
  }

  onPurchasePointerUp(event: PointerEvent, list: ShoppingList): void {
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
      this.longPressFired = true;
      void this.deleteList(list);
    }
  }

  onPointerUp(): void {
    this.clearLongPress();
  }

  onListContext(event: Event, list: ShoppingList): void {
    event.preventDefault();
    this.openListModal(list);
  }

  onPurchaseContext(event: Event, list: ShoppingList): void {
    event.preventDefault();
    this.openPurchaseEdit(list);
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

  private normalizeAmount(raw: string): number | null {
    let value = raw.trim().replace('€', '').replace(/\s/g, '');
    if (!value) return null;
    if (value.includes(',') && value.includes('.')) {
      value = value.replace(/\./g, '').replace(',', '.');
    } else {
      value = value.replace(',', '.');
    }
    const amount = Number(value);
    return Number.isFinite(amount) && amount > 0
      ? Math.round(amount * 100) / 100
      : null;
  }

  private replaceList(list: ShoppingList): void {
    this.lists.update((items) =>
      items.some((item) => item.id === list.id)
        ? items.map((item) => (item.id === list.id ? list : item))
        : [list, ...items],
    );
  }

  private patchItem(item: ShoppingItem): void {
    this.lists.update((lists) =>
      lists.map((list) => {
        if (list.id !== item.shopping_list_id) return list;
        const items = list.items.some((existing) => existing.id === item.id)
          ? list.items.map((existing) =>
              existing.id === item.id ? item : existing,
            )
          : [...list.items, item];
        return this.recalcList({ ...list, items });
      }),
    );
  }

  private updateItemLocal(
    itemId: number,
    patch: Partial<ShoppingItem>,
  ): void {
    this.lists.update((lists) =>
      lists.map((list) => {
        if (!list.items.some((item) => item.id === itemId)) return list;
        return this.recalcList({
          ...list,
          items: list.items.map((item) =>
            item.id === itemId ? { ...item, ...patch } : item,
          ),
        });
      }),
    );
  }

  private removeItemLocal(itemId: number): void {
    this.lists.update((lists) =>
      lists.map((list) =>
        list.items.some((item) => item.id === itemId)
          ? this.recalcList({
              ...list,
              items: list.items.filter((item) => item.id !== itemId),
            })
          : list,
      ),
    );
  }

  private recalcList(list: ShoppingList): ShoppingList {
    const checked = list.items.filter((item) => item.checked).length;
    return {
      ...list,
      item_count: list.items.length,
      checked_count: checked,
      pending_close:
        list.status === 'open' &&
        list.items.length > 0 &&
        checked === list.items.length,
    };
  }
}
