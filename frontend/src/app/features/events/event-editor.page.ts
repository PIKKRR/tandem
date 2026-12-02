import {
  Component,
  DestroyRef,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { apiErrorMessage } from '../../core/api.util';
import { AuthService } from '../../core/auth.service';
import {
  formatDateLong,
  recurrenceDescription,
  reminderText,
  toDateInput,
} from '../../core/date.util';
import { ConfirmService } from '../../core/confirm.service';
import { EventService } from '../../core/event.service';
import { I18nService } from '../../core/i18n.service';
import {
  EventKind,
  EventPayload,
  EventSeries,
  ReminderRule,
  Recurrence,
  UserSummary,
} from '../../core/models';
import { OfflineService } from '../../core/offline.service';
import { ToastService } from '../../core/toast.service';
import { CanLeaveWithChanges } from '../../core/unsaved-changes.guard';
import { AvatarComponent } from '../../shared/avatar.component';
import { IconComponent } from '../../shared/icon.component';
import { TranslatePipe } from '../../shared/translate.pipe';

const WEEKDAYS = [
  { value: 0, label: 'L' },
  { value: 1, label: 'M' },
  { value: 2, label: 'X' },
  { value: 3, label: 'J' },
  { value: 4, label: 'V' },
  { value: 5, label: 'S' },
  { value: 6, label: 'D' },
];

@Component({
  selector: 'app-event-editor-page',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, IconComponent, AvatarComponent, TranslatePipe],
  templateUrl: './event-editor.page.html',
  styleUrl: './event-editor.page.css',
})
export class EventEditorPage implements OnInit, CanLeaveWithChanges {
  private fb = inject(FormBuilder);
  private events = inject(EventService);
  private auth = inject(AuthService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private toast = inject(ToastService);
  private confirm = inject(ConfirmService);
  private offline = inject(OfflineService);
  private i18n = inject(I18nService);
  private destroyRef = inject(DestroyRef);

  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly deleting = signal(false);
  readonly error = signal('');
  readonly formError = signal('');
  readonly eventId = signal<number | null>(null);
  readonly members = signal<UserSummary[]>([]);
  readonly reminders = signal<ReminderRule[]>([]);
  readonly allDay = signal(false);
  readonly weekdays = WEEKDAYS;
  readonly types: { value: EventKind; label: string; icon: string }[] = [
    { value: 'medication', label: 'Medicamento', icon: 'pill' },
    { value: 'appointment', label: 'Cita', icon: 'stethoscope' },
    { value: 'other', label: 'Otro', icon: 'sparkles' },
  ];
  readonly recurrences: { value: Recurrence; label: string }[] = [
    { value: 'none', label: 'No se repite' },
    { value: 'daily', label: 'Diario' },
    { value: 'weekly', label: 'Semanal' },
    { value: 'monthly', label: 'Mensual' },
    { value: 'yearly', label: 'Anual' },
  ];

  readonly form = this.fb.nonNullable.group({
    title: ['', [Validators.required, Validators.maxLength(140)]],
    type: ['other' as EventKind, [Validators.required]],
    description: [''],
    location: [''],
    all_day: [false],
    start_date: [toDateInput(new Date()), [Validators.required]],
    start_time: ['09:00'],
    end_date: [''],
    end_time: [''],
    participant_ids: this.fb.nonNullable.control<number[]>([]),
    recurrence: ['none' as Recurrence],
    recurrence_interval: [1, [Validators.min(1), Validators.max(12)]],
    recurrence_weekdays: this.fb.nonNullable.control<number[]>([]),
    recurrence_end_date: [''],
  });

  readonly isEditing = computed(() => this.eventId() !== null);
  readonly selectedParticipants = signal<number[]>([]);
  readonly recurrencePreview = signal('No se repite');
  readonly reminderCount = computed(() => this.reminders().length);

  private extraDirty = false;
  private saved = false;

  constructor() {
    effect(() => {
      this.i18n.language();
      untracked(() => this.updatePreview());
    });
  }

  async ngOnInit(): Promise<void> {
    const idParam = this.route.snapshot.paramMap.get('id');
    const id = idParam ? Number(idParam) : null;
    this.eventId.set(Number.isFinite(id) && id ? id : null);
    try {
      const [couple, event] = await Promise.all([
        this.events.getCouple(),
        this.eventId() ? this.events.getEvent(this.eventId()!) : Promise.resolve(null),
      ]);
      this.members.set(couple.members);
      if (event) {
        this.patchEvent(event);
      } else {
        const dateParam = this.route.snapshot.queryParamMap.get('date');
        const date = dateParam ? new Date(`${dateParam}T09:00:00`) : new Date();
        this.form.patchValue({
          start_date: toDateInput(date),
          start_time: `${String(date.getHours()).padStart(2, '0')}:${String(
            date.getMinutes(),
          ).padStart(2, '0')}`,
          participant_ids: couple.members.map((member) => member.id),
        });
        this.selectedParticipants.set(couple.members.map((member) => member.id));
        this.reminders.set([{ offset_minutes: 15, at_time: null }]);
        this.form.markAsPristine();
        this.extraDirty = false;
      }
      this.form.markAsPristine();
      this.extraDirty = false;
      this.loading.set(false);
    } catch (error) {
      this.error.set(apiErrorMessage(error, 'No se pudo cargar el evento.'));
      this.loading.set(false);
    }
    this.form.controls.recurrence.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((recurrence) => {
        if (
          recurrence === 'weekly' &&
          this.form.controls.recurrence_weekdays.value.length === 0
        ) {
          const start = this.form.controls.start_date.value;
          const day = start ? (new Date(`${start}T12:00:00`).getDay() + 6) % 7 : 0;
          this.form.controls.recurrence_weekdays.setValue([day]);
        }
        this.updatePreview();
      });
    this.form.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.formError.set('');
        this.updatePreview();
      });
    this.updatePreview();
  }

  get title(): string {
    return this.isEditing() ? 'Editar evento' : 'Nuevo evento';
  }

  get startPreview(): string {
    this.i18n.language();
    const date = this.form.controls.start_date.value;
    if (!date) return '';
    const text = formatDateLong(`${date}T12:00:00`);
    const allDay = this.i18n.t('todo el día');
    if (this.allDay()) return `${text} · ${allDay}`;
    return `${text} · ${this.form.controls.start_time.value}`;
  }

  isSelected(id: number): boolean {
    return this.selectedParticipants().includes(id);
  }

  toggleParticipant(id: number): void {
    const current = this.selectedParticipants();
    const next = current.includes(id)
      ? current.filter((value) => value !== id)
      : [...current, id];
    this.selectedParticipants.set(next);
    this.form.controls.participant_ids.setValue(next);
    this.form.controls.participant_ids.markAsDirty();
  }

  selectAllParticipants(): void {
    const ids = this.members().map((member) => member.id);
    this.selectedParticipants.set(ids);
    this.form.controls.participant_ids.setValue(ids);
    this.form.controls.participant_ids.markAsDirty();
  }

  selectOnlyMe(): void {
    const me = this.auth.user()?.id;
    if (!me) return;
    this.selectedParticipants.set([me]);
    this.form.controls.participant_ids.setValue([me]);
    this.form.controls.participant_ids.markAsDirty();
  }

  setType(type: EventKind): void {
    this.form.controls.type.setValue(type);
    this.form.controls.type.markAsDirty();
  }

  setAllDay(value: boolean): void {
    this.allDay.set(value);
    this.form.controls.all_day.setValue(value);
    this.form.controls.all_day.markAsDirty();
  }

  toggleWeekday(day: number): void {
    const current = this.form.controls.recurrence_weekdays.value;
    const next = current.includes(day)
      ? current.filter((value) => value !== day)
      : [...current, day].sort((a, b) => a - b);
    this.form.controls.recurrence_weekdays.setValue(next);
    this.form.controls.recurrence_weekdays.markAsDirty();
    this.updatePreview();
  }

  isWeekdaySelected(day: number): boolean {
    return this.form.controls.recurrence_weekdays.value.includes(day);
  }

  addReminder(offset: number, atTime: string | null = null): void {
    const current = this.reminders();
    if (current.length >= 5) {
      this.toast.show('Máximo 5 avisos por evento.', 'error');
      return;
    }
    if (current.some((rule) => rule.offset_minutes === offset && rule.at_time === atTime)) {
      return;
    }
    this.reminders.set([...current, { offset_minutes: offset, at_time: atTime }]);
    this.extraDirty = true;
  }

  removeReminder(index: number): void {
    this.reminders.update((items) => items.filter((_, i) => i !== index));
    this.extraDirty = true;
  }

  addCustomReminder(minutesRaw: string, time: string): void {
    const minutes = Number(minutesRaw);
    if (!Number.isFinite(minutes) || minutes < 0 || minutes > 10080) {
      this.toast.show('Indica entre 0 y 10080 minutos (7 días).', 'error');
      return;
    }
    this.addReminder(Math.round(minutes), time || null);
  }

  reminderLabel(rule: ReminderRule): string {
    return reminderText(rule.offset_minutes, rule.at_time);
  }

  hasUnsavedChanges(): boolean {
    return !this.saved && (this.form.dirty || this.extraDirty);
  }

  updatePreview(): void {
    this.i18n.language();
    const { recurrence, recurrence_interval, recurrence_weekdays, recurrence_end_date } =
      this.form.getRawValue();
    this.recurrencePreview.set(
      recurrenceDescription(
        recurrence,
        recurrence_interval,
        recurrence_weekdays,
        recurrence_end_date || null,
      ),
    );
  }

  async save(): Promise<void> {
    if (this.saving()) return;
    if (this.form.invalid || this.selectedParticipants().length === 0) {
      this.form.markAllAsTouched();
      this.formError.set(
        this.selectedParticipants().length === 0
          ? 'Elige al menos a una persona.'
          : 'Revisa los campos marcados.',
      );
      return;
    }
    const value = this.form.getRawValue();
    if (!value.start_date) {
      this.formError.set('Indica la fecha de inicio.');
      return;
    }
    if (!this.allDay() && !value.start_time) {
      this.formError.set('Indica la hora de inicio.');
      return;
    }
    if (value.recurrence === 'weekly' && value.recurrence_weekdays.length === 0) {
      this.formError.set('Elige al menos un día de la semana.');
      return;
    }

    const startsAt = this.combine(value.start_date, this.allDay() ? '00:00' : value.start_time);
    let endsAt: string | null = null;
    if (this.allDay()) {
      const endDate = value.end_date || value.start_date;
      endsAt = this.combine(endDate, '23:59');
    } else if (value.end_time) {
      endsAt = this.combine(value.end_date || value.start_date, value.end_time);
    }

    if (endsAt && new Date(endsAt) <= new Date(startsAt)) {
      this.formError.set('La hora de fin debe ser posterior al inicio.');
      return;
    }

    const payload: EventPayload = {
      title: value.title.trim(),
      description: value.description.trim(),
      type: value.type,
      location: value.location.trim(),
      starts_at: startsAt,
      ends_at: endsAt,
      all_day: this.allDay(),
      timezone: this.auth.user()?.timezone || 'Europe/Madrid',
      recurrence: value.recurrence,
      recurrence_interval: value.recurrence_interval || 1,
      recurrence_weekdays: value.recurrence === 'weekly' ? value.recurrence_weekdays : [],
      recurrence_end_date: value.recurrence_end_date || null,
      participant_ids: this.selectedParticipants(),
      reminders: this.reminders().map((rule) => ({
        offset_minutes: rule.offset_minutes,
        at_time: rule.at_time ? this.normalizeTime(rule.at_time) : null,
        is_active: true,
      })),
    };

    this.saving.set(true);
    this.error.set('');
    this.formError.set('');
    try {
      const event = this.eventId()
        ? await this.events.updateEvent(this.eventId()!, payload)
        : await this.events.createEvent(payload);
      this.saved = true;
      if (event._offline) {
        this.toast.show(
          this.isEditing()
            ? 'Cambios guardados sin conexión. Se enviarán al reconectar.'
            : 'Evento guardado sin conexión. Se enviará al reconectar.',
          'info',
        );
        await this.router.navigate(['/agenda']);
        return;
      }
      this.toast.show(this.isEditing() ? 'Evento actualizado' : 'Evento creado', 'success');
      await this.router.navigate(['/events', event.id]);
    } catch (error) {
      this.error.set(apiErrorMessage(error, 'No se pudo guardar el evento.'));
    } finally {
      this.saving.set(false);
    }
  }

  async remove(): Promise<void> {
    const id = this.eventId();
    if (!id || this.deleting()) return;
    const confirmed = await this.confirm.ask({
      title: 'Eliminar evento',
      message:
        'Se eliminará toda la serie y su historial de estados. Esta acción no se puede deshacer.',
      confirmLabel: 'Eliminar',
      danger: true,
    });
    if (!confirmed) return;
    this.deleting.set(true);
    try {
      await this.events.deleteEvent(id);
      this.saved = true;
      this.toast.show(
        this.offline.online()
          ? 'Evento eliminado'
          : 'Eliminación pendiente. Se enviará al reconectar.',
        this.offline.online() ? 'success' : 'info',
      );
      await this.router.navigate(['/agenda']);
    } catch (error) {
      this.toast.show(apiErrorMessage(error), 'error');
    } finally {
      this.deleting.set(false);
    }
  }

  private patchEvent(event: EventSeries): void {
    const start = new Date(event.starts_at);
    const end = event.ends_at ? new Date(event.ends_at) : null;
    this.form.patchValue({
      title: event.title,
      type: event.type,
      description: event.description,
      location: event.location,
      all_day: event.all_day,
      start_date: toDateInput(start),
      start_time: `${String(start.getHours()).padStart(2, '0')}:${String(
        start.getMinutes(),
      ).padStart(2, '0')}`,
      end_date: end ? toDateInput(end) : '',
      end_time: end
        ? `${String(end.getHours()).padStart(2, '0')}:${String(end.getMinutes()).padStart(2, '0')}`
        : '',
      participant_ids: event.participants.map((member) => member.id),
      recurrence: event.recurrence,
      recurrence_interval: event.recurrence_interval,
      recurrence_weekdays: event.recurrence_weekdays ?? [],
      recurrence_end_date: event.recurrence_end_date ?? '',
    });
    this.selectedParticipants.set(event.participants.map((member) => member.id));
    this.allDay.set(event.all_day);
    this.reminders.set(
      event.reminders.map((rule) => ({
        offset_minutes: rule.offset_minutes,
        at_time: rule.at_time ? rule.at_time.slice(0, 5) : null,
        is_active: rule.is_active ?? true,
      })),
    );
    this.form.markAsPristine();
    this.extraDirty = false;
    this.updatePreview();
  }

  private combine(date: string, time: string): string {
    return new Date(`${date}T${time}:00`).toISOString();
  }

  private normalizeTime(value: string): string {
    return value.length === 5 ? `${value}:00` : value;
  }
}
