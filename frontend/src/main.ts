import { bootstrapApplication } from '@angular/platform-browser';

import { AppComponent } from './app/app.component';
import { appConfig } from './app/app.config';
import { migrateLegacyStorage } from './app/core/legacy-storage';

migrateLegacyStorage();

bootstrapApplication(AppComponent, appConfig)
  .then(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/' })
        .catch((error) => console.warn('Service worker no registrado:', error));
    }
  })
  .catch((error) => console.error('Error arrancando Telar', error));
