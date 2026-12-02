import {
  Component,
  OnDestroy,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subscription, interval } from 'rxjs';

import { apiErrorMessage } from '../../core/api.util';
import {
  addDays,
  addMonths,
  dayHeading,
  endOfDay,
  endOfMonth,
  endOfWeek,
  formatDateLong,
  formatDateShort,
  formatMonthYear,
  formatWeekdayShort,
  formatTime,
  isSameDay,
  startOfDay,
  startOfMonth,
  startOfWeek,
  toDateInput,
} from '../../core/date.util';
import { EventService } from '../../core/event.service';
import { I18nService } from '../../core/i18n.service';
import {
  EventKind,
  Occurrence,
  typeColor,
} from '../../core/models';
import { RefreshService } from '../../core/refresh.service';
import { IconComponent } from '../../shared/icon.component';
import { OccurrenceCardComponent } from '../../shared/occurrence-card.component';
import { TranslatePipe } from '../../shared/translate.pipe';

type CalendarView = 'month' | 'week' | 'day';

interface MonthDay {
  key: string;
  date: Date;
  inMonth: boolean;
  today: boolean;
  selected: boolean;
  types: EventKind[];
  count: number;
}

const VIEWS: { value: CalendarView; label: string }[] = [
  { value: 'month', label: 'Mes' },
  { value: 'week', label: 'Semana' },
  { value: 'day', label: 'Día' },
];

@Component({
  selector: 'app-calendar-page',
  standalone: true,
  imports: [RouterLink, IconComponent, OccurrenceCardComponent, TranslatePipe],
  templateUrl: './calendar.page.html',
  styleUrl: './calendar.page.css',
})
export class CalendarPage implements OnDestroy {
  private events = inject(EventService);
  private refreshService = inject(RefreshService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private i18n = inject(I18nService);

  readonly view = signal<CalendarView>('month');
  readonly weekdayHeaders = computed(() =>
    this.i18n.language() === 'en'
      ? ['M', 'T', 'W', 'T', 'F', 'S', 'S']
      : ['L', 'M', 'X', 'J', 'V', 'S', 'D'],
  );
  readonly cursor = signal(new Date());
  readonly selected = signal(new Date());
  readonly occurrences = signal<Occurrence[]>([]);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly views = VIEWS;

  readonly title = computed(() => {
    this.i18n.language();
    const view = this.view();
    if (view === 'month') return formatMonthYear(this.cursor());
    if (view === 'day') return formatDateLong(this.cursor());
    const start = startOfWeek(this.cursor());
    const end = endOfWeek(this.cursor());
    return `${formatDateShort(start)} – ${formatDateShort(end)}`;
  });

  readonly monthDays = computed<MonthDay[]>(() => {
    const current = this.cursor();
    const first = startOfWeek(startOfMonth(current));
    const last = endOfWeek(endOfMonth(current));
    const today = new Date();
    const days: MonthDay[] = [];
    for (let date = first; date <= last; date = addDays(date, 1)) {
      const items = this.occurrencesForDay(date);
      days.push({
        key: toDateInput(date),
        date,
        inMonth: date.getMonth() === current.getMonth(),
        today: isSameDay(date, today),
        selected: isSameDay(date, this.selected()),
        types: [...new Set(items.map((item) => item.type))],
        count: items.length,
      });
    }
    return days;
  });

  readonly weekDays = computed(() => {
    const start = startOfWeek(this.cursor());
    return Array.from({ length: 7 }, (_, index) => addDays(start, index));
  });

  readonly selectedOccurrences = computed(() =>
    this.occurrencesForDay(this.selected()),
  );

  readonly selectedTitle = computed(() => {
    this.i18n.language();
    return dayHeading(this.selected());
  });
  readonly selectedSubtitle = computed(() => {
    this.i18n.language();
    return formatDateLong(this.selected());
  });

  private timer?: Subscription;
  private loadSequence = 0;

  constructor() {
    this.readQueryParams();
    effect(() => {
      this.view();
      this.cursor();
      this.refreshService.version();
      untracked(() => void this.load(true));
    });
    this.timer = interval(45_000).subscribe(() => void this.load(true));
  }

  ngOnDestroy(): void {
    this.timer?.unsubscribe();
  }

  setView(view: CalendarView): void {
    if (this.view() === view) return;
    this.view.set(view);
    this.cursor.set(this.selected());
    this.syncUrl();
  }

  shift(direction: number): void {
    const view = this.view();
    const cursor = this.cursor();
    let next: Date;
    if (view === 'month') next = addMonths(cursor, direction);
    else if (view === 'week') next = addDays(cursor, direction * 7);
    else next = addDays(cursor, direction);
    this.cursor.set(next);
    this.selected.set(next);
    this.syncUrl();
  }

  goToday(): void {
    const today = new Date();
    this.cursor.set(today);
    this.selected.set(today);
    this.syncUrl();
  }

  selectDay(date: Date): void {
    this.selected.set(date);
    this.cursor.set(date);
    this.syncUrl();
  }

  openDay(date: Date): void {
    this.selected.set(date);
    this.cursor.set(date);
    this.view.set('day');
    this.syncUrl();
  }

  selectedDate(): string {
    return toDateInput(this.selected());
  }

  occurrencesForDay(date: Date): Occurrence[] {
    const key = toDateInput(date);
    return this.occurrences().filter(
      (occurrence) => toDateInput(new Date(occurrence.starts_at)) === key,
    );
  }

  dotColor(type: EventKind): string {
    return typeColor(type);
  }

  isToday(date: Date): boolean {
    return isSameDay(date, new Date());
  }

  dayNumber(date: Date): string {
    return String(date.getDate());
  }

  weekday(date: Date): string {
    return formatWeekdayShort(date);
  }

  time(value: string): string {
    return formatTime(value);
  }

  async load(silent = false): Promise<void> {
    const sequence = ++this.loadSequence;
    if (!silent) this.loading.set(true);
    this.error.set('');
    const view = this.view();
    const cursor = this.cursor();
    let from: Date;
    let to: Date;
    if (view === 'month') {
      from = startOfWeek(startOfMonth(cursor));
      to = endOfWeek(endOfMonth(cursor));
    } else if (view === 'week') {
      from = startOfWeek(cursor);
      to = endOfWeek(cursor);
    } else {
      from = startOfDay(cursor);
      to = endOfDay(cursor);
    }
    try {
      const items = await this.events.getOccurrences({
        from: from.toISOString(),
        to: to.toISOString(),
        filter: 'all',
      });
      if (sequence !== this.loadSequence) return;
      this.occurrences.set(items);
    } catch (error) {
      if (sequence !== this.loadSequence) return;
      this.error.set(apiErrorMessage(error, 'No se pudo cargar el calendario.'));
    } finally {
      if (sequence === this.loadSequence) this.loading.set(false);
    }
  }

  private readQueryParams(): void {
    const value = this.route.snapshot.queryParamMap.get('view');
    if (value === 'month' || value === 'week' || value === 'day') {
      this.view.set(value);
    }
    const date = this.route.snapshot.queryParamMap.get('date');
    if (date) {
      const parsed = new Date(`${date}T12:00:00`);
      if (!Number.isNaN(parsed.getTime())) {
        this.cursor.set(parsed);
        this.selected.set(parsed);
      }
    } else {
      this.selected.set(new Date());
    }
  }

  private syncUrl(): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { view: this.view(), date: toDateInput(this.selected()) },
      replaceUrl: true,
    });
  }
}
