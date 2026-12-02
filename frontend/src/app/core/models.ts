export type EventKind = 'medication' | 'appointment' | 'other';
export type Recurrence = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly';
export type ParticipantStatus = 'pending' | 'completed' | 'snoozed';
export type GlobalStatus = 'pending' | 'in_progress' | 'completed';
export type AgendaFilter = 'upcoming' | 'snoozed' | 'completed' | 'all';

export interface UserSummary {
  id: number;
  username: string;
  display_name: string;
  name: string;
  initials: string;
  avatar_color: string;
  avatar_url: string | null;
  timezone: string;
}

export interface CoupleSummary {
  id: number;
  name: string;
  invite_code: string;
}

export interface Me extends UserSummary {
  email: string;
  language: 'es' | 'en';
  push_enabled: boolean;
  couple: CoupleSummary | null;
  is_staff: boolean;
}

export interface Couple {
  id: number;
  name: string;
  invite_code: string;
  members: UserSummary[];
  created_at: string;
}

export interface ReminderRule {
  id?: number;
  offset_minutes: number;
  at_time: string | null;
  is_active?: boolean;
  label?: string;
}

export interface EventSeries {
  id: number;
  couple_id: number;
  title: string;
  description: string;
  type: EventKind;
  type_label: string;
  location: string;
  starts_at: string;
  ends_at: string | null;
  all_day: boolean;
  timezone: string;
  recurrence: Recurrence;
  recurrence_label: string;
  recurrence_interval: number;
  recurrence_weekdays: number[];
  recurrence_end_date: string | null;
  participants: UserSummary[];
  reminders: ReminderRule[];
  created_by: UserSummary | null;
  is_recurring: boolean;
  is_shared: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  _offline?: boolean;
}

export interface ParticipantState {
  id: number;
  user: UserSummary;
  status: ParticipantStatus;
  effective_status: ParticipantStatus;
  completed_at: string | null;
  snoozed_until: string | null;
}

export interface Occurrence {
  id: number;
  event_id: number;
  title: string;
  description: string;
  type: EventKind;
  type_label: string;
  location: string;
  starts_at: string;
  ends_at: string | null;
  all_day: boolean;
  recurrence: Recurrence;
  recurrence_label: string;
  is_recurring: boolean;
  is_shared: boolean;
  participant_states: ParticipantState[];
  global_status: GlobalStatus;
  my_status: ParticipantStatus | 'not_involved';
  my_completed_at: string | null;
  my_snoozed_until: string | null;
  can_complete: boolean;
  event_updated_at: string;
  reminders: ReminderRule[];
  is_cancelled: boolean;
  _offline?: boolean;
}

export interface OccurrenceQuery {
  from?: string;
  to?: string;
  filter?: AgendaFilter | 'pending';
  type?: EventKind;
  participant?: number;
  event?: number;
  q?: string;
}

export interface EventPayload {
  title: string;
  description?: string;
  type: EventKind;
  location?: string;
  starts_at: string;
  ends_at?: string | null;
  all_day?: boolean;
  timezone?: string;
  recurrence: Recurrence;
  recurrence_interval?: number;
  recurrence_weekdays?: number[];
  recurrence_end_date?: string | null;
  participant_ids: number[];
  reminders?: ReminderRule[];
}

export type BudgetKind = 'expense' | 'income';

export interface BudgetTag {
  id: number;
  name: string;
  color: string;
}

export interface BudgetAccount {
  id: number;
  name: string;
  color: string;
  balance: string;
  income_total: string;
  expense_total: string;
  transaction_count: number;
  created_at: string;
  updated_at: string;
}

export interface BudgetTransaction {
  id: number;
  account_id: number;
  kind: BudgetKind;
  kind_label: string;
  amount: string;
  description: string;
  tag: BudgetTag;
  occurred_on: string;
  created_by: UserSummary | null;
  created_at: string;
  updated_at: string;
}

export interface BudgetAccountPayload {
  name: string;
  color: string;
}

export interface BudgetTagPayload {
  name: string;
  color: string;
}

export interface BudgetTransactionPayload {
  account_id: number;
  kind: BudgetKind;
  amount: string;
  description?: string;
  tag_id: number;
  occurred_on: string;
}

export interface Supermarket {
  id: number;
  name: string;
  color: string;
}

export interface ShoppingItem {
  id: number;
  shopping_list_id: number;
  text: string;
  checked: boolean;
  checked_by: UserSummary | null;
  checked_at: string | null;
  position: number;
  created_at: string;
  updated_at: string;
}

export type ShoppingStatus = 'open' | 'closed';

export interface ShoppingList {
  id: number;
  supermarket: Supermarket;
  shopping_date: string;
  reflect_expense: boolean;
  budget_account: { id: number; name: string; color: string } | null;
  status: ShoppingStatus;
  total_amount: string | null;
  ticket_url: string | null;
  closed_at: string | null;
  items: ShoppingItem[];
  created_by: UserSummary | null;
  checked_count: number;
  item_count: number;
  pending_close: boolean;
  created_at: string;
  updated_at: string;
  _offline?: boolean;
}

export interface SupermarketPayload {
  name: string;
  color: string;
}

export interface ShoppingListPayload {
  supermarket_id: number;
  shopping_date: string;
  reflect_expense: boolean;
  budget_account_id: number | null;
  template_id?: number | null;
}

export interface ShoppingItemPayload {
  shopping_list_id: number;
  text: string;
  position?: number;
}

export interface ShoppingTemplateItem {
  id?: number;
  text: string;
  position: number;
}

export interface ShoppingTemplate {
  id: number;
  name: string;
  items: ShoppingTemplateItem[];
  created_at: string;
  updated_at: string;
}

export interface AuthResponse {
  access: string;
  refresh: string;
  remember?: boolean;
  user: Me;
}

export interface LoginPayload {
  username: string;
  password: string;
  remember: boolean;
}

export interface RegisterPayload extends LoginPayload {
  display_name: string;
  invite_code: string;
  language?: 'es' | 'en';
}

export interface RealtimeEvent {
  type:
    | 'connected'
    | 'event.changed'
    | 'event.deleted'
    | 'occurrence.changed'
    | 'couple.changed'
    | 'budget.changed'
    | 'shopping.changed'
    | 'pong';
  event_id?: number;
  occurrence_id?: number;
  account_id?: number | null;
  list_id?: number | null;
  actor_id?: number;
  updated_at?: string;
}

export function typeColor(type: EventKind): string {
  switch (type) {
    case 'medication':
      return '#30d158';
    case 'appointment':
      return '#0a84ff';
    default:
      return '#ff9f0a';
  }
}

export function typeIcon(type: EventKind): string {
  switch (type) {
    case 'medication':
      return 'pill';
    case 'appointment':
      return 'stethoscope';
    default:
      return 'sparkles';
  }
}

export function typeLabel(type: EventKind): string {
  switch (type) {
    case 'medication':
      return 'Medicamento';
    case 'appointment':
      return 'Cita';
    default:
      return 'Otro';
  }
}

export function statusLabel(status: GlobalStatus | ParticipantStatus | 'not_involved'): string {
  switch (status) {
    case 'completed':
      return 'Completado';
    case 'in_progress':
      return 'En curso';
    case 'snoozed':
      return 'Pospuesto';
    case 'not_involved':
      return 'No participa';
    default:
      return 'Pendiente';
  }
}
