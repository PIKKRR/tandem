import { Component, inject } from '@angular/core';

import { ToastService } from '../core/toast.service';
import { IconComponent } from './icon.component';
import { TranslatePipe } from './translate.pipe';

@Component({
  selector: 'app-toast-host',
  standalone: true,
  imports: [IconComponent, TranslatePipe],
  template: `
    <div class="toast-host" aria-live="polite" aria-atomic="false">
      @for (toast of toastService.toasts(); track toast.id) {
        <div class="toast" [class.toast--error]="toast.tone === 'error'" [class.toast--success]="toast.tone === 'success'">
          <app-icon
            [name]="toast.tone === 'error' ? 'alert' : toast.tone === 'success' ? 'check-circle' : 'bell'"
            [size]="18"
          />
          <span>{{ toast.message | t }}</span>
          <button type="button" class="toast-close" [attr.aria-label]="'Cerrar aviso' | t" (click)="toastService.dismiss(toast.id)">
            <app-icon name="x" [size]="14" />
          </button>
        </div>
      }
    </div>
  `,
  styles: [
    `
      .toast-host {
        position: fixed;
        z-index: 100;
        left: 50%;
        bottom: calc(88px + env(safe-area-inset-bottom));
        transform: translateX(-50%);
        display: flex;
        flex-direction: column;
        gap: 8px;
        width: min(440px, calc(100vw - 24px));
        pointer-events: none;
      }
      .toast {
        pointer-events: auto;
        display: flex;
        align-items: center;
        gap: 9px;
        padding: 11px 12px 11px 14px;
        border-radius: 14px;
        background: color-mix(in srgb, var(--surface) 92%, transparent);
        border: 1px solid var(--border);
        box-shadow: var(--shadow);
        backdrop-filter: blur(18px);
        color: var(--text);
        font-size: 13.5px;
        font-weight: 500;
        animation: toast-in 220ms cubic-bezier(0.22, 1, 0.36, 1) both;
      }
      .toast app-icon {
        color: var(--accent);
      }
      .toast--success app-icon {
        color: var(--success);
      }
      .toast--error app-icon {
        color: var(--danger);
      }
      .toast span {
        flex: 1;
        min-width: 0;
      }
      .toast-close {
        border: 0;
        background: transparent;
        color: var(--muted);
        width: 28px;
        height: 28px;
        border-radius: 8px;
        display: grid;
        place-items: center;
        cursor: pointer;
      }
      .toast-close:hover {
        background: var(--surface-2);
      }
      @keyframes toast-in {
        from {
          opacity: 0;
          transform: translateY(8px) scale(0.98);
        }
      }
      @media (min-width: 961px) {
        .toast-host {
          left: auto;
          right: 24px;
          bottom: 24px;
          transform: none;
        }
      }
      @media (prefers-reduced-motion: reduce) {
        .toast {
          animation: none;
        }
      }
    `,
  ],
})
export class ToastHostComponent {
  readonly toastService = inject(ToastService);
}
