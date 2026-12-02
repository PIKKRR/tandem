import { CommonModule } from '@angular/common';
import {
  Component,
  HostListener,
  effect,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import { apiErrorMessage } from '../core/api.util';
import { formatDateLong, formatTime, toDateTimeInput } from '../core/date.util';
import { EventService } from '../core/event.service';
import { I18nService } from '../core/i18n.service';
import { OfflineService } from '../core/offline.service';
import { SnoozeService } from '../core/snooze.service';
import { ToastService } from '../core/toast.service';
import { IconComponent } from './icon.component';
import { TranslatePipe } from './translate.pipe';

@Component({
  selector: 'app-snooze-sheet',
  standalone: true,
  imports: [CommonModule, FormsModule, IconComponent, TranslatePipe],
  template: `
    @if (snoozeService.target(); as target) {
      <div class="scrim" (click)="close()">
        <section
          class="sheet"
          role="dialog"
          aria-modal="true"
          aria-labelledby="snooze-title"
          (click)="$event.stopPropagation()"
        >
          <div class="handle" aria-hidden="true"></div>
          <header class="sheet-head">
            <div>
              <p class="eyebrow">{{ 'Recordatorio' | t }}</p>
              <h2 id="snooze-title">{{ 'Posponer' | t }}</h2>
              <p class="sheet-subtitle">
                {{ target.title }} · {{ dateLabel(target.starts_at) }}
              </p>
            </div>
            <button type="button" class="icon-btn" [attr.aria-label]="'Cerrar' | t" (click)="close()">
              <app-icon name="x" [size]="20" />
            </button>
          </header>

          <div class="preset-grid">
            @for (preset of presets; track preset.minutes) {
              <button
                type="button"
                class="preset"
                [disabled]="busy()"
                (click)="snoozeMinutes(preset.minutes)"
              >
                <span class="preset-value">{{ preset.label | t }}</span>
                <span class="preset-caption">{{ preset.caption | t }}</span>
              </button>
            }
          </div>

          <form class="custom" (ngSubmit)="snoozeCustom()">
            <label class="field">
              <span class="label">{{ 'Otra hora' | t }}</span>
              <input
                class="input"
                type="datetime-local"
                name="snoozeUntil"
                [min]="minDateTime"
                [(ngModel)]="customUntil"
              />
            </label>
            <button class="btn btn--primary" type="submit" [disabled]="busy() || !customUntil">
              <app-icon [name]="busy() ? 'loader' : 'clock'" [size]="18" />
              {{ 'Posponer' | t }}
            </button>
          </form>

          <p class="note">
            <app-icon name="alert" [size]="15" />
            {{ 'Se creará un aviso a esa hora sin cambiar la hora original del evento.' | t }}
          </p>
        </section>
      </div>
    }
  `,
  styles: [
    `
      .scrim {
        position: fixed;
        inset: 0;
        z-index: 80;
        background: rgba(0, 0, 0, 0.38);
        backdrop-filter: blur(3px);
        display: flex;
        align-items: flex-end;
        justify-content: center;
        padding: 0;
        animation: fade-in 180ms ease both;
      }
      .sheet {
        width: min(520px, 100%);
        background: var(--surface);
        border-radius: 28px 28px 0 0;
        padding: 10px 22px calc(22px + env(safe-area-inset-bottom));
        box-shadow: 0 -24px 80px rgba(0, 0, 0, 0.22);
        animation: sheet-up 260ms cubic-bezier(0.22, 1, 0.36, 1) both;
        max-height: 92vh;
        overflow-y: auto;
        overscroll-behavior: contain;
      }
      .handle {
        width: 36px;
        height: 5px;
        border-radius: 999px;
        background: var(--border-strong);
        margin: 2px auto 16px;
      }
      .sheet-head {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 14px;
        margin-bottom: 18px;
      }
      .eyebrow {
        margin: 0 0 3px;
        font-size: 11px;
        font-weight: 650;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        color: var(--muted);
      }
      h2 {
        margin: 0;
        font-size: 26px;
        letter-spacing: -0.035em;
        color: var(--text);
      }
      .sheet-subtitle {
        margin: 4px 0 0;
        font-size: 13.5px;
        color: var(--muted);
      }
      .preset-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 10px;
      }
      .preset {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 3px;
        padding: 14px 15px;
        border-radius: 16px;
        border: 1px solid var(--border);
        background: var(--surface-2);
        color: var(--text);
        cursor: pointer;
        text-align: left;
        transition:
          transform 150ms ease,
          background 150ms ease,
          border-color 150ms ease;
      }
      .preset:hover {
        background: var(--accent-soft);
        border-color: color-mix(in srgb, var(--accent) 30%, transparent);
        transform: translateY(-1px);
      }
      .preset:active {
        transform: scale(0.985);
      }
      .preset-value {
        font-size: 16px;
        font-weight: 650;
        letter-spacing: -0.02em;
      }
      .preset-caption {
        font-size: 11.5px;
        color: var(--muted);
      }
      .custom {
        display: flex;
        align-items: flex-end;
        gap: 10px;
        margin-top: 18px;
      }
      .custom .field {
        flex: 1;
      }
      .custom .btn {
        height: 44px;
        white-space: nowrap;
      }
      .note {
        display: flex;
        align-items: flex-start;
        gap: 7px;
        margin: 18px 0 0;
        font-size: 12px;
        line-height: 1.4;
        color: var(--muted);
      }
      .note app-icon {
        margin-top: 1px;
        flex: none;
      }
      @keyframes fade-in {
        from {
          opacity: 0;
        }
      }
      @keyframes sheet-up {
        from {
          transform: translateY(24px);
          opacity: 0;
        }
      }
      @media (min-width: 720px) {
        .scrim {
          align-items: center;
          padding: 24px;
        }
        .sheet {
          border-radius: 28px;
          padding-bottom: 24px;
        }
      }
      @media (max-width: 420px) {
        .custom {
          flex-direction: column;
          align-items: stretch;
        }
      }
    `,
  ],
})
export class SnoozeSheetComponent {
  readonly snoozeService = inject(SnoozeService);
  private events = inject(EventService);
  private toast = inject(ToastService);
  private offline = inject(OfflineService);
  private i18n = inject(I18nService);
  readonly busy = signal(false);
  customUntil = '';
  readonly presets = [
    { minutes: 15, label: '15 min', caption: 'Un momento' },
    { minutes: 30, label: '30 min', caption: 'Media hora' },
    { minutes: 60, label: '1 hora', caption: 'Más tarde' },
    { minutes: 120, label: '2 horas', caption: 'Con calma' },
  ];

  constructor() {
    effect(() => {
      const target = this.snoozeService.target();
      if (target) {
        const date = new Date(Date.now() + 30 * 60 * 1000);
        this.customUntil = toDateTimeInput(date);
        if (typeof document !== 'undefined') {
          document.body.style.overflow = 'hidden';
        }
      } else if (typeof document !== 'undefined') {
        document.body.style.overflow = '';
      }
    });
  }

  get minDateTime(): string {
    return toDateTimeInput(new Date(Date.now() + 60 * 1000));
  }

  dateLabel(value: string): string {
    return `${formatDateLong(value)} · ${formatTime(value)}`;
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.snoozeService.target()) this.close();
  }

  close(): void {
    if (this.busy()) return;
    this.snoozeService.close();
  }

  async snoozeMinutes(minutes: number): Promise<void> {
    const target = this.snoozeService.target();
    if (!target || this.busy()) return;
    this.busy.set(true);
    try {
      const updated = await this.events.snooze(target.id, { minutes });
      this.toast.show(
        this.offline.online()
          ? `${this.i18n.t('Pospuesto hasta las')} ${formatTime(updated.my_snoozed_until ?? new Date())}`
          : this.i18n.t('Pospuesto sin conexión. Se avisará al reconectar.'),
        this.offline.online() ? 'success' : 'info',
      );
      this.snoozeService.close();
    } catch (error) {
      this.toast.show(apiErrorMessage(error), 'error');
    } finally {
      this.busy.set(false);
    }
  }

  async snoozeCustom(): Promise<void> {
    const target = this.snoozeService.target();
    if (!target || !this.customUntil || this.busy()) return;
    const until = new Date(this.customUntil);
    if (until.getTime() <= Date.now()) {
      this.toast.show(this.i18n.t('Elige una hora futura.'), 'error');
      return;
    }
    this.busy.set(true);
    try {
      const updated = await this.events.snooze(target.id, { until: until.toISOString() });
      this.toast.show(
        this.offline.online()
          ? `${this.i18n.t('Pospuesto hasta las')} ${formatTime(updated.my_snoozed_until ?? until)}`
          : this.i18n.t('Pospuesto sin conexión. Se avisará al reconectar.'),
        this.offline.online() ? 'success' : 'info',
      );
      this.snoozeService.close();
    } catch (error) {
      this.toast.show(apiErrorMessage(error), 'error');
    } finally {
      this.busy.set(false);
    }
  }
}
