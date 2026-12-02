import { CommonModule } from '@angular/common';
import {
  Component,
  DestroyRef,
  OnInit,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  ActivatedRoute,
  NavigationEnd,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
} from '@angular/router';
import { filter } from 'rxjs';

import { apiErrorMessage } from '../core/api.util';
import { AuthService } from '../core/auth.service';
import { EventService } from '../core/event.service';
import { Couple, Occurrence } from '../core/models';
import { OfflineService } from '../core/offline.service';
import { PushService } from '../core/push.service';
import { QuickAddService } from '../core/quick-add.service';
import { RefreshService } from '../core/refresh.service';
import { I18nService } from '../core/i18n.service';
import { RealtimeService } from '../core/realtime.service';
import { SnoozeService } from '../core/snooze.service';
import { ThemeService } from '../core/theme.service';
import { ToastService } from '../core/toast.service';
import { AvatarComponent } from '../shared/avatar.component';
import { ConfirmDialogComponent } from '../shared/confirm-dialog.component';
import { IconComponent } from '../shared/icon.component';
import { LogoComponent } from '../shared/logo.component';
import { SnoozeSheetComponent } from '../shared/snooze-sheet.component';
import { ToastHostComponent } from '../shared/toast-host.component';
import { TranslatePipe } from '../shared/translate.pipe';

@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [
    CommonModule,
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    IconComponent,
    LogoComponent,
    AvatarComponent,
    SnoozeSheetComponent,
    ConfirmDialogComponent,
    ToastHostComponent,
    TranslatePipe,
  ],
  template: `
    <div class="shell">
      <a class="skip-link" href="#main-content">{{ 'Saltar al contenido' | t }}</a>
      <aside class="sidebar">
        <div class="sidebar-top">
          <a class="brand-link" routerLink="/agenda" [attr.aria-label]="'Tandem, ir a la agenda' | t">
            <app-logo />
          </a>
          <a
            class="btn btn--primary new-event"
            [routerLink]="['/events/new']"
            [queryParams]="quickAddParams()"
          >
            <app-icon name="plus" [size]="18" />
            {{ 'Nuevo evento' | t }}
          </a>
        </div>

        <nav class="side-nav" [attr.aria-label]="'Navegación principal' | t">
          @for (item of navItems; track item.path) {
            <a
              class="nav-item"
              [routerLink]="item.path"
              routerLinkActive="nav-item--active"
              [routerLinkActiveOptions]="{ exact: item.exact }"
            >
              <app-icon [name]="item.icon" [size]="20" />
              <span>{{ item.label | t }}</span>
            </a>
          }
        </nav>

        <div class="side-spacer"></div>

        @if (couple(); as couple) {
          <div class="couple-card">
            <p class="couple-eyebrow">{{ 'Nuestro espacio' | t }}</p>
            <p class="couple-name">{{ couple.name }}</p>
            <div class="member-stack" [attr.aria-label]="'Miembros' | t">
              @for (member of couple.members; track member.id) {
                <span class="member" [class.member--me]="member.id === user()?.id">
                  <app-avatar
                    [name]="member.name"
                    [color]="member.avatar_color"
                    [src]="member.avatar_url"
                    [size]="26"
                  />
                  <span>{{ member.name }}</span>
                </span>
              }
            </div>
          </div>
        }

        <div class="side-footer">
          <button type="button" class="theme-row" (click)="theme.cycle()">
            <app-icon [name]="themeIcon()" [size]="18" />
            <span>{{ themeLabel() | t }}</span>
            <app-icon name="chevron-right" [size]="15" />
          </button>
          <a class="user-row" routerLink="/settings" [attr.aria-label]="'Abrir ajustes' | t">
            @if (user(); as user) {
              <app-avatar
                [name]="user.name"
                [color]="user.avatar_color"
                [src]="user.avatar_url"
                [size]="32"
              />
              <span class="user-copy">
                <span class="user-name">{{ user.name }}</span>
                <span class="user-sub">{{ 'Ajustes' | t }}</span>
              </span>
              <app-icon name="settings" [size]="17" />
            }
          </a>
        </div>
      </aside>

      <div class="main">
        <header class="mobile-top">
          <a routerLink="/agenda" [attr.aria-label]="'Tandem, ir a la agenda' | t" class="mobile-brand">
            <app-logo [small]="true" />
          </a>
          <div class="mobile-actions">
            <button type="button" class="icon-btn" [attr.aria-label]="themeLabel() | t" (click)="theme.cycle()">
              <app-icon [name]="themeIcon()" [size]="20" />
            </button>
            @if (user(); as user) {
              <a routerLink="/settings" class="avatar-link" [attr.aria-label]="'Abrir ajustes' | t">
                <app-avatar
                  [name]="user.name"
                  [color]="user.avatar_color"
                  [src]="user.avatar_url"
                  [size]="30"
                />
              </a>
            }
          </div>
        </header>

        <main class="content" id="main-content" tabindex="-1">
          @if (!offline.online() || offline.pendingCount() > 0) {
            <div
              class="connection-banner"
              [class.connection-banner--offline]="!offline.online()"
              role="status"
              aria-live="polite"
            >
              <app-icon
                [name]="offline.online() ? 'refresh' : 'wifi-off'"
                [size]="15"
              />
              <span>
                @if (!offline.online()) {
                  {{ 'Sin conexión · viendo datos guardados' | t }}
                  @if (offline.pendingCount() > 0) {
                    · {{ offline.pendingCount() }}
                    {{ (offline.pendingCount() === 1 ? 'cambio pendiente' : 'cambios pendientes') | t }}
                  }
                } @else if (offline.syncing()) {
                  {{ 'Sincronizando cambios…' | t }}
                } @else {
                  {{ offline.pendingCount() }}
                  {{ (offline.pendingCount() === 1 ? 'cambio pendiente' : 'cambios pendientes') | t }}
                }
              </span>
            </div>
          }
          <router-outlet />
        </main>

        <nav class="bottom-nav" [attr.aria-label]="'Navegación principal' | t">
          <a
            class="bottom-item"
            routerLink="/agenda"
            routerLinkActive="bottom-item--active"
            [attr.aria-label]="'Agenda' | t"
          >
            <app-icon name="list" [size]="22" />
            <span>{{ 'Agenda' | t }}</span>
          </a>
          <a
            class="bottom-item"
            routerLink="/calendar"
            routerLinkActive="bottom-item--active"
            [attr.aria-label]="'Calendario' | t"
          >
            <app-icon name="calendar" [size]="22" />
            <span>{{ 'Calendario' | t }}</span>
          </a>
          <button
            class="bottom-add"
            type="button"
            [attr.aria-label]="
              (isShopping()
                ? 'Crear lista de la compra'
                : isBudget()
                  ? 'Añadir movimiento'
                  : 'Crear evento') | t
            "
            (click)="primaryAdd()"
          >
            <app-icon name="plus" [size]="26" />
          </button>
          <a
            class="bottom-item"
            routerLink="/gastos"
            routerLinkActive="bottom-item--active"
            [attr.aria-label]="'Gastos' | t"
          >
            <app-icon name="wallet" [size]="22" />
            <span>{{ 'Gastos' | t }}</span>
          </a>
          <a
            class="bottom-item"
            routerLink="/compra"
            routerLinkActive="bottom-item--active"
            [attr.aria-label]="'Compra' | t"
          >
            <app-icon name="cart" [size]="22" />
            <span>{{ 'Compra' | t }}</span>
          </a>
        </nav>
      </div>

      <app-snooze-sheet />
      <app-confirm-dialog />
      <app-toast-host />
    </div>
  `,
  styles: [
    `
      .shell {
        min-height: 100dvh;
        display: flex;
        background: var(--bg);
      }
      .sidebar {
        width: 272px;
        flex: none;
        position: sticky;
        top: 0;
        height: 100dvh;
        padding: 26px 18px 18px;
        display: flex;
        flex-direction: column;
        gap: 22px;
        border-right: 1px solid var(--border);
        background: color-mix(in srgb, var(--surface) 55%, var(--bg));
        backdrop-filter: blur(22px);
        z-index: 10;
      }
      .sidebar-top {
        display: flex;
        flex-direction: column;
        gap: 22px;
        padding: 0 6px;
      }
      .brand-link {
        text-decoration: none;
      }
      .new-event {
        width: 100%;
        justify-content: center;
      }
      .side-nav {
        display: flex;
        flex-direction: column;
        gap: 3px;
      }
      .nav-item {
        display: flex;
        align-items: center;
        gap: 11px;
        padding: 10px 12px;
        border-radius: 12px;
        color: var(--muted);
        text-decoration: none;
        font-size: 14px;
        font-weight: 560;
        transition:
          background 150ms ease,
          color 150ms ease;
      }
      .nav-item:hover {
        background: var(--surface-2);
        color: var(--text);
      }
      .nav-item--active {
        background: var(--accent-soft);
        color: var(--accent-ink);
      }
      .side-spacer {
        flex: 1;
      }
      .couple-card {
        border-radius: 18px;
        border: 1px solid var(--border);
        background: var(--surface);
        padding: 14px;
        box-shadow: var(--shadow-sm);
      }
      .couple-eyebrow {
        margin: 0;
        font-size: 10px;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        color: var(--muted);
        font-weight: 650;
      }
      .couple-name {
        margin: 3px 0 10px;
        font-size: 14px;
        font-weight: 620;
        letter-spacing: -0.015em;
        color: var(--text);
      }
      .member-stack {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .member {
        display: flex;
        align-items: center;
        gap: 7px;
        font-size: 12px;
        color: var(--muted);
      }
      .member--me {
        color: var(--text);
        font-weight: 600;
      }
      .side-footer {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .theme-row,
      .user-row {
        display: flex;
        align-items: center;
        gap: 9px;
        padding: 8px 9px;
        border-radius: 11px;
        border: 0;
        background: transparent;
        color: var(--muted);
        font: inherit;
        font-size: 12.5px;
        cursor: pointer;
        text-decoration: none;
        text-align: left;
      }
      .theme-row:hover,
      .user-row:hover {
        background: var(--surface-2);
        color: var(--text);
      }
      .theme-row span {
        flex: 1;
      }
      .user-copy {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
      }
      .user-name {
        font-size: 12.5px;
        font-weight: 600;
        color: var(--text);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .user-sub {
        font-size: 10.5px;
        color: var(--muted);
      }
      .main {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
      }
      .content {
        width: 100%;
        max-width: 1180px;
        margin: 0 auto;
        padding: 38px 44px 72px;
      }
      .connection-banner {
        display: flex;
        align-items: center;
        gap: 7px;
        margin-bottom: 16px;
        padding: 9px 12px;
        border-radius: 11px;
        background: var(--accent-soft);
        color: var(--accent-ink);
        font-size: 11.5px;
        font-weight: 550;
        line-height: 1.35;
      }
      .connection-banner--offline {
        background: color-mix(in srgb, var(--warning) 13%, transparent);
        color: var(--warning-ink);
      }
      .mobile-top,
      .bottom-nav {
        display: none;
      }
      .icon-btn {
        width: 40px;
        height: 40px;
        border: 0;
        border-radius: 12px;
        background: transparent;
        color: var(--muted);
        display: grid;
        place-items: center;
        cursor: pointer;
      }
      .icon-btn:hover {
        background: var(--surface-2);
        color: var(--text);
      }
      .avatar-link {
        text-decoration: none;
      }
      @media (max-width: 1100px) {
        .sidebar {
          width: 238px;
        }
        .content {
          padding: 30px 28px 64px;
        }
      }
      @media (max-width: 960px) {
        .sidebar {
          display: none;
        }
        .content {
          padding: 80px 18px calc(106px + env(safe-area-inset-bottom));
          max-width: 720px;
        }
        .connection-banner {
          margin-top: -4px;
        }
        .mobile-top {
          display: flex;
          align-items: center;
          justify-content: space-between;
          position: fixed;
          top: 0;
          left: 0;
          right: 0;
          z-index: 30;
          padding: calc(10px + env(safe-area-inset-top)) 18px 10px;
          background: color-mix(in srgb, var(--bg) 82%, transparent);
          backdrop-filter: blur(18px);
          border-bottom: 1px solid color-mix(in srgb, var(--border) 55%, transparent);
        }
        .mobile-brand {
          text-decoration: none;
        }
        .mobile-actions {
          display: flex;
          align-items: center;
          gap: 4px;
        }
        .bottom-nav {
          display: grid;
          grid-template-columns: 1fr 1fr 74px 1fr 1fr;
          align-items: end;
          position: fixed;
          bottom: 0;
          left: 0;
          right: 0;
          z-index: 40;
          height: calc(66px + env(safe-area-inset-bottom));
          padding: 6px 14px env(safe-area-inset-bottom);
          background: color-mix(in srgb, var(--surface) 86%, transparent);
          backdrop-filter: blur(22px);
          border-top: 1px solid var(--border);
        }
        .bottom-item {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 3px;
          height: 54px;
          border-radius: 14px;
          color: var(--muted);
          text-decoration: none;
          font-size: 10px;
          font-weight: 600;
          letter-spacing: 0.01em;
        }
        .bottom-item--active {
          color: var(--accent);
        }
        .bottom-item:hover {
          color: var(--text);
        }
        .bottom-add {
          justify-self: center;
          width: 56px;
          height: 56px;
          border: 0;
          border-radius: 18px;
          display: grid;
          place-items: center;
          background: var(--accent);
          color: #fff;
          text-decoration: none;
          cursor: pointer;
          box-shadow: 0 8px 20px color-mix(in srgb, var(--accent) 34%, transparent);
          transform: translateY(-12px);
          transition:
            transform 150ms ease,
            box-shadow 150ms ease;
        }
        .bottom-add:hover {
          transform: translateY(-14px) scale(1.02);
        }
        .bottom-add:active {
          transform: translateY(-11px) scale(0.97);
        }
      }
      @media (max-width: 420px) {
        .bottom-nav {
          padding-left: 6px;
          padding-right: 6px;
        }
        .bottom-item {
          font-size: 8.8px;
          gap: 1px;
          padding: 0 2px;
        }
        .bottom-item span {
          max-width: 100%;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
      }
    `,
  ],
})
export class ShellComponent implements OnInit {
  readonly auth = inject(AuthService);
  readonly theme = inject(ThemeService);
  readonly i18n = inject(I18nService);
  private realtime = inject(RealtimeService);
  private push = inject(PushService);
  private events = inject(EventService);
  private snooze = inject(SnoozeService);
  private toast = inject(ToastService);
  private refreshService = inject(RefreshService);
  private quickAdd = inject(QuickAddService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private destroyRef = inject(DestroyRef);

  readonly user = this.auth.user;
  readonly offline = inject(OfflineService);
  readonly couple = signal<Couple | null>(null);
  readonly calendarDate = signal<string | null>(null);
  readonly isBudget = signal(false);
  readonly isShopping = signal(false);
  readonly navItems = [
    { path: '/agenda', label: 'Agenda', icon: 'list', exact: true },
    { path: '/calendar', label: 'Calendario', icon: 'calendar', exact: true },
    { path: '/gastos', label: 'Gastos', icon: 'wallet', exact: true },
    { path: '/compra', label: 'Compra', icon: 'cart', exact: true },
    { path: '/settings', label: 'Ajustes', icon: 'settings', exact: true },
  ];

  constructor() {
    effect(() => {
      this.refreshService.version();
      if (this.user()) untracked(() => void this.loadCouple());
    });
  }

  ngOnInit(): void {
    this.realtime.connect();
    void this.push.refresh();
    void this.offline.flush();
    void this.loadCouple();
    this.isBudget.set(this.router.url.split('?')[0] === '/gastos');
    this.isShopping.set(this.router.url.split('?')[0] === '/compra');
    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        const path = this.router.url.split('?')[0];
        this.isBudget.set(path === '/gastos');
        this.isShopping.set(path === '/compra');
      });
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const path = this.router.url.split('?')[0];
      this.calendarDate.set(path === '/calendar' ? params.get('date') : null);
      const occurrenceId = params.get('occurrence');
      if (!occurrenceId) return;
      if (path !== '/agenda') return;
      const action = params.get('action');
      void this.handleNotification(Number(occurrenceId), action);
    });
  }

  quickAddParams(): { date?: string } {
    const date = this.calendarDate();
    return date ? { date } : {};
  }

  primaryAdd(): void {
    if (this.isShopping()) {
      this.quickAdd.requestShoppingList();
      return;
    }
    if (this.isBudget()) {
      this.quickAdd.requestBudgetTransaction();
      return;
    }
    const date = this.calendarDate();
    void this.router.navigate(['/events/new'], {
      queryParams: date ? { date } : {},
    });
  }

  ngOnDestroy(): void {
    this.realtime.disconnect();
  }

  themeIcon(): string {
    const preference = this.theme.preference();
    if (preference === 'auto') return 'monitor';
    return preference === 'dark' ? 'moon' : 'sun';
  }

  themeLabel(): string {
    const preference = this.theme.preference();
    if (preference === 'auto') return 'Tema automático';
    return preference === 'dark' ? 'Tema oscuro' : 'Tema claro';
  }

  private async loadCouple(): Promise<void> {
    try {
      this.couple.set(await this.events.getCouple());
    } catch {
      // Silencioso: es información secundaria del shell.
    }
  }

  private async handleNotification(occurrenceId: number, action: string | null): Promise<void> {
    try {
      const occurrence = await this.events.getOccurrence(occurrenceId);
      if (action === 'complete') {
        await this.events.complete(occurrence.id, true);
        this.toast.show(this.i18n.t('Evento completado'), 'success');
      } else {
        this.snooze.open(occurrence);
      }
    } catch (error) {
      this.toast.show(apiErrorMessage(error), 'error');
    } finally {
      await this.router.navigate(['/agenda'], { replaceUrl: true });
    }
  }
}
