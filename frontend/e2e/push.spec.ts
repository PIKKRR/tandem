import os from 'node:os';
import path from 'node:path';

import { chromium, expect, test } from '@playwright/test';

const BASE_URL = process.env['E2E_BASE_URL'] || 'http://127.0.0.1:4200';

test.describe('Web Push (solo producción HTTPS)', () => {
  test.skip(process.env['E2E_PUSH'] !== '1', 'Activa E2E_PUSH=1 contra HTTPS');
  test.setTimeout(90_000);

  test('suscribe el dispositivo y envía una notificación de prueba', async () => {
    // La Push API está bloqueada en incógnito. Usamos un perfil persistente,
    // equivalente a una PWA instalada en el móvil.
    const context = await chromium.launchPersistentContext(
      path.join(os.tmpdir(), `tandem-push-${Date.now()}`),
      {
        headless: false,
        viewport: { width: 1280, height: 900 },
        locale: 'es-ES',
        timezoneId: 'Europe/Madrid',
        permissions: ['notifications'],
        serviceWorkers: 'allow',
      },
    );
    try {
      await context.grantPermissions(['notifications'], { origin: BASE_URL });
      const page = await context.newPage();
      page.on('console', (message) => {
        if (message.type() === 'error') console.log('PUSH CONSOLE', message.text());
      });

      await page.goto(`${BASE_URL}/login`);
      await page.getByTestId('login-username').fill('raquel');
      await page.getByTestId('login-password').fill('tandem2026');
      await page.getByRole('button', { name: 'Entrar', exact: true }).click();
      await page.waitForURL('**/agenda');

      await page.goto(`${BASE_URL}/settings`);
      await page.getByRole('heading', { name: 'Notificaciones' }).scrollIntoViewIfNeeded();
      expect(await page.evaluate(() => Notification.permission)).toBe('granted');
      await page.evaluate(async () => {
        await navigator.serviceWorker.ready;
      });

      const enable = page.getByRole('button', { name: 'Activar notificaciones' });
      if (await enable.count()) await enable.click();

      await expect(page.getByText('Activadas en este dispositivo')).toBeVisible({
        timeout: 20_000,
      });

      await page.getByRole('button', { name: 'Probar' }).click();
      await expect(page.getByText('Notificación de prueba enviada')).toBeVisible({
        timeout: 20_000,
      });
    } finally {
      await context.close();
    }
  });
});
