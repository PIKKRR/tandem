import { Component, OnDestroy, OnInit, computed, effect, inject, signal, untracked } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subscription, interval } from 'rxjs';

import { apiErrorMessage } from '../../core/api.util';
import { dayHeading, formatDateShort, startOfDay, toDateInput } from '../../core/date.util';
import { EventService } from '../../core/event.service';
import { I18nService } from '../../core/i18n.service';
import { AgendaFilter, Occurrence } from '../../core/models';
import { OfflineService } from '../../core/offline.service';
import { RealtimeService } from '../../core/realtime.service';
import { RefreshService } from '../../core/refresh.service';
import { EmptyStateComponent } from '../../shared/empty-state.component';
import { IconComponent } from '../../shared/icon.component';
import { OccurrenceCardComponent } from '../../shared/occurrence-card.component';
import { TranslatePipe } from '../../shared/translate.pipe';

interface AgendaGroup {
  key: string;
  date: Date;
  label: string;
  sublabel: string;
  items: Occurrence[];
}

const FILTERS: { value: AgendaFilter; label: string; icon: string }[] = [
  { value: 'upcoming', label: 'Próximos', icon: 'clock' },
  { value: 'snoozed', label: 'Pospuestos', icon: 'bell' },
  { value: 'completed', label: 'Completados', icon: 'check' },
  { value: 'all', label: 'Todos', icon: 'list' },
];

@Component({
  selector: 'app-agenda-page',
  standalone: true,
  imports: [
    RouterLink,
    IconComponent,
    OccurrenceCardComponent,
    EmptyStateComponent,
    TranslatePipe,
  ],
  templateUrl: './agenda.page.html',
  styleUrl: './agenda.page.css',
})
export class AgendaPage implements OnInit, OnDestroy {
  private events = inject(EventService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private refreshService = inject(RefreshService);
  private i18n = inject(I18nService);
  readonly realtime = inject(RealtimeService);
  readonly offline = inject(OfflineService);

  readonly occurrences = signal<Occurrence[]>([]);
  readonly loading = signal(true);
  readonly refreshing = signal(false);
  readonly error = signal('');
  readonly filter = signal<AgendaFilter>('upcoming');
  readonly filters = FILTERS;
  readonly groups = computed(() => {
    this.i18n.language();
    return this.groupOccurrences(this.occurrences());
  });
  readonly total = computed(() => this.occurrences().length);
  readonly filterLabel = computed(
    () => this.filters.find((item) => item.value === this.filter())?.label ?? 'Próximos',
  );

  private timer?: Subscription;
  private loadSequence = 0;

  constructor() {
    effect(() => {
      this.refreshService.version();
      untracked(() => void this.load(true));
    });
  }

  ngOnInit(): void {
    this.timer = interval(45_000).subscribe(() => void this.load(true));

    // El filtro vive en la URL para poder enlazar la vista.
    this.route.queryParamMap.subscribe((params) => {
      const value = params.get('filter');
      const next =
        value && FILTERS.some((item) => item.value === value)
          ? (value as AgendaFilter)
          : 'upcoming';
      if (this.filter() !== next) this.filter.set(next);
      void this.load();
    });
  }

  ngOnDestroy(): void {
    this.timer?.unsubscribe();
  }

  selectFilter(filter: AgendaFilter): void {
    if (this.filter() === filter) return;
    this.filter.set(filter);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { filter },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  async load(silent = false): Promise<void> {
    const sequence = ++this.loadSequence;
    if (!silent) this.loading.set(true);
    else this.refreshing.set(true);
    this.error.set('');
    try {
      const occurrences = await this.events.getOccurrences({ filter: this.filter() });
      if (sequence !== this.loadSequence) return;
      this.occurrences.set(occurrences);
    } catch (error) {
      if (sequence !== this.loadSequence) return;
      this.error.set(apiErrorMessage(error, 'No se pudo cargar la agenda.'));
    } finally {
      if (sequence === this.loadSequence) {
        this.loading.set(false);
        this.refreshing.set(false);
      }
    }
  }

  private groupOccurrences(occurrences: Occurrence[]): AgendaGroup[] {
    const groups = new Map<string, AgendaGroup>();
    for (const occurrence of occurrences) {
      const date = startOfDay(new Date(occurrence.starts_at));
      const key = toDateInput(date);
      let group = groups.get(key);
      if (!group) {
        group = {
          key,
          date,
          label: dayHeading(date),
          sublabel: formatDateShort(date),
          items: [],
        };
        groups.set(key, group);
      }
      group.items.push(occurrence);
    }
    return [...groups.values()].sort((a, b) => a.date.getTime() - b.date.getTime());
  }
}
