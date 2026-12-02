import { Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { apiErrorMessage } from '../core/api.util';
import { formatSnooze, formatTime } from '../core/date.util';
import { EventService } from '../core/event.service';
import { Occurrence, ParticipantState, statusLabel, typeColor, typeIcon } from '../core/models';
import { OfflineService } from '../core/offline.service';
import { I18nService } from '../core/i18n.service';
import { SnoozeService } from '../core/snooze.service';
import { ToastService } from '../core/toast.service';
import { AvatarComponent } from './avatar.component';
import { IconComponent } from './icon.component';
import { TranslatePipe } from './translate.pipe';

@Component({
  selector: 'app-occurrence-card',
  standalone: true,
  imports: [RouterLink, IconComponent, AvatarComponent, TranslatePipe],
  template: `
    <article
      class="occurrence"
      [class.occurrence--compact]="compact()"
      [class.occurrence--completed]="occurrence().global_status === 'completed'"
      [style.--type-color]="color()"
    >
      @if (!compact()) {
        <div class="time-rail">
          <span class="time">{{ occurrence().all_day ? ('Día' | t) : time() }}</span>
          @if (endTime(); as end) {
            <span class="end-time">{{ end }}</span>
          }
        </div>
        <span class="type-mark">
          <app-icon [name]="icon()" [size]="18" />
        </span>
      } @else {
        <span class="compact-dot"></span>
        <span class="compact-time">{{ compactTime() | t }}</span>
      }

      <div class="body">
        <div class="title-line">
          @if (pendingSync()) {
            <span class="title title--pending">{{ occurrence().title }}</span>
          } @else {
            <a
              class="title"
              [routerLink]="['/events', occurrence().event_id]"
              [queryParams]="{ occurrence: occurrence().id }"
              >{{ occurrence().title }}</a
            >
          }
          @if (!compact()) {
            <span
              class="status"
              [class.status--completed]="occurrence().global_status === 'completed'"
              [class.status--progress]="occurrence().global_status === 'in_progress'"
              [class.status--snoozed]="occurrence().my_status === 'snoozed'"
              >{{ globalLabel() | t }}</span
            >
          }
        </div>

        @if (!compact()) {
          <div class="meta">
            <span class="meta-type">{{ occurrence().type_label | t }}</span>
            @if (occurrence().location) {
              <span class="meta-sep">·</span>
              <span class="meta-location">{{ occurrence().location }}</span>
            }
            @if (occurrence().is_recurring) {
              <span class="meta-sep">·</span>
              <span>{{ 'Se repite' | t }}</span>
            }
          </div>

          @if (occurrence().is_shared) {
            <div class="participants" [attr.aria-label]="'Estado de cada persona' | t">
              @for (state of occurrence().participant_states; track state.user.id) {
                <span
                  class="participant"
                  [class.participant--done]="state.effective_status === 'completed'"
                  [class.participant--snoozed]="state.effective_status === 'snoozed'"
                  [attr.title]="participantTitle(state)"
                >
                  <app-avatar
                    [name]="state.user.name"
                    [color]="state.user.avatar_color"
                    [src]="state.user.avatar_url"
                    [size]="20"
                  />
                  <span class="participant-name">{{ state.user.name }}</span>
                  <app-icon
                    [name]="
                      state.effective_status === 'completed'
                        ? 'check'
                        : state.effective_status === 'snoozed'
                          ? 'clock'
                          : 'circle'
                    "
                    [size]="13"
                  />
                </span>
              }
            </div>
          }

          @if (occurrence().my_snoozed_until; as snoozedUntil) {
            <p class="snoozed-note">
              <app-icon name="clock" [size]="14" />
              {{ snoozeLabel(snoozedUntil) }}
            </p>
          }
          @if (pendingSync()) {
            <p class="sync-note">
              <app-icon name="wifi-off" [size]="14" />
              {{ 'Pendiente de sincronizar' | t }}
            </p>
          }
        }
      </div>

      @if (!compact() && !pendingSync()) {
        <div class="actions">
          @if (occurrence().global_status !== 'completed') {
            <button
              type="button"
              class="icon-btn"
              [attr.aria-label]="snoozeAria()"
              [attr.title]="'Posponer' | t"
              (click)="snooze()"
            >
              <app-icon name="clock" [size]="18" />
            </button>
          }
          @if (occurrence().can_complete) {
            <button
              type="button"
              class="icon-btn complete-btn"
              [class.complete-btn--done]="occurrence().my_status === 'completed'"
              [attr.aria-label]="completeAria()"
              [attr.title]="(occurrence().my_status === 'completed' ? 'Desmarcar' : 'Completar') | t"
              [disabled]="busy()"
              (click)="toggleComplete()"
            >
              <app-icon name="check" [size]="18" />
            </button>
          }
        </div>
      }
    </article>
  `,
  styles: [
    `
      .occurrence {
        --type-color: #0a84ff;
        display: flex;
        align-items: flex-start;
        gap: 14px;
        padding: 16px 16px 16px 18px;
        border-radius: var(--radius-lg);
        background: var(--surface);
        border: 1px solid var(--border);
        box-shadow: var(--shadow-sm);
        position: relative;
        overflow: hidden;
      }
      .occurrence::before {
        content: '';
        position: absolute;
        left: 0;
        top: 16px;
        bottom: 16px;
        width: 3px;
        border-radius: 0 3px 3px 0;
        background: var(--type-color);
        opacity: 0.9;
      }
      .occurrence--completed {
        background: var(--surface-soft);
      }
      .occurrence--completed .title {
        color: var(--muted);
        text-decoration: line-through;
        text-decoration-color: color-mix(in srgb, var(--muted) 50%, transparent);
      }
      .time-rail {
        width: 50px;
        flex: none;
        display: flex;
        flex-direction: column;
        gap: 1px;
        padding-top: 1px;
      }
      .time {
        font-size: 14px;
        font-weight: 650;
        font-variant-numeric: tabular-nums;
        color: var(--text);
        letter-spacing: -0.01em;
      }
      .end-time {
        font-size: 11.5px;
        color: var(--muted);
        font-variant-numeric: tabular-nums;
      }
      .type-mark {
        width: 34px;
        height: 34px;
        border-radius: 11px;
        display: grid;
        place-items: center;
        flex: none;
        color: var(--type-color);
        background: color-mix(in srgb, var(--type-color) 13%, transparent);
      }
      .body {
        min-width: 0;
        flex: 1;
        display: flex;
        flex-direction: column;
        gap: 4px;
      }
      .title-line {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
      }
      .title {
        font-size: 15.5px;
        font-weight: 620;
        letter-spacing: -0.015em;
        color: var(--text);
        text-decoration: none;
        min-width: 0;
        overflow-wrap: anywhere;
      }
      .title:hover {
        color: var(--accent);
      }
      .status {
        font-size: 10.5px;
        font-weight: 650;
        letter-spacing: 0.01em;
        padding: 3px 7px;
        border-radius: 999px;
        background: var(--surface-2);
        color: var(--muted);
        white-space: nowrap;
      }
      .status--completed {
        background: color-mix(in srgb, var(--success) 15%, transparent);
        color: var(--success-ink);
      }
      .status--progress {
        background: color-mix(in srgb, var(--accent) 14%, transparent);
        color: var(--accent-ink);
      }
      .status--snoozed {
        background: color-mix(in srgb, var(--warning) 16%, transparent);
        color: var(--warning-ink);
      }
      .meta {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 5px;
        font-size: 12.5px;
        color: var(--muted);
      }
      .meta-type {
        font-weight: 550;
      }
      .meta-location {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        max-width: 200px;
      }
      .meta-sep {
        opacity: 0.6;
      }
      .participants {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        margin-top: 3px;
      }
      .participant {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 3px 7px 3px 3px;
        border-radius: 999px;
        background: var(--surface-2);
        color: var(--muted);
        font-size: 11.5px;
        font-weight: 550;
      }
      .participant--done {
        color: var(--success-ink);
        background: color-mix(in srgb, var(--success) 12%, transparent);
      }
      .participant--snoozed {
        color: var(--warning-ink);
        background: color-mix(in srgb, var(--warning) 13%, transparent);
      }
      .participant-name {
        max-width: 80px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .snoozed-note {
        display: flex;
        align-items: center;
        gap: 5px;
        margin: 2px 0 0;
        font-size: 12px;
        font-weight: 550;
        color: var(--warning-ink);
      }
      .sync-note {
        display: flex;
        align-items: center;
        gap: 5px;
        margin: 2px 0 0;
        font-size: 11.5px;
        font-weight: 550;
        color: var(--muted);
      }
      .title--pending {
        color: var(--muted);
      }
      .actions {
        display: flex;
        gap: 2px;
        flex: none;
        margin-left: 2px;
      }
      .icon-btn {
        width: 36px;
        height: 36px;
        border-radius: 12px;
        border: 0;
        background: transparent;
        color: var(--muted);
        display: grid;
        place-items: center;
        cursor: pointer;
        transition:
          background 160ms ease,
          color 160ms ease,
          transform 160ms ease;
      }
      .icon-btn:hover {
        background: var(--surface-2);
        color: var(--text);
      }
      .icon-btn:active {
        transform: scale(0.94);
      }
      .complete-btn--done {
        color: #fff;
        background: var(--success);
      }
      .complete-btn--done:hover {
        background: var(--success);
        color: #fff;
      }
      .occurrence--compact {
        display: flex;
        align-items: center;
        gap: 7px;
        padding: 6px 8px;
        border-radius: 9px;
        border: 0;
        box-shadow: none;
        background: color-mix(in srgb, var(--type-color) 11%, var(--surface));
        min-width: 0;
      }
      .occurrence--compact::before {
        display: none;
      }
      .compact-dot {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: var(--type-color);
        flex: none;
      }
      .compact-time {
        font-size: 9.5px;
        font-weight: 650;
        color: var(--muted);
        font-variant-numeric: tabular-nums;
        flex: none;
      }
      .occurrence--compact .body {
        display: block;
      }
      .occurrence--compact .title {
        font-size: 11px;
        font-weight: 600;
        display: block;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      @media (max-width: 520px) {
        .occurrence {
          gap: 10px;
          padding: 14px 12px 14px 16px;
        }
        .time-rail {
          width: 44px;
        }
        .type-mark {
          display: none;
        }
        .meta-location {
          max-width: 140px;
        }
        .participant-name {
          max-width: 62px;
        }
      }
    `,
  ],
})
export class OccurrenceCardComponent {
  readonly occurrence = input.required<Occurrence>();
  readonly compact = input(false);

  private events = inject(EventService);
  private snoozeService = inject(SnoozeService);
  private toast = inject(ToastService);
  private offline = inject(OfflineService);
  private i18n = inject(I18nService);
  readonly busy = signal(false);
  readonly pendingSync = computed(() => this.occurrence().id < 0);

  readonly color = computed(() => typeColor(this.occurrence().type));
  readonly icon = computed(() => typeIcon(this.occurrence().type));
  readonly time = computed(() =>
    this.occurrence().all_day ? 'Todo el día' : formatTime(this.occurrence().starts_at),
  );
  readonly endTime = computed(() => {
    const occurrence = this.occurrence();
    if (!occurrence.ends_at || occurrence.all_day) return null;
    return formatTime(occurrence.ends_at);
  });
  readonly compactTime = computed(() =>
    this.occurrence().all_day ? 'Día' : formatTime(this.occurrence().starts_at),
  );
  readonly globalLabel = computed(() =>
    this.pendingSync()
      ? 'Sin sincronizar'
      : statusLabel(this.occurrence().global_status),
  );

  snoozeLabel(until: string): string {
    return formatSnooze(until);
  }

  participantTitle(state: ParticipantState): string {
    return `${state.user.name}: ${this.i18n.t(statusLabel(state.effective_status))}`;
  }

  snoozeAria(): string {
    return `${this.i18n.t('Posponer')} ${this.occurrence().title}`;
  }

  completeAria(): string {
    const verb =
      this.occurrence().my_status === 'completed'
        ? this.i18n.t('Desmarcar')
        : this.i18n.t('Marcar como completado');
    return `${verb} ${this.occurrence().title}`;
  }

  snooze(): void {
    this.snoozeService.open(this.occurrence());
  }

  async toggleComplete(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      const completed = this.occurrence().my_status !== 'completed';
      await this.events.complete(this.occurrence().id, completed);
      this.toast.show(
        this.offline.online()
          ? completed
            ? 'Marcado como completado'
            : 'Vuelve a estar pendiente'
          : 'Guardado sin conexión. Se enviará al reconectar.',
        this.offline.online() ? 'success' : 'info',
      );
    } catch (error) {
      this.toast.show(apiErrorMessage(error), 'error');
    } finally {
      this.busy.set(false);
    }
  }
}
