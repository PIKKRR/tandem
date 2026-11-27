import { inject } from '@angular/core';
import { CanDeactivateFn } from '@angular/router';

import { ConfirmService } from './confirm.service';

export interface CanLeaveWithChanges {
  hasUnsavedChanges(): boolean;
}

export const unsavedChangesGuard: CanDeactivateFn<CanLeaveWithChanges> = (component) => {
  if (!component.hasUnsavedChanges()) return true;
  return inject(ConfirmService).ask({
    title: '¿Descartar cambios?',
    message: 'Los cambios de este evento todavía no se han guardado.',
    confirmLabel: 'Descartar',
    cancelLabel: 'Seguir editando',
    danger: true,
  });
};
