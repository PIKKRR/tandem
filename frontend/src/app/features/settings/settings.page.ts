import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';

import { apiErrorMessage } from '../../core/api.util';
import { AuthService } from '../../core/auth.service';
import { ConfirmService } from '../../core/confirm.service';
import { EventService } from '../../core/event.service';
import { AppLanguage, I18nService } from '../../core/i18n.service';
import { InstallService } from '../../core/install.service';
import { Couple } from '../../core/models';
import { OfflineService } from '../../core/offline.service';
import { PushService, PushState } from '../../core/push.service';
import { RefreshService } from '../../core/refresh.service';
import { ThemePreference, ThemeService } from '../../core/theme.service';
import { ToastService } from '../../core/toast.service';
import { AvatarComponent } from '../../shared/avatar.component';
import { IconComponent } from '../../shared/icon.component';
import { TranslatePipe } from '../../shared/translate.pipe';

@Component({
  selector: 'app-settings-page',
  standalone: true,
  imports: [ReactiveFormsModule, IconComponent, AvatarComponent, RouterLink, TranslatePipe],
  templateUrl: './settings.page.html',
  styleUrl: './settings.page.css',
})
export class SettingsPage implements OnInit {
  readonly auth = inject(AuthService);
  readonly theme = inject(ThemeService);
  readonly i18n = inject(I18nService);
  readonly push = inject(PushService);
  readonly install = inject(InstallService);
  readonly offline = inject(OfflineService);
  private refreshService = inject(RefreshService);
  private events = inject(EventService);
  private fb = inject(FormBuilder);
  private router = inject(Router);
  private toast = inject(ToastService);
  private confirm = inject(ConfirmService);

  readonly couple = signal<Couple | null>(null);
  readonly savingProfile = signal(false);
  readonly savingPassword = signal(false);
  readonly avatarBusy = signal(false);
  readonly pushBusy = signal(false);
  readonly rotating = signal(false);
  readonly copied = signal(false);
  readonly colors = ['#FF375F', '#5E5CE6', '#0A84FF', '#30D158', '#FF9F0A', '#BF5AF2'];
  readonly themeOptions: { value: ThemePreference; label: string; icon: string }[] = [
    { value: 'auto', label: 'Auto', icon: 'monitor' },
    { value: 'light', label: 'Claro', icon: 'sun' },
    { value: 'dark', label: 'Oscuro', icon: 'moon' },
  ];
  readonly languages: { value: AppLanguage; label: string }[] = [
    { value: 'es', label: 'Español' },
    { value: 'en', label: 'English' },
  ];
  readonly timezones = [
    'Europe/Madrid',
    'Atlantic/Canary',
    'Europe/Lisbon',
    'Europe/London',
    'UTC',
  ];

  readonly form = this.fb.nonNullable.group({
    display_name: ['', [Validators.required, Validators.maxLength(60)]],
    avatar_color: ['#0A84FF'],
    timezone: ['Europe/Madrid'],
  });

  readonly passwordForm = this.fb.nonNullable.group({
    current_password: ['', [Validators.required]],
    new_password: ['', [Validators.required, Validators.minLength(8)]],
    confirm_password: ['', [Validators.required]],
  });

  readonly pushLabel = computed(() => {
    const labels: Record<PushState, string> = {
      unsupported: 'No disponible en este navegador',
      default: 'Sin activar',
      granted: 'Permiso concedido, falta activar',
      denied: 'Bloqueadas por el navegador',
      subscribed: 'Activadas en este dispositivo',
      working: 'Procesando…',
    };
    this.i18n.language();
    return this.i18n.t(labels[this.push.state()]);
  });

  readonly canEnablePush = computed(
    () => this.push.supported && this.push.state() !== 'subscribed' && this.push.state() !== 'denied',
  );

  async ngOnInit(): Promise<void> {
    const user = this.auth.user();
    if (user) {
      this.form.patchValue({
        display_name: user.display_name || user.name,
        avatar_color: user.avatar_color,
        timezone: user.timezone,
      });
    }
    await Promise.all([this.loadCouple(), this.push.refresh()]);
  }

  selectColor(color: string): void {
    this.form.controls.avatar_color.setValue(color);
    this.form.controls.avatar_color.markAsDirty();
  }

  setTheme(preference: ThemePreference): void {
    this.theme.set(preference);
  }

  async changeLanguage(language: AppLanguage): Promise<void> {
    if (this.i18n.language() === language) return;
    const previous = this.i18n.language();
    this.i18n.setLanguage(language);
    try {
      await this.auth.updateProfile({ language });
      this.refreshService.bump();
      this.toast.show('Idioma actualizado', 'success');
    } catch (error) {
      this.i18n.setLanguage(previous);
      this.toast.show(apiErrorMessage(error, 'No se pudo cambiar el idioma.'), 'error');
    }
  }

  async saveProfile(): Promise<void> {
    if (this.form.invalid || this.savingProfile()) {
      this.form.markAllAsTouched();
      return;
    }
    this.savingProfile.set(true);
    try {
      const value = this.form.getRawValue();
      await this.auth.updateProfile({
        display_name: value.display_name.trim(),
        avatar_color: value.avatar_color,
        timezone: value.timezone,
      });
      this.form.markAsPristine();
      this.refreshService.bump();
      this.toast.show('Perfil actualizado', 'success');
    } catch (error) {
      this.toast.show(apiErrorMessage(error), 'error');
    } finally {
      this.savingProfile.set(false);
    }
  }

  async onAvatarSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      this.toast.show('Elige un archivo de imagen.', 'error');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      this.toast.show('La imagen no puede superar 5 MB.', 'error');
      return;
    }
    this.avatarBusy.set(true);
    try {
      await this.auth.uploadAvatar(file);
      this.refreshService.bump();
      this.toast.show('Avatar actualizado', 'success');
    } catch (error) {
      this.toast.show(apiErrorMessage(error, 'No se pudo subir el avatar.'), 'error');
    } finally {
      this.avatarBusy.set(false);
    }
  }

  async removeAvatar(): Promise<void> {
    if (this.avatarBusy()) return;
    this.avatarBusy.set(true);
    try {
      await this.auth.removeAvatar();
      this.refreshService.bump();
      this.toast.show('Avatar eliminado', 'success');
    } catch (error) {
      this.toast.show(apiErrorMessage(error, 'No se pudo quitar el avatar.'), 'error');
    } finally {
      this.avatarBusy.set(false);
    }
  }

  async changePassword(): Promise<void> {
    if (this.passwordForm.invalid || this.savingPassword()) {
      this.passwordForm.markAllAsTouched();
      return;
    }
    const { current_password, new_password, confirm_password } =
      this.passwordForm.getRawValue();
    if (new_password !== confirm_password) {
      this.toast.show('La nueva contraseña no coincide en los dos campos.', 'error');
      return;
    }
    this.savingPassword.set(true);
    try {
      await this.auth.changePassword(current_password, new_password);
      this.passwordForm.reset();
      this.toast.show('Contraseña actualizada', 'success');
    } catch (error) {
      this.toast.show(apiErrorMessage(error, 'No se pudo cambiar la contraseña.'), 'error');
    } finally {
      this.savingPassword.set(false);
    }
  }

  async enablePush(): Promise<void> {
    this.pushBusy.set(true);
    try {
      await this.push.enable();
      this.toast.show('Notificaciones activadas', 'success');
    } catch (error) {
      this.toast.show(apiErrorMessage(error, 'No se pudieron activar los avisos.'), 'error');
      await this.push.refresh();
    } finally {
      this.pushBusy.set(false);
    }
  }

  async disablePush(): Promise<void> {
    this.pushBusy.set(true);
    try {
      await this.push.disable();
      this.toast.show('Notificaciones desactivadas en este dispositivo');
    } catch (error) {
      this.toast.show(apiErrorMessage(error), 'error');
    } finally {
      this.pushBusy.set(false);
    }
  }

  async testPush(): Promise<void> {
    this.pushBusy.set(true);
    try {
      const sent = await this.push.sendTest();
      this.toast.show(
        sent > 0 ? 'Notificación de prueba enviada' : 'No hay dispositivos suscritos',
        sent > 0 ? 'success' : 'error',
      );
    } catch (error) {
      this.toast.show(
        apiErrorMessage(error, this.i18n.t('No se pudo enviar la prueba.')),
        'error',
      );
    } finally {
      this.pushBusy.set(false);
    }
  }

  async copyInvite(): Promise<void> {
    const code = this.couple()?.invite_code;
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      this.copied.set(true);
      this.toast.show('Código copiado', 'success');
      setTimeout(() => this.copied.set(false), 2000);
    } catch {
      this.toast.show(this.i18n.t('Código: {code}', { code }), 'info');
    }
  }

  async rotateInvite(): Promise<void> {
    if (this.rotating()) return;
    const confirmed = await this.confirm.ask({
      title: 'Crear un código nuevo',
      message: 'El código anterior dejará de funcionar. No afecta a las personas que ya están dentro.',
      confirmLabel: 'Crear código',
    });
    if (!confirmed) return;
    this.rotating.set(true);
    try {
      this.couple.set(await this.events.rotateInvite());
      this.toast.show('Código de invitación renovado', 'success');
    } catch (error) {
      this.toast.show(apiErrorMessage(error), 'error');
    } finally {
      this.rotating.set(false);
    }
  }

  async installApp(): Promise<void> {
    const installed = await this.install.install();
    if (installed) this.toast.show('Tandem instalada', 'success');
  }

  async logout(): Promise<void> {
    const pending = this.offline.pendingCount();
    const confirmed = await this.confirm.ask({
      title: 'Cerrar sesión',
      message:
        pending > 0
          ? this.i18n.t(
              'Tienes {pending} cambio(s) sin sincronizar. Si cierras sesión ahora se perderán.',
              { pending },
            )
          : 'Tendrás que volver a introducir tus credenciales en este dispositivo.',
      confirmLabel: 'Cerrar sesión',
      danger: true,
    });
    if (!confirmed) return;
    await this.auth.logout();
    this.offline.clearAll();
    await this.router.navigate(['/login']);
  }

  private async loadCouple(): Promise<void> {
    try {
      this.couple.set(await this.events.getCouple());
    } catch (error) {
      this.toast.show(apiErrorMessage(error), 'error');
    }
  }
}
