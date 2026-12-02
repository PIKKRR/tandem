import { Injectable, effect, inject, untracked } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';

import { I18nService } from './i18n.service';

@Injectable({ providedIn: 'root' })
export class TranslatedTitleStrategy extends TitleStrategy {
  private readonly i18n = inject(I18nService);
  private readonly title = inject(Title);
  private lastSnapshot: RouterStateSnapshot | null = null;

  constructor() {
    super();
    effect(() => {
      this.i18n.language();
      const snapshot = this.lastSnapshot;
      if (snapshot) untracked(() => this.updateTitle(snapshot));
    });
  }

  override updateTitle(snapshot: RouterStateSnapshot): void {
    this.lastSnapshot = snapshot;
    const built = this.buildTitle(snapshot);
    if (!built) return;
    const [name, brand] = built.split(' · ');
    this.title.setTitle(
      brand ? `${this.i18n.t(name)} · ${brand}` : this.i18n.t(built),
    );
  }
}
