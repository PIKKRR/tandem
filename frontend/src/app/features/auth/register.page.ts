import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';

import { apiErrorMessage } from '../../core/api.util';
import { AuthService } from '../../core/auth.service';
import { I18nService } from '../../core/i18n.service';
import { IconComponent } from '../../shared/icon.component';
import { LogoComponent } from '../../shared/logo.component';
import { TranslatePipe } from '../../shared/translate.pipe';

@Component({
  selector: 'app-register-page',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, IconComponent, LogoComponent, TranslatePipe],
  templateUrl: './register.page.html',
})
export class RegisterPage {
  private fb = inject(FormBuilder);
  private auth = inject(AuthService);
  private router = inject(Router);
  readonly i18n = inject(I18nService);

  readonly loading = signal(false);
  readonly error = signal('');
  readonly showPassword = signal(false);
  readonly form = this.fb.nonNullable.group({
    display_name: ['', [Validators.required, Validators.maxLength(60)]],
    username: ['', [Validators.required, Validators.pattern(/^[a-zA-Z0-9_-]+$/)]],
    password: ['', [Validators.required, Validators.minLength(8)]],
    invite_code: ['', [Validators.required, Validators.maxLength(12)]],
    remember: [true],
  });

  async submit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.loading.set(true);
    this.error.set('');
    try {
      const value = this.form.getRawValue();
      await this.auth.register({
        display_name: value.display_name.trim(),
        username: value.username.trim().toLowerCase(),
        password: value.password,
        invite_code: value.invite_code.trim().toUpperCase(),
        remember: value.remember,
        language: this.i18n.language(),
      });
      await this.router.navigate(['/agenda']);
    } catch (error) {
      this.error.set(apiErrorMessage(error, this.i18n.t('No se pudo crear la cuenta.')));
    } finally {
      this.loading.set(false);
    }
  }
}
