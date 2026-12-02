import { Component, input } from '@angular/core';

@Component({
  selector: 'app-logo',
  standalone: true,
  template: `
    <span class="logo" [class.logo--small]="small()">
      <svg
        class="logo-mark"
        viewBox="0 0 100 100"
        aria-hidden="true"
        focusable="false"
      >
        <rect x="4" y="4" width="92" height="92" rx="24" fill="#243C36" />
        <path
          d="M23 35 C23 19 39 18 50 30 L77 57 C89 69 84 84 69 84 C61 84 57 79 51 73 L28 50"
          fill="none"
          stroke="#F5F1E9"
          stroke-width="8"
          stroke-linecap="round"
        />
        <path
          d="M77 35 C77 19 61 18 50 30 L23 57 C11 69 16 84 31 84 C39 84 43 79 49 73 L72 50"
          fill="none"
          stroke="#D99A70"
          stroke-width="8"
          stroke-linecap="round"
        />
        <path
          d="M50 32 V72"
          stroke="#A9BCA5"
          stroke-width="6"
          stroke-linecap="round"
        />
        <circle cx="50" cy="52" r="2.6" fill="#F5F1E9" />
      </svg>
      @if (!markOnly()) {
        <span class="logo-word"
          >telar<span class="logo-accent" aria-hidden="true"></span
        ></span>
      }
    </span>
  `,
  styles: [
    `
      .logo {
        display: inline-flex;
        align-items: center;
        gap: 10px;
        color: var(--text);
      }
      .logo-mark {
        width: 36px;
        height: 36px;
        flex: none;
        display: block;
        border-radius: 10px;
        box-shadow:
          0 3px 10px rgba(36, 60, 54, 0.18),
          0 0 0 1px rgba(255, 255, 255, 0.08);
      }
      .logo-word {
        font-weight: 720;
        letter-spacing: -0.05em;
        font-size: 22px;
        line-height: 1;
        white-space: nowrap;
      }
      .logo-accent {
        display: inline-block;
        width: 4px;
        height: 4px;
        margin-left: 3px;
        border-radius: 50%;
        background: #d99a70;
        vertical-align: 0.55em;
      }
      .logo--small .logo-mark {
        width: 30px;
        height: 30px;
        border-radius: 9px;
      }
      .logo--small .logo-word {
        font-size: 19px;
      }
    `,
  ],
})
export class LogoComponent {
  readonly small = input(false);
  readonly markOnly = input(false);
}
