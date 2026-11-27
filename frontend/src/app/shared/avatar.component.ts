import { Component, computed, effect, input, signal } from '@angular/core';

import { initials } from '../core/date.util';

@Component({
  selector: 'app-avatar',
  standalone: true,
  template: `
    <span
      class="avatar"
      [style.width.px]="size()"
      [style.height.px]="size()"
      [style.fontSize.px]="size() * 0.38"
      [style.background]="color()"
      [attr.title]="name()"
      [attr.aria-label]="name()"
      role="img"
    >
      @if (src() && !failed()) {
        <img
          [src]="src()"
          [attr.width]="size()"
          [attr.height]="size()"
          [alt]="name()"
          (error)="failed.set(true)"
        />
      } @else {
        {{ label() }}
      }
    </span>
  `,
  styles: [
    `
      .avatar {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        border-radius: 50%;
        color: #fff;
        font-weight: 650;
        letter-spacing: 0.01em;
        line-height: 1;
        box-shadow:
          inset 0 0 0 1px rgba(255, 255, 255, 0.22),
          0 1px 3px rgba(0, 0, 0, 0.16);
        user-select: none;
        overflow: hidden;
        flex: none;
      }
      img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }
    `,
  ],
})
export class AvatarComponent {
  readonly name = input.required<string>();
  readonly color = input('#0a84ff');
  readonly src = input<string | null>(null);
  readonly size = input(32);
  readonly label = computed(() => initials(this.name()));
  readonly failed = signal(false);

  constructor() {
    effect(() => {
      this.src();
      this.failed.set(false);
    });
  }
}
