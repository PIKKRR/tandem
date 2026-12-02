import { Component, input } from '@angular/core';

import { IconComponent } from './icon.component';
import { TranslatePipe } from './translate.pipe';

@Component({
  selector: 'app-empty-state',
  standalone: true,
  imports: [IconComponent, TranslatePipe],
  template: `
    <div class="empty-state">
      <span class="empty-icon"><app-icon [name]="icon()" [size]="30" /></span>
      <h2>{{ title() | t }}</h2>
      <p>{{ message() | t }}</p>
      <ng-content />
    </div>
  `,
  styles: [
    `
      .empty-state {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        text-align: center;
        padding: 56px 24px;
        color: var(--muted);
        gap: 6px;
      }
      .empty-icon {
        display: grid;
        place-items: center;
        width: 64px;
        height: 64px;
        border-radius: 20px;
        background: var(--surface-2);
        color: var(--muted);
        margin-bottom: 10px;
      }
      h2 {
        margin: 0;
        font-size: 19px;
        letter-spacing: -0.02em;
        color: var(--text);
      }
      p {
        margin: 0;
        max-width: 320px;
        font-size: 14.5px;
        line-height: 1.45;
      }
    `,
  ],
})
export class EmptyStateComponent {
  readonly icon = input('sparkles');
  readonly title = input.required<string>();
  readonly message = input('');
}
