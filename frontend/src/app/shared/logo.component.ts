import { Component, input } from '@angular/core';

@Component({
  selector: 'app-logo',
  standalone: true,
  template: `
    <span class="logo" [class.logo--small]="small()">
      <span class="logo-mark" aria-hidden="true">
        <span class="logo-dot logo-dot--rose"></span>
        <span class="logo-dot logo-dot--blue"></span>
      </span>
      @if (!markOnly()) {
        <span class="logo-word">Tandem</span>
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
        position: relative;
        width: 34px;
        height: 34px;
        display: inline-block;
      }
      .logo-dot {
        position: absolute;
        top: 4px;
        width: 24px;
        height: 24px;
        border-radius: 50%;
        mix-blend-mode: normal;
      }
      .logo-dot--rose {
        left: 0;
        background: #ff375f;
      }
      .logo-dot--blue {
        right: 0;
        background: #0a84ff;
        opacity: 0.92;
      }
      .logo-dot--blue::after {
        content: '';
        position: absolute;
        inset: 0;
        border-radius: 50%;
        box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.2);
      }
      .logo-word {
        font-weight: 720;
        letter-spacing: -0.035em;
        font-size: 21px;
      }
      .logo--small .logo-mark {
        width: 28px;
        height: 28px;
      }
      .logo--small .logo-dot {
        top: 3px;
        width: 20px;
        height: 20px;
      }
      .logo--small .logo-word {
        font-size: 18px;
      }
    `,
  ],
})
export class LogoComponent {
  readonly small = input(false);
  readonly markOnly = input(false);
}
