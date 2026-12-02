import { Pipe, PipeTransform, inject } from '@angular/core';

import { I18nService } from '../core/i18n.service';

@Pipe({ name: 't', pure: false })
export class TranslatePipe implements PipeTransform {
  private i18n = inject(I18nService);

  transform(
    value: string,
    params?: Record<string, string | number>,
  ): string {
    return this.i18n.t(value, params);
  }
}
