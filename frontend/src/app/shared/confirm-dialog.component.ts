import { Component, HostListener, inject } from '@angular/core';

import { ConfirmService } from '../core/confirm.service';
import { TranslatePipe } from './translate.pipe';

@Component({
  selector: 'app-confirm-dialog',
  standalone: true,
  imports: [TranslatePipe],
  template: `
    @if (confirm.state(); as state) {
      <div class="scrim" (click)="confirm.respond(false)">
        <section
          class="dialog"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="confirm-title"
          aria-describedby="confirm-message"
          (click)="$event.stopPropagation()"
        >
          <h2 id="confirm-title">{{ state.options.title | t }}</h2>
          <p id="confirm-message">{{ state.options.message | t }}</p>
          <div class="dialog-actions">
            <button class="btn btn--secondary" type="button" (click)="confirm.respond(false)">
              {{ (state.options.cancelLabel || 'Cancelar') | t }}
            </button>
            <button
              class="btn"
              [class.btn--danger]="state.options.danger"
              [class.btn--primary]="!state.options.danger"
              type="button"
              (click)="confirm.respond(true)"
            >
              {{ (state.options.confirmLabel || 'Confirmar') | t }}
            </button>
          </div>
        </section>
      </div>
    }
  `,
  styles: [
    `
      .scrim {
        position: fixed;
        inset: 0;
        z-index: 300;
        background: rgba(0, 0, 0, 0.38);
        backdrop-filter: blur(3px);
        display: grid;
        place-items: center;
        padding: 24px;
        animation: fade-in 160ms ease both;
      }
      .dialog {
        width: min(380px, 100%);
        background: var(--surface);
        border-radius: 24px;
        padding: 24px;
        box-shadow: 0 24px 80px rgba(0, 0, 0, 0.26);
        animation: pop 200ms cubic-bezier(0.22, 1, 0.36, 1) both;
      }
      h2 {
        margin: 0 0 8px;
        font-size: 20px;
        letter-spacing: -0.03em;
        color: var(--text);
      }
      p {
        margin: 0;
        color: var(--muted);
        font-size: 14px;
        line-height: 1.5;
      }
      .dialog-actions {
        display: flex;
        justify-content: flex-end;
        gap: 9px;
        margin-top: 22px;
      }
      @keyframes fade-in {
        from {
          opacity: 0;
        }
      }
      @keyframes pop {
        from {
          opacity: 0;
          transform: scale(0.96);
        }
      }
    `,
  ],
})
export class ConfirmDialogComponent {
  readonly confirm = inject(ConfirmService);

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.confirm.state()) this.confirm.respond(false);
  }
}
