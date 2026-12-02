import { Component, OnInit, computed, effect, inject, signal, untracked } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { apiErrorMessage } from '../../core/api.util';
import { ConfirmService } from '../../core/confirm.service';
import {
  addDays,
  formatDateLong,
  formatTime,
  recurrenceDescription,
  reminderText,
} from '../../core/date.util';
import { EventService } from '../../core/event.service';
import { I18nService } from '../../core/i18n.service';
import {
  EventSeries,
  Occurrence,
  typeColor,
  typeIcon,
  typeLabel,
} from '../../core/models';
import { RefreshService } from '../../core/refresh.service';
import { ToastService } from '../../core/toast.service';
import { AvatarComponent } from '../../shared/avatar.component';
import { EmptyStateComponent } from '../../shared/empty-state.component';
import { IconComponent } from '../../shared/icon.component';
import { OccurrenceCardComponent } from '../../shared/occurrence-card.component';
import { TranslatePipe } from '../../shared/translate.pipe';

@Component({
  selector: 'app-event-detail-page',
  standalone: true,
  imports: [
    RouterLink,
    IconComponent,
    AvatarComponent,
    OccurrenceCardComponent,
    EmptyStateComponent,
    TranslatePipe,
  ],
  templateUrl: './event-detail.page.html',
  styleUrl: './event-detail.page.css',
})
export class EventDetailPage implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private events = inject(EventService);
  private refreshService = inject(RefreshService);
  private toast = inject(ToastService);
  private confirm = inject(ConfirmService);
  private i18n = inject(I18nService);

  readonly event = signal<EventSeries | null>(null);
  readonly occurrences = signal<Occurrence[]>([]);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly deleting = signal(false);
  readonly eventId = signal<number | null>(null);

  readonly color = computed(() => (this.event() ? typeColor(this.event()!.type) : '#0a84ff'));
  readonly icon = computed(() => (this.event() ? typeIcon(this.event()!.type) : 'calendar'));
  readonly typeName = computed(() => (this.event() ? typeLabel(this.event()!.type) : 'Evento'));
  readonly futureOccurrences = computed(() => {
    const now = Date.now() - 6 * 60 * 60 * 1000;
    return this.occurrences()
      .filter((item) => new Date(item.starts_at).getTime() >= now)
      .slice(0, 12);
  });
  readonly recurrenceLabel = computed(() => {
    this.i18n.language();
    const event = this.event();
    if (!event) return '';
    return recurrenceDescription(
      event.recurrence,
      event.recurrence_interval,
      event.recurrence_weekdays,
      event.recurrence_end_date,
    );
  });

  constructor() {
    effect(() => {
      this.refreshService.version();
      if (this.eventId()) untracked(() => void this.load(true));
    });
  }

  ngOnInit(): void {
    const id = Number(this.route.snapshot.paramMap.get('id'));
    if (!Number.isFinite(id) || id <= 0) {
      this.error.set('Evento no encontrado.');
      this.loading.set(false);
      return;
    }
    this.eventId.set(id);
    void this.load();
  }

  async load(silent = false): Promise<void> {
    if (!this.eventId()) return;
    if (!silent) this.loading.set(true);
    this.error.set('');
    try {
      const [event, occurrences] = await Promise.all([
        this.events.getEvent(this.eventId()!),
        this.events.getEventOccurrences(this.eventId()!),
      ]);
      this.event.set(event);
      this.occurrences.set(occurrences);
    } catch (error) {
      this.error.set(apiErrorMessage(error, 'No se pudo cargar el evento.'));
    } finally {
      this.loading.set(false);
    }
  }

  time(value: string | null): string {
    return value ? formatTime(value) : '';
  }

  date(value: string): string {
    return formatDateLong(value);
  }

  reminderLabel(offset: number, atTime: string | null): string {
    return reminderText(offset, atTime);
  }

  async remove(): Promise<void> {
    const event = this.event();
    if (!event || this.deleting()) return;
    const confirmed = await this.confirm.ask({
      title: 'Eliminar evento',
      message: 'Se eliminará toda la serie y su historial. No se puede deshacer.',
      confirmLabel: 'Eliminar',
      danger: true,
    });
    if (!confirmed) return;
    this.deleting.set(true);
    try {
      await this.events.deleteEvent(event.id);
      this.toast.show('Evento eliminado', 'success');
      await this.router.navigate(['/agenda']);
    } catch (error) {
      this.toast.show(apiErrorMessage(error), 'error');
    } finally {
      this.deleting.set(false);
    }
  }

  newOccurrenceLink(): string {
    return `/events/new?date=${new Date().toISOString().slice(0, 10)}`;
  }
}
